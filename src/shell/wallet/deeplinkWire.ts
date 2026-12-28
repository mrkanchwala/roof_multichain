// Phantom and Solflare's phone link protocol, the part both users share (the covered wallet's proof send, B52, and
// quick stake, B66): an x25519 key exchange (tweetnacl box), then encrypted requests and answers in the address.
// No in-app browser: the wallet opens, the user approves, the wallet opens our page again.
import nacl from "tweetnacl";
import { getBase58Decoder, getBase58Encoder } from "@solana/kit";
import { SITE } from "../lib/site";
import type { Wallet } from "../lib/site";

export const b58 = {
  enc: (b: Uint8Array): string => getBase58Decoder().decode(b),
  dec: (s: string): Uint8Array => new Uint8Array(getBase58Encoder().encode(s)),
};

export const newSecret = (): string => b58.enc(nacl.box.keyPair().secretKey);
const publicOf = (secret: string): string => b58.enc(nacl.box.keyPair.fromSecretKey(b58.dec(secret)).publicKey);

/** The wallet's cluster word ("devnet", "mainnet-beta") from a wallet-standard chain ("solana:devnet"). */
const cluster = (walletChain: string): string =>
  walletChain === "solana:mainnet" ? "mainnet-beta" : walletChain.replace("solana:", "");

export function connectUrl(w: Wallet, secret: string, redirect: string, walletChain: string): string {
  const q = new URLSearchParams({
    app_url: SITE.site.url, dapp_encryption_public_key: publicOf(secret), redirect_link: redirect, cluster: cluster(walletChain),
  });
  return `${w.link}/connect?${q.toString()}`;
}

function decrypt(p: URLSearchParams, shared: Uint8Array): Record<string, string> {
  const out = nacl.box.open.after(b58.dec(p.get("data") ?? ""), b58.dec(p.get("nonce") ?? ""), shared);
  if (!out) throw new Error("The wallet's answer couldn't be read. Try again.");
  return JSON.parse(new TextDecoder().decode(out)) as Record<string, string>;
}

/** The connect answer: the account, the wallet's session, and the key both sides now share. */
export function readConnect(w: Wallet, secret: string, p: URLSearchParams): { address: string; session: string; shared: string } {
  const walletKey = p.get(`${w.id}_encryption_public_key`);
  if (!walletKey) throw new Error(`${w.name} didn't send its key back. Try again.`);
  const shared = nacl.box.before(b58.dec(walletKey), b58.dec(secret));
  const { public_key, session } = decrypt(p, shared);
  return { address: public_key, session, shared: b58.enc(shared) };
}

export type SignRequest = { secret: string; shared: string; session: string; redirect: string; unsigned: string };

export function signUrl(w: Wallet, r: SignRequest): string {
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const payload = new TextEncoder().encode(JSON.stringify({ transaction: r.unsigned, session: r.session }));
  const q = new URLSearchParams({
    dapp_encryption_public_key: publicOf(r.secret), nonce: b58.enc(nonce), redirect_link: r.redirect,
    payload: b58.enc(nacl.box.after(payload, nonce, b58.dec(r.shared))),
  });
  return `${w.link}/signTransaction?${q.toString()}`;
}

/** The signed transaction the wallet sent back. The caller checks it is the one it asked for. */
export const readSigned = (shared: string, p: URLSearchParams): Uint8Array => b58.dec(decrypt(p, b58.dec(shared)).transaction);
