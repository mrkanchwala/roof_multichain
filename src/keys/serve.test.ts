// The key page's requests, on a real browser database: what a hacked main page can and can't get out of it (F8), and that
// the words go only for a wallet app that really holds the key (F3).
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalKind } from "../chains/shared/local-wallet";
import type { Kept, Op, ToSign } from "./protocol";
import { serve } from "./serve";
import { addressOf, sign } from "./sign";
import * as vault from "./vault";
import { newWords } from "./words";
import { moveOld } from "../shell/quickstake/moveOld";

const PASS = "Test SDF Network ; September 2015";
const POOL = "solana";
const ask = async (op: Op, a: object) => {
  const r = await serve({ id: 1, op, ask: a });
  if (!r.ok) throw new Error(r.code);
  return r.got;
};
const make = (kind: LocalKind) => ask("make", { pool: POOL, kind, covered: "PAYER", amount6: "1" }) as Promise<Kept>;
const wordsOf = async (k: Kept) => (await vault.readWords(POOL, k.address)) as string;
const toSign = (kind: LocalKind, q: string): ToSign =>
  kind === "stellar" ? { what: "stellar", xdr: q, passphrase: PASS } : { what: "message", bytes: new TextEncoder().encode(q) };

beforeEach(async () => {
  await new Promise((ok) => (indexedDB.deleteDatabase("roof-quickstake").onsuccess = ok));
});

describe.each(["solana", "evm", "stellar"] as const)("%s", (kind) => {
  it("no answer ever holds the words", async () => {
    const said: unknown[] = [];
    const k = await make(kind);
    const words = await wordsOf(k);
    const one = { pool: POOL, address: k.address };
    const all: [Op, object][] = [["kept", one], ["open", one], ["current", one], ["holds", one], ["update", { ...one, to: { stage: "staked" } }],
      ["challenge", { ...one, passphrase: PASS }], ["prove", { ...one, answer: "00" }], ["make", { ...one, kind, covered: "P", amount6: "1" }],
      ["sign", { ...one, sign: { what: "message", bytes: new Uint8Array(3) } }], ["readWords" as Op, one], ["markImported" as Op, one], ["constructor" as Op, one], ["sign", {}]];
    for (const [op, a] of all) said.push(await serve({ id: 1, op, ask: a }));
    const text = JSON.stringify([k, said], (_, v) => (typeof v === "bigint" ? String(v) : v));
    expect(text).not.toContain(words);
    expect(text).not.toMatch(/sealed|"key"/);
    expect(await vault.readWords(POOL, k.address)).toBe(words);
  });

  it("deletes the words for the key's own signature only; another key's, or none asked for, keeps them", async () => {
    const k = await make(kind);
    const words = await wordsOf(k);
    const one = { pool: POOL, address: k.address };
    await expect(ask("prove", { ...one, answer: "00".repeat(64) })).rejects.toThrow("KEY_NOT_HELD");
    const q = (await ask("challenge", { ...one, passphrase: PASS })) as string;
    // The user's own app signs like any wallet: here the same key, without our refusal to answer our own question.
    vi.resetModules();
    const signAs = async (w: string) => {
      const { Keypair, TransactionBuilder } = await import("@stellar/stellar-sdk");
      const { ed25519Secret, evmAccount } = await import("./words");
      if (kind === "evm") return (await evmAccount(w).signMessage({ message: q })).slice(2);
      const pair = Keypair.fromRawEd25519Seed(Buffer.from(ed25519Secret(kind, w)));
      if (kind === "solana") return Buffer.from(pair.sign(Buffer.from(q))).toString("hex");
      const tx = TransactionBuilder.fromXDR(q, PASS);
      tx.sign(pair);
      return tx.toXDR();
    };
    await expect(ask("prove", { ...one, answer: await signAs(newWords()) })).rejects.toThrow("KEY_NOT_HELD");
    expect(await wordsOf(k)).toBe(words);
    expect(((await ask("prove", { ...one, answer: await signAs(words) })) as Kept).backedUp).toBe(true);
    expect(await vault.readWords(POOL, k.address)).toBeNull();
  });

  it("pressing Stake again gives the same wallet with the new amount: the one the user may have imported", async () => {
    const k = await make(kind);
    const words = await wordsOf(k);
    const again = (await ask("make", { pool: POOL, kind, covered: "PAYER2", amount6: "7" })) as Kept;
    expect(again).toMatchObject({ address: k.address, covered: "PAYER2", amount6: "7" });
    expect(await wordsOf(again)).toBe(words);
  });

  it("never answers its own question, so a page can't have unsaved words deleted", async () => {
    const k = await make(kind);
    const one = { pool: POOL, address: k.address };
    const q = (await ask("challenge", { ...one, passphrase: PASS })) as string;
    await expect(ask("sign", { ...one, sign: toSign(kind, q) })).rejects.toThrow("KEYS_REFUSED");
    expect(await ask("holds", one)).toBe(true);
  });
});

it("signs the Stellar pool's own sign-ins, which also have sequence 0: a stake can't be covered without one", async () => {
  const { Account, Memo, Operation, TransactionBuilder } = await import("@stellar/stellar-sdk");
  const k = await make("stellar");
  const signIn = (name: string) => new TransactionBuilder(new Account(k.address, "-1"), { fee: "100", networkPassphrase: PASS })
    .addMemo(Memo.text("ROOF sign-in, moves no funds")).addOperation(Operation.manageData({ name, value: Buffer.alloc(32) })).setTimeout(300).build().toXDR();
  for (const name of ["roof.money sign-in", "safu_auth"]) {
    const signed = (await ask("sign", { pool: POOL, address: k.address, sign: toSign("stellar", signIn(name)) })) as string;
    expect(TransactionBuilder.fromXDR(signed, PASS).signatures).toHaveLength(1);
  }
  await expect(ask("sign", { pool: POOL, address: k.address, sign: toSign("stellar", signIn("roof_saved")) })).rejects.toThrow("KEYS_REFUSED");
});

describe("a wallet kept by the old site", () => {
  const old = async (words: string, address: string) => {
    await vault.moveIn({ pool: POOL, kind: "solana", address, covered: "P", amount6: "1", stage: "staked", backedUp: false, updatedAt: 1 }, words);
  };
  it("moves in whole, and the old copy goes only after that", async () => {
    const words = newWords();
    const address = await addressOf("solana", words);
    await old(words, address);
    const moved: { kept: Kept; words: string }[] = [];
    await expect(moveOld(POOL, async () => { throw new Error("KEYS_DOWN"); })).rejects.toThrow("KEYS_DOWN");
    expect(await vault.readWords(POOL, address)).toBe(words);
    await moveOld(POOL, async (m) => (moved.push(m), m.kept));
    expect(moved[0]).toMatchObject({ words, kept: { address, stage: "staked" } });
    expect(JSON.stringify(moved[0].kept)).not.toContain("sealed");
    expect(await vault.kept(POOL)).toBeNull();
    const now = (await ask("move", moved[0])) as Kept;
    expect([now.address, now.stage, await vault.readWords(POOL, address)]).toEqual([address, "staked", words]);
  });
  it("is refused when the words open another address, or a wallet is already kept", async () => {
    const [a, b] = [newWords(), newWords()];
    const kept = { pool: POOL, kind: "solana", address: await addressOf("solana", a), covered: "P", amount6: "1", stage: "staked", backedUp: false, updatedAt: 1 };
    await expect(ask("move", { kept, words: b })).rejects.toThrow("STAKING_WALLET_UNREADABLE");
    const here = await make("solana");
    await expect(ask("move", { kept, words: a })).rejects.toThrow("STAKING_WALLET_EXISTS");
    expect(await ask("holds", { pool: POOL, address: here.address })).toBe(true);
  });
  it("a move that was cut off half way is finished the next time, also when the wallet was saved since", async () => {
    const words = newWords();
    const address = await addressOf("solana", words);
    const kept: Kept = { pool: POOL, kind: "solana", address, covered: "P", amount6: "1", stage: "staked", backedUp: false, updatedAt: 1 };
    await ask("move", { kept, words });
    expect(await ask("move", { kept, words })).toMatchObject({ address, backedUp: false });
    expect(await vault.readWords(POOL, address)).toBe(words);
    await vault.forgetWords(POOL, address);
    expect(await ask("move", { kept, words })).toMatchObject({ address, backedUp: true });
    expect(await vault.readWords(POOL, address)).toBeNull();
  });
  it("waits here, untouched, while another unsaved wallet is kept there", async () => {
    const words = newWords();
    const address = await addressOf("solana", words);
    await old(words, address);
    await moveOld(POOL, async () => { throw new Error("STAKING_WALLET_EXISTS"); });
    expect(await vault.readWords(POOL, address)).toBe(words);
  });
  it("a browser that never had one gets no database", async () => {
    await moveOld(POOL, async () => { throw new Error("nothing to move"); });
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain("roof-quickstake");
  });
});

it("signs as before", async () => {
  const words = newWords();
  expect(await sign("evm", words, { what: "message", bytes: new Uint8Array([1]) })).toMatch(/^[0-9a-f]{130}$/);
});
