/**
 * Turns a raw wallet/backend/contract error into one plain sentence a user can act on: what happened,
 * whether their money is safe, and what to do next. ONE matcher for every pool (CIE H3, B42); each pool
 * passes its own table (chains/<pool>/lib/friendly-error.ts) for the codes only it can raise.
 *
 * Order: wallet window closed → the app's own sentences → the pool's special codes (contract numbers,
 * program error names) → reason codes → wallet/network patterns → a plain generic sentence.
 *
 * IMPORTANT: an unmatched error still falls through to the generic sentence, never to the raw string.
 * A missing entry is a worse message, not a leaked code.
 */
import { REQUEST_TIMEOUT } from "./http";

export const TRY_LATER = "Nothing was lost. Try again in a few minutes.";
export const OUR_SIDE =
  "Something went wrong on our side. Nothing was lost. Try again, and tell the ROOF team if it keeps happening.";
export const DAILY_LIMIT = "The pool has reached its payout limit for today. Try again tomorrow.";
/** Solflare says only "Transaction cancelled" (code 4001), both for a refusal and for its own network warning (28 Dec). */
export const NOT_APPROVED = "Not approved in your wallet. If it showed a network warning, switch its network and try again.";
const GENERIC = "This didn't go through. Try again in a moment, and tell the ROOF team if it keeps happening.";

/** Reason codes every pool shares (the site's own API client, and the claim check: backend/app_check.py). */
const SHARED_HINTS: Record<string, string> = {
  [REQUEST_TIMEOUT]:
    "ROOF took too long to answer. Check back in a minute before trying again, so nothing happens twice.",
  TXID_MALFORMED: "That transaction ID doesn't look right for this chain. Check it and try again.",
  CHECK_LIMIT: "You've checked claims too many times today. Try again tomorrow.",
  CLAIM_LIMIT: "You've filed too many claims today. Try again tomorrow.",
  REVIEW_LIMIT: "You've asked for a review too many times today. Try again tomorrow.",
  "expired unseen": "The network didn't take this in time. Nothing was moved. You can try again now.",
  RATE_LIMITED: "Too many actions in a short time. Wait a minute and try again.",
  "Request failed (429)": "Too many tries in a short time. Wait a minute and try again.",
  INCIDENT_INCOHERENT: "These transactions aren't from one theft. File only transactions from the same theft.",
  MIXED_LOSS_UNITS: "These losses can't be added up in one claim. Message the ROOF team.",
  NOTHING_PAYABLE: "There's nothing to pay out for this loss.",
  NO_ACTIVE_STAKE: "You need an active stake for this. This wallet has none.",
  SESSION_EXPIRED: "Your sign-in ran out. Try again and approve it in your wallet.",
  WALLET_CONTRACT: "That's a contract address, so it can't be covered. Use a normal wallet address.",
  NO_CLAIM: "There's no claim for this wallet.",
  NO_ACCOUNT: "Nothing has arrived for this wallet yet. Try again in a few minutes.",
  "BUSY:": "ROOF is busy right now. Nothing was sent. Wait a minute and try again.",
};

export type FriendlyError = {
  message: string;
  action?: string;
  raw: string;
  /** The user closed the wallet window themselves: not an error, show nothing. */
  cancelled?: boolean;
  /** Nothing here knows this error: the message is the generic one. */
  unknown?: boolean;
};

export type ErrorTable = {
  /** Messages the pool's own code throws, already written for a user: shown as-is (prefix match). */
  own: string[];
  /** The pool's own codes (contract error numbers, program error names); undefined = not one of them. */
  special?: (raw: string) => string | undefined;
  /** Backend reason codes and fixed phrases, matched as substrings, in order. */
  hints: Record<string, string>;
  /** Wallet and network errors with no fixed code, checked last. */
  patterns: [RegExp, string][];
};

// Wallet SDKs don't always throw Errors: stellar-wallets-kit rejects with a plain
// `{ code: -1, message: "The user closed the modal." }`.
function rawText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return String(error);
}

export function makeFriendlyError(table: ErrorTable): (error: unknown) => FriendlyError {
  const hints = { ...SHARED_HINTS, ...table.hints };
  return (error) => {
    const raw = rawText(error);
    if (/closed the modal|user closed|modal closed|cancell?ed by (the )?user/i.test(raw)) {
      return { message: "Wallet window closed.", raw, cancelled: true };
    }
    if (table.own.some((m) => raw.startsWith(m))) return { message: raw, raw };
    const special = table.special?.(raw);
    if (special) return { message: special, raw };
    for (const [reason, message] of Object.entries(hints)) {
      if (raw.includes(reason)) return { message, raw };
    }
    for (const [pattern, message] of table.patterns) {
      if (pattern.test(raw)) return { message, raw };
    }
    if ((error as { code?: unknown } | null)?.code === 4001 || /\b(transaction|request) cancell?ed\b/i.test(raw)) return { message: NOT_APPROVED, raw };
    return { message: GENERIC, raw, unknown: true };
  };
}
