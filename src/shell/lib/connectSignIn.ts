// B52 one-prompt connect (founder 15 Dec): a wallet that can connect and sign in with ONE prompt
// (WalletConnect One-Click Auth on EVM, Sign In With Solana) signs the readable sign-in at connect.
// The signed text waits here, in memory only, until the covered-wallet flow trades it for a pass
// (claimApi stakerPass), so adding a covered wallet needs no second prompt. Used once; dropped when its
// one-time code runs out, on a different wallet, or on disconnect. A refused one just means the
// page asks for a normal sign-in instead.
import { SITE } from "./site";
import type { SignInKind } from "./site";

export type ConnectSignIn = {
  /** The claim API the one-time code came from ("" = this site, else the pool's apiBase). */
  apiBase: string;
  kind: SignInKind;
  address: string;
  message: string;
  /** hex, no 0x */
  signature: string;
  /** Local clock, seconds: the code's end, less a margin for the round trip. */
  usableUntil: number;
};

/** Seconds kept back from the code's life, so a held sign-in is never sent just as it runs out. */
const MARGIN_S = 20;

let held: ConnectSignIn | null = null;

const nowS = () => Math.floor(Date.now() / 1000);

/** Local deadline for a code fetched now. */
export function usableUntil(): number {
  return nowS() + SITE.signin.nonce_seconds - MARGIN_S;
}

export function holdConnectSignIn(s: ConnectSignIn): void {
  held = s;
}

/** The held sign-in for this wallet on this claim API, or null. Either way nothing stays held. */
export function takeConnectSignIn(apiBase: string, kind: SignInKind, address: string): ConnectSignIn | null {
  const s = held;
  held = null;
  if (!s || s.apiBase !== apiBase || s.kind !== kind || s.usableUntil <= nowS()) return null;
  const same = kind === "evm" ? s.address.toLowerCase() === address.toLowerCase() : s.address === address;
  return same ? s : null;
}

export function clearConnectSignIn(): void {
  held = null;
}
