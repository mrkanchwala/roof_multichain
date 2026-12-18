/**
 * What the page says when a covered wallet's proof send fails (B52 step 4: a refused send showed only
 * "didn't send it", hiding the reason). Plain reasons for the common cases; never a provider name or URL.
 */
const CANCELLED = /reject|denied|declin|cancel/i;
const NO_FUNDS = /insufficient|not enough|lamports|attempt to debit an account but found no record/i;
const REFUSED = /only SAFU pool transactions/i;

export const SEND_FAILED = {
  cancelled: "You cancelled the send in the wallet. Try again when ready.",
  noFunds: "This wallet doesn't have enough for the send and its network fee. Add a little, then try again.",
  refused: "Our server didn't pass this send on. Please tell us, or send it another way below.",
  other: "The wallet didn't send it. Try again, or send it another way below.",
} as const;

export function sendFailureText(e: unknown): string {
  const text = e instanceof Error ? `${e.message} ${String((e as { cause?: unknown }).cause ?? "")}` : String(e);
  if (REFUSED.test(text)) return SEND_FAILED.refused;
  if (CANCELLED.test(text)) return SEND_FAILED.cancelled;
  if (NO_FUNDS.test(text)) return SEND_FAILED.noFunds;
  return SEND_FAILED.other;
}
