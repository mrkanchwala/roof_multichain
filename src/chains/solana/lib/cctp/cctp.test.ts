// B52 step 3: the relay flow and burn targets with the network mocked (no chain, no wallet).
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toHexString } from "../../../shared/poll";
import { inboxAddress, authorityAddress, ownerAccounts, sep53Message } from "./addresses";
import { ownerFor } from "./owner";

const evmBurn = vi.fn(async () => "0xburn");
vi.mock("../../../shared/evm-cctp", async (orig) => ({ ...(await orig<object>()), evmBurn: (...a: unknown[]) => evmBurn(...(a as [])) }));

const { relayAction, waitDeposit } = await import("./relay");
const { burnFromEthereum } = await import("./burn");

const DIGEST = "c6a4d255043ea1a2f79cc81c9940fa6433eb0a2853ffc990d00fbf54dda3e16b";
let calls: { url: string; body: Record<string, unknown> }[] = [];

function serve(replies: Record<string, unknown | ((b: Record<string, unknown>) => { status: number; body: unknown })>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body });
    const r = replies[url.replace(/^.*\/relay/, "")];
    const out = typeof r === "function" ? r(body) : { status: 200, body: r };
    return new Response(JSON.stringify(out.body), { status: out.status });
  }));
}

beforeEach(() => { calls = []; });
afterEach(() => vi.unstubAllGlobals());

describe("relayAction", () => {
  it("Ethereum: signs the 32 raw digest bytes and submits that signature", async () => {
    serve({ "/prepare": { id: "p1", digest: DIGEST }, "/submit": { status: "done", tx_signature: "sig" } });
    const signMessage = vi.fn(async (m: string | Uint8Array) => { expect(m).toEqual(Uint8Array.from(Buffer.from(DIGEST, "hex"))); return "ab".repeat(65); });
    const r = await relayAction({ kind: "evm", address: "0x1111111111111111111111111111111111111111", signMessage }, "withdraw", "stake", { amount: 5_000_000n });
    expect(r.tx_signature).toBe("sig");
    expect(calls[0].body).toEqual({ action: "withdraw", owner: "0x1111111111111111111111111111111111111111", mode: "stake", amount: 5_000_000 });
    expect(calls[1].body).toEqual({ id: "p1", signature: "ab".repeat(65) });
  });

  it("Stellar: a real SEP-53 signature passes the check and is submitted", async () => {
    const kp = Keypair.random();
    serve({ "/prepare": { id: "p2", digest: DIGEST, message: DIGEST }, "/submit": { status: "done", tx_signature: "s2", home_tx: "h2" } });
    const signMessage = async () => toHexString(kp.sign(Buffer.from(await sep53Message(DIGEST))));
    const r = await relayAction({ kind: "stellar", address: kp.publicKey(), signMessage }, "send_home", "back");
    expect(r.home_tx).toBe("h2");
    expect(calls).toHaveLength(2);
  });

  it("Stellar: a wallet that signs another format is stopped before submit (A5)", async () => {
    const kp = Keypair.random();
    serve({ "/prepare": { id: "p3", digest: DIGEST, message: DIGEST }, "/submit": { status: "done", tx_signature: "x" } });
    const signMessage = async () => toHexString(kp.sign(Buffer.from(DIGEST)));
    await expect(relayAction({ kind: "stellar", address: kp.publicKey(), signMessage }, "withdraw", "stake", { amount: 1n }))
      .rejects.toThrow("WALLET_SIGNATURE_FORMAT");
    expect(calls).toHaveLength(1);
  });
});

describe("waitDeposit", () => {
  it("posts the home domain and returns the identity once staked", async () => {
    serve({ "/mint": { status: "done", identity: "ID", account: "ACC" } });
    expect(await waitDeposit("stellar", "ab".repeat(32))).toEqual({ identity: "ID", account: "ACC" });
    expect(calls[0].body).toEqual({ source_domain: 27, burn_tx: "ab".repeat(32) });
  });

  it("a held deposit ends with its reason code, never a retry", async () => {
    serve({ "/mint": () => ({ status: 422, body: { detail: "DEPOSIT_HELD: pool full" } }) });
    await expect(waitDeposit("evm", "0x" + "ab".repeat(32))).rejects.toThrow("DEPOSIT_HELD");
  });
});

describe("burn targets", () => {
  it("Ethereum burns to Solana's domain, the inbox for the mode, the pool's authority as caller", async () => {
    await burnFromEthereum({ address: "0x1", request: async () => null }, 2_000_000n, "back");
    const b = (evmBurn.mock.calls[0] as unknown[])[2] as Record<string, unknown>;
    const word = async (a: string) => `0x${toHexString((await import("@solana/kit")).getAddressEncoder().encode((await import("@solana/kit")).address(a)) as Uint8Array)}`;
    expect(b.destDomain).toBe(5);
    expect(b.recipient32).toBe(await word(await inboxAddress("back")));
    expect(b.caller32).toBe(await word(await authorityAddress()));
    expect(b.maxFee).toBe(2_000n);
  });
});

describe("ownerFor", () => {
  it("Solana stakes as itself; Ethereum/Stellar as their identity per mode", async () => {
    expect(await ownerFor("solana", "So1")).toMatchObject({ stakeKey: "So1", backKey: "So1" });
    const o = await ownerFor("evm", "0x1111111111111111111111111111111111111111");
    expect(o.stakeKey).toBe((await ownerAccounts("evm", "0x1111111111111111111111111111111111111111", "stake")).identity);
    expect(o.backKey).toBe((await ownerAccounts("evm", "0x1111111111111111111111111111111111111111", "back")).identity);
  });
});
