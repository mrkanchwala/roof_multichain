// The claim check and review request every pool's claim API answers (backend/app_check.py, B6 + B63).
import { ApiError, CHECK_MS, postJson } from "./http";

export type ClaimEntry = { chain: string; txHash: string };
/** The chain a finished transaction id belongs to, read from its shape; null while it is no full id yet. */
export function chainOfTx(tx: string): "evm" | "solana" | "stellar" | null {
  const t = tx.trim();
  if (/^0x[0-9a-f]{64}$/i.test(t)) return "evm";
  if (/^[0-9a-f]{64}$/i.test(t)) return "stellar";
  return /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(t) ? "solana" : null;
}
export type CheckStatus = "accepted" | "not_accepted" | "fix_input" | "held" | "try_later";
export type CheckOutcome = "ready" | "none_accepted" | "fix_input" | "held" | "try_later" | "incoherent" | "refused";
export type CheckRow = ClaimEntry & { status: CheckStatus; code: string | null };
export type CheckClaimResult = { outcome: CheckOutcome; results: CheckRow[] };

/** One pool's way in: its API path, its message prefix, and its signature over a message as body fields. */
export type ClaimCaller = { base: string; prefix: string; staker: string; sign: (message: string) => Promise<object> };

/** Message format MUST stay byte-identical with backend/auth_messages.py `entries`. */
async function signedEntries(c: ClaimCaller, entries: ClaimEntry[]) {
  const clean = entries.map((e) => ({ chain: e.chain, tx_hash: e.txHash.trim() }));
  const timestamp = Math.floor(Date.now() / 1000);
  const canon = clean.map((e) => `${e.chain}:${e.tx_hash}`).join(",");
  return { staker: c.staker, entries: clean, timestamp, ...(await c.sign(`${c.prefix}:${c.staker}:${canon}:${timestamp}`)) };
}

/** Checks each transaction on its own and files nothing. `prefix` is the check's own, so this signature can never
 *  file a claim; /claim re-checks everything from scratch. */
export async function postCheck(c: ClaimCaller, entries: ClaimEntry[]): Promise<CheckClaimResult> {
  const body = await postJson<{ outcome: CheckOutcome; results: { chain: string; tx_hash: string; status: CheckStatus; code: string | null }[] }>(
    `${c.base}/claim/check`, await signedEntries(c, entries), CHECK_MS);
  return { outcome: body.outcome, results: body.results.map((r) => ({ chain: r.chain, txHash: r.tx_hash, status: r.status, code: r.code })) };
}

/** Founder 30 Nov: a refused user asks a person to look. Files nothing and changes no verdict: the team gets the
 *  transactions and the internal reasons, and replies on Telegram. */
export async function postReview(c: ClaimCaller, entries: ClaimEntry[], contact: string): Promise<void> {
  await postJson<{ queued: boolean }>(`${c.base}/claim/review-request`,
    { ...(await signedEntries(c, entries)), contact: contact.trim() }, CHECK_MS);
}

/** What to add to a failed filing's message. "Nothing was filed" only on a clear refusal: with no clear answer the
 *  claim may be on-chain, and a claim is final. `sent` false = it never left (declined in the wallet). */
export function afterFailedFiling(e: unknown): { sent: boolean; next: string } {
  const refused = e instanceof ApiError && e.status >= 400 && e.status < 500;
  if (refused) return { sent: true, next: " Nothing was filed. Check the transactions again." };
  const sent = e instanceof ApiError || e instanceof TypeError; // TypeError: the connection dropped
  return { sent, next: sent ? ' Open "Collect payout" to see whether it was filed before you try again.' : "" };
}
