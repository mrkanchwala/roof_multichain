// B52 phone send for Phantom and Solflare (spec §9 LOCKED v2): their own deeplink protocol, no in-app browser.
// Same shape for both wallets (their docs: connect, signTransaction, redirect_link): an x25519 key exchange
// (tweetnacl box), the wallet answers by opening our /prove page again with encrypted params.
//   1 connect     -> wallet approves -> back on /prove?…&dl=connect (its key + the session)
//   2 sign        -> wallet signs the self-send -> back on /prove?…&dl=sign (the signed transaction)
//   3 we send it, and the proof page checks it like any other send.
// The page reloads between steps, so the dapp key and the session wait in sessionStorage (eng review 16 Dec:
// this tab only, removed on return or after 10 minutes). The wallet's reply is decrypted and checked against
// the covered address before any use. The covered wallet's key never leaves the wallet.
import nacl from "tweetnacl";
import { getBase58Decoder, getBase58Encoder } from "@solana/kit";

import { SITE } from "../lib/site";
import type { Wallet } from "../lib/site";
import { proveUrl } from "../proof/phoneLinks";
import { buildSolanaSelfSend, sameSelfSend, submitSolanaSigned } from "../proof/solanaSend";
import type { ProofNet, ProofTarget } from "../proof/types";
import { WrongAccount } from "../proof/types";

const b58 = { enc: (b: Uint8Array) => getBase58Decoder().decode(b), dec: (s: string) => new Uint8Array(getBase58Encoder().encode(s)) };
const KEY = "safu-deeplink";

/** How long a started deeplink send is kept (eng review: 10 minutes). */
const KEEP_MS = 10 * 60 * 1000;

type Saved = {
  wallet: string; code: string; pool: string | null; secret: string; at: number;
  shared?: string; session?: string; unsigned?: string;
};

const load = (): Saved | null => {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Saved | null;
    if (s && Date.now() - s.at > KEEP_MS) return clearDeeplink(), null;
    return s;
  } catch {
    return null;
  }
};
const save = (s: Saved) => sessionStorage.setItem(KEY, JSON.stringify(s));
export const clearDeeplink = () => sessionStorage.removeItem(KEY);

/** The wallet's cluster word ("devnet", "mainnet-beta") from the pool's wallet-standard chain. */
function cluster(net: ProofNet): string {
  return net.solana.walletChain === "solana:mainnet" ? "mainnet-beta" : net.solana.walletChain.replace("solana:", "");
}

function back(code: string, pool: string | null, step: "connect" | "sign"): string {
  const url = new URL(proveUrl(code, pool));
  url.searchParams.set("dl", step);
  return url.toString();
}

/** Step 1: opens the wallet's connect screen. Needs the check's code (the page it comes back to). */
export function startDeeplink(w: Wallet, target: ProofTarget, net: ProofNet, pool: string | null, open: (href: string) => void) {
  if (!target.code) throw new Error("This check has no code yet. Add the wallet again.");
  const kp = nacl.box.keyPair();
  save({ wallet: w.id, code: target.code, pool, secret: b58.enc(kp.secretKey), at: Date.now() });
  const q = new URLSearchParams({
    app_url: SITE.site.url,
    dapp_encryption_public_key: b58.enc(kp.publicKey),
    redirect_link: back(target.code, pool, "connect"),
    cluster: cluster(net),
  });
  open(`${w.link}/connect?${q.toString()}`);
}

function decrypt(data: string, nonce: string, shared: Uint8Array): Record<string, string> {
  const out = nacl.box.open.after(b58.dec(data), b58.dec(nonce), shared);
  if (!out) throw new Error("The wallet's answer couldn't be read. Try again.");
  return JSON.parse(new TextDecoder().decode(out)) as Record<string, string>;
}

export type DeeplinkResult = { tx: string } | { error: string } | null;

/**
 * On the /prove page: carries on a Phantom/Solflare send the wallet sent us back to. Step 1's return opens the
 * sign screen (the page navigates away); step 2's return sends the signed transaction and gives its id.
 * Null when the address isn't a deeplink return for this check.
 */
export async function resumeDeeplink(
  search: string, code: string, target: ProofTarget, net: ProofNet, wallets: Wallet[], open: (href: string) => void,
): Promise<DeeplinkResult> {
  const p = new URLSearchParams(search);
  const step = p.get("dl");
  const s = load();
  if (!step || !s || s.code !== code) return null;
  const w = wallets.find((x) => x.id === s.wallet);
  if (!w) return { error: "That wallet isn't on the list any more." };
  if (p.get("errorCode")) {
    clearDeeplink();
    return { error: `${w.name} didn't approve it. Try again, or send it another way below.` };
  }
  try {
    if (step === "connect") {
      const walletKey = p.get(`${w.id}_encryption_public_key`);
      if (!walletKey) throw new Error(`${w.name} didn't send its key back. Try again.`);
      const shared = nacl.box.before(b58.dec(walletKey), b58.dec(s.secret));
      const { public_key, session } = decrypt(p.get("data") ?? "", p.get("nonce") ?? "", shared);
      if (public_key !== target.wallet) throw new WrongAccount(target.wallet);
      const unsigned = b58.enc(await buildSolanaSelfSend(target, net));
      // The built self-send waits too, so the signed one can be checked against it (review F5).
      save({ ...s, shared: b58.enc(shared), session, unsigned });
      const nonce = nacl.randomBytes(24);
      const payload = { transaction: unsigned, session };
      const box = nacl.box.after(new TextEncoder().encode(JSON.stringify(payload)), nonce, shared);
      const secretKey = b58.dec(s.secret);
      const q = new URLSearchParams({
        dapp_encryption_public_key: b58.enc(nacl.box.keyPair.fromSecretKey(secretKey).publicKey),
        nonce: b58.enc(nonce),
        redirect_link: back(code, s.pool, "sign"),
        payload: b58.enc(box),
      });
      open(`${w.link}/signTransaction?${q.toString()}`);
      return null;
    }
    if (step === "sign" && s.shared) {
      const { transaction } = decrypt(p.get("data") ?? "", p.get("nonce") ?? "", b58.dec(s.shared));
      const tx = await submitSolanaSigned(sameSelfSend(b58.dec(s.unsigned ?? ""), b58.dec(transaction)), net);
      clearDeeplink();
      return { tx };
    }
    return null;
  } catch (e) {
    clearDeeplink();
    if (e instanceof WrongAccount) return { error: `Switch to this wallet's account in ${w.name}, then try again.` };
    return { error: e instanceof Error ? e.message : "The send didn't go through. Try again." };
  }
}
