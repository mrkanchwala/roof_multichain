// Quick stake on a phone with Phantom or Solflare (B66): the wallet app opens, the user approves, the wallet opens
// this page again. An iPhone may come back in a new tab, so the link waits in localStorage, for a few minutes only.
// It holds the link's own throwaway key, never a wallet's key or words.
import { SITE } from "../lib/site";
import type { Wallet } from "../lib/site";
import { sameSelfSend } from "../proof/solanaSend";
import { b58, connectUrl, newSecret, readConnect, readSigned, signUrl } from "../wallet/deeplinkWire";
import { Q } from "./hq";
import type { Payer } from "./pool";

const KEY = "roof-quick-link";
const STEP = "dl";

type Link = { wallet: string; secret: string; at: number; back: string; address?: string; session?: string; shared?: string; unsigned?: string };
export type Linked = { address: string; name: string };
export type Return = { signed?: Uint8Array; error?: string };

const save = (l: Link) => localStorage.setItem(KEY, JSON.stringify(l));
export const clearLink = () => localStorage.removeItem(KEY);

function load(): Link | null {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? "null") as Link | null;
    if (l && Date.now() - l.at > Q.phone.link_minutes * 60_000) return clearLink(), null;
    return l;
  } catch {
    return null;
  }
}

const walletOf = (l: Link): Wallet | undefined => SITE.wallets.find((w) => w.id === l.wallet);
export const linkWallets = (): Wallet[] => SITE.wallets.filter((w) => w.phone === "deeplink" && w.chains.includes("solana"));

const withStep = (back: string, step: "connect" | "sign") => {
  const url = new URL(back);
  url.searchParams.set(STEP, step);
  return url.toString();
};

type Open = (href: string) => void;
const go: Open = (href) => window.location.assign(href);

/** Opens the wallet's connect screen. `back`: this page with the pool and the amount. */
export function openWallet(w: Wallet, back: string, walletChain: string, open: Open = go): void {
  const secret = newSecret();
  save({ wallet: w.id, secret, at: Date.now(), back });
  open(connectUrl(w, secret, withStep(back, "connect"), walletChain));
}

/** What the wallet came back with, once, at page load; null when this is no return. */
export function readReturn(search: string): Return | null {
  const p = new URLSearchParams(search);
  const step = p.get(STEP);
  if (!step) return null;
  const l = load();
  const w = l && walletOf(l);
  if (!l || !w) return { error: "LINK_LOST" };
  if (p.get("errorCode")) return { error: "LINK_REFUSED" };
  try {
    if (step === "connect") {
      save({ ...l, ...readConnect(w, l.secret, p) });
      return {};
    }
    if (!l.shared || !l.unsigned) return { error: "LINK_LOST" };
    const signed = sameSelfSend(b58.dec(l.unsigned), readSigned(l.shared, p));
    save({ ...l, unsigned: undefined }); // used once
    return { signed };
  } catch {
    return { error: "LINK_REFUSED" };
  }
}

/** A new amount was typed: what the wallet app may still sign for the old one is refused when it comes back. */
export function dropUnsigned(): void {
  const l = load();
  if (l?.unsigned) save({ ...l, unsigned: undefined });
}

export function linked(): Linked | null {
  const l = load();
  const w = l && walletOf(l);
  return l?.address && w ? { address: l.address, name: w.name } : null;
}

/** Rejects once the user is back on this page without the wallet having opened it again. */
const noAnswer = () => new Promise<never>((_, no) => {
  const seen = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", seen);
    setTimeout(() => no(new Error("LINK_NO_ANSWER")), Q.phone.return_wait_secs * 1000);
  };
  document.addEventListener("visibilitychange", seen);
});

export function askToSign(tx: Uint8Array, open: Open = go): Promise<never> {
  const l = load();
  const w = l && walletOf(l);
  if (!l?.shared || !l.session || !w) return Promise.reject(new Error("LINK_LOST"));
  const unsigned = b58.enc(tx);
  save({ ...l, unsigned, at: Date.now() });
  const answer = noAnswer();
  open(signUrl(w, { secret: l.secret, shared: l.shared, session: l.session, unsigned, redirect: withStep(l.back, "sign") }));
  return answer;
}

/** The connected wallet, or the one linked from a phone when none is connected. */
export const withLink = (payer: Payer, l: Linked | null): Payer =>
  payer.address || !l ? payer : { ...payer, kind: "solana", address: l.address, name: l.name, leavesPage: true, solanaSignTransaction: (tx) => askToSign(tx) };
