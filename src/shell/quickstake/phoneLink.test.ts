// A pretend Phantom answers with its own keys: the whole trip out and back, twice, as on a phone.
import nacl from "tweetnacl";
import { address, generateKeyPairSigner, getTransactionDecoder, getTransactionEncoder, partiallySignTransaction } from "@solana/kit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { b58 } from "../wallet/deeplinkWire";
import { askToSign, clearLink, linked, linkWallets, openWallet, readReturn, withLink, dropUnsigned } from "./phoneLink";
import type { Payer } from "./pool";

vi.mock("@solana/kit", async (real) => ({ ...(await real<object>()) }));
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
});
vi.stubGlobal("document", { visibilityState: "hidden", addEventListener: () => undefined, removeEventListener: () => undefined });

const BACK = "https://roof.money/stake?chain=solana&amount=50";
const [phantom] = linkWallets();
const app = nacl.box.keyPair();
let url = "";
const open = (href: string) => void (url = href);

function answer(body: object, extra: Record<string, string> = {}): string {
  const asked = new URL(url).searchParams;
  const nonce = nacl.randomBytes(24);
  const shared = nacl.box.before(b58.dec(asked.get("dapp_encryption_public_key")!), app.secretKey);
  const to = new URL(asked.get("redirect_link")!);
  to.searchParams.set("nonce", b58.enc(nonce));
  to.searchParams.set("data", b58.enc(nacl.box.after(new TextEncoder().encode(JSON.stringify(body)), nonce, shared)));
  for (const [k, v] of Object.entries(extra)) to.searchParams.set(k, v);
  return to.search;
}
const connect = (who: string) => {
  openWallet(phantom, BACK, "solana:devnet", open);
  return readReturn(answer({ public_key: who, session: "S" }, { phantom_encryption_public_key: b58.enc(app.publicKey) }));
};
/** A smallest legacy message: one signer, no instructions. */
const message = (who: string, hash = 0) =>
  Uint8Array.from([1, ...new Uint8Array(64), 1, 0, 0, 1, ...b58.dec(who), ...new Uint8Array(32).fill(hash), 0]);

beforeEach(() => clearLink());

describe("phone link", () => {
  it("connects, signs and returns the same transaction", async () => {
    const me = await generateKeyPairSigner();
    expect(connect(me.address)).toEqual({});
    expect(linked()).toEqual({ address: me.address, name: "Phantom" });
    const tx = message(me.address);
    void askToSign(tx, open);
    const asked = new URL(url).searchParams;
    const shared = nacl.box.before(b58.dec(asked.get("dapp_encryption_public_key")!), app.secretKey);
    const seen = JSON.parse(new TextDecoder().decode(nacl.box.open.after(b58.dec(asked.get("payload")!), b58.dec(asked.get("nonce")!), shared)!));
    expect(seen).toEqual({ transaction: b58.enc(tx), session: "S" });
    const signed = new Uint8Array(getTransactionEncoder().encode(await partiallySignTransaction([me.keyPair], getTransactionDecoder().decode(tx))));
    const search = answer({ transaction: b58.enc(signed) });
    expect(new URLSearchParams(search).get("amount")).toBe("50");
    expect(readReturn(search)!.signed).toEqual(signed);
    expect(readReturn(search)).toEqual({ error: "LINK_LOST" }); // the same answer never counts twice
  });
  it("refuses a changed transaction, a refusal and a forged answer", async () => {
    const me = (await generateKeyPairSigner()).address;
    connect(me);
    void askToSign(message(me), open);
    expect(readReturn(answer({ transaction: b58.enc(message(me, 7)) }))).toEqual({ error: "LINK_REFUSED" });
    expect(readReturn("?dl=sign&errorCode=4001")).toEqual({ error: "LINK_REFUSED" });
    expect(readReturn("?dl=sign&data=abc&nonce=abc")).toEqual({ error: "LINK_REFUSED" });
  });
  it("a new amount typed meanwhile: what comes back signed for the old one is refused, the connection stays", async () => {
    const me = await generateKeyPairSigner();
    connect(me.address);
    const tx = message(me.address);
    void askToSign(tx, open);
    const signed = new Uint8Array(getTransactionEncoder().encode(await partiallySignTransaction([me.keyPair], getTransactionDecoder().decode(tx))));
    dropUnsigned();
    expect(readReturn(answer({ transaction: b58.enc(signed) }))).toEqual({ error: "LINK_LOST" });
    expect(linked()?.address).toBe(me.address);
  });
  it("says so in another browser, and after the time is up", () => {
    expect(readReturn("?dl=connect")).toEqual({ error: "LINK_LOST" });
    connect(address("11111111111111111111111111111111"));
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000 });
    expect(linked()).toBeNull();
    vi.useRealTimers();
  });
  it("never replaces a wallet that is really connected", () => {
    const real = { address: "REAL", kind: "evm" } as unknown as Payer;
    expect(withLink(real, { address: "X", name: "Phantom" })).toBe(real);
  });
});
