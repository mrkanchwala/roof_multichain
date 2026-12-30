import type { WrongAccount } from "./types";

/**
 * What the page says when a covered wallet's proof send fails (B52 step 4: a refused send showed only
 * "didn't send it", hiding the reason). Plain reasons for the common cases; never a provider name or URL.
 */
const CANCELLED = /reject|denied|declin|cancel/i;
const NO_FUNDS = /insufficient|not enough|lamports|attempt to debit an account but found no record/i;
const REFUSED = /only ROOF pool transactions/i;

export const SEND_FAILED = {
  cancelled: "You cancelled the send in the wallet. Try again when ready.",
  noFunds: "This wallet doesn't have enough for the send and its network fee. Add a little, then try again.",
  refused: "Our server didn't pass this send on. Please tell us, or send it another way below.",
  other: "The wallet didn't send it. Try again, or send it another way below.",
} as const;

/** Our relay refused the transaction: the Solana kit reports it as an HTTP 400 and drops the reason. */
function relayRefused(e: unknown): boolean {
  const ctx = (e as { context?: { statusCode?: unknown } } | null)?.context;
  return ctx?.statusCode === HTTP_BAD_REQUEST;
}
const HTTP_BAD_REQUEST = 400;

/** The wallet is on another account: say which, and whether the send starts by itself after the switch. */
export function wrongAccountText(e: WrongAccount, wallet: string, short: (a: string) => string): string {
  const on = e.have ? `${wallet} is on ${short(e.have)}. ` : "";
  return e.watch
    ? `${on}Switch to ${short(e.want)} in ${wallet}: the send starts by itself.`
    : `${on}Switch to ${short(e.want)} in ${wallet}, then try again.`;
}

/** The Stellar wallet kit throws a plain {code, message}, not an Error: read its message too (B66 rerun). */
function errorText(e: unknown): string {
  if (e instanceof Error) return `${e.message} ${String((e as { cause?: unknown }).cause ?? "")}`;
  const message = (e as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : String(e);
}

export function sendFailureText(e: unknown): string {
  if (relayRefused(e)) return SEND_FAILED.refused;
  const text = errorText(e);
  if (REFUSED.test(text)) return SEND_FAILED.refused;
  if (CANCELLED.test(text)) return SEND_FAILED.cancelled;
  if (NO_FUNDS.test(text)) return SEND_FAILED.noFunds;
  return SEND_FAILED.other;
}

/** While the page waits on the wallet. An extension that hasn't allowed this site (or this account) asks for
 *  that first, often without popping up (Rainbow, 18 Dec): say so, or the button looks dead. */
export function waitingText(wallet = "your wallet"): string {
  return `Open ${wallet}. If it asks to connect, approve that first, then approve the send.`;
}
