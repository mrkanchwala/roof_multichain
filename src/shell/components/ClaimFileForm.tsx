import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { afterFailedFiling, chainOfTx } from "../lib/claimCheck";
import type { CheckClaimResult, ClaimEntry } from "../lib/claimCheck";
import { LINKS } from "../lib/links";
import { fill, T } from "../quickstake/hq";
import { Guide } from "./Guide";

// The File a claim form, one for every pool (B63, 25 Dec; before that the Solana pool filed with no check).
// ONE claim per stake, bundling the transactions of one theft across the covered wallets. The backend matches each
// to a covered wallet and reads the loss, the theft time and the tier from the chains; nothing about the payout is
// typed in here.
//
// B6, 2026-10-30: "ask first". "Check transactions" judges each on its own and files nothing; the user then files
// only the accepted ones. One that wasn't accepted is named, never explained (no scanner reason, so a fake claim
// can't be tuned against it). A filed claim is final.

export type StakeForClaim = "there" | "none" | "used" | "unknown";

export interface ClaimFileFormProps {
  connected: boolean;
  /** Who the claim is filed for; null = not known (yet). */
  staker: string | null;
  /** Does this wallet have a stake to claim on? "unknown" (still reading, or it can't be read) lets the form through: the
   *  server decides. */
  stake: StakeForClaim;
  /** Shown above the form once a wallet is connected. */
  notice?: string | null;
  /** The program's own limit on transactions per claim. */
  max: number;
  /** Chains to pick from. Absent = the pool reads the chain from the transaction itself. */
  chains?: readonly { id: string; label: string }[];
  placeholder: string;
  api: {
    check: (entries: ClaimEntry[]) => Promise<CheckClaimResult>;
    review: (entries: ClaimEntry[], contact: string) => Promise<void>;
    /** Files the claim and returns what to show about it. */
    file: (entries: ClaimEntry[]) => Promise<ReactNode>;
  };
  friendly: (e: unknown) => string;
}

export function ClaimFileForm({ connected, staker, stake, notice, max, chains, placeholder, api, friendly }: ClaimFileFormProps) {
  const emptyRow: ClaimEntry = { chain: chains?.[0].id ?? "", txHash: "" };
  const [rows, setRows] = useState<ClaimEntry[]>([emptyRow]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReactNode>(null);
  const [check, setCheck] = useState<CheckClaimResult | null>(null);
  const [contact, setContact] = useState("");
  const [reviewSent, setReviewSent] = useState(false);

  const valid = !!staker && rows.every((r) => r.txHash.trim().length > 0);

  // A check only speaks for the transactions and the wallet it was given: any change drops it.
  function forgetAnswer() {
    setResult(null);
    setCheck(null);
    setError(null);
    setReviewSent(false);
  }
  useEffect(forgetAnswer, [staker]);
  function editRows(next: (cur: ClaimEntry[]) => ClaimEntry[]) {
    setRows(next);
    forgetAnswer();
  }
  const setRow = (i: number, patch: Partial<ClaimEntry>) =>
    editRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  /** A pasted transaction picks its own chain; the user can still change it. */
  function setHash(i: number, txHash: string) {
    const kind = chainOfTx(txHash);
    const chain = kind && chains?.find((c) => (kind === "evm" ? c.id !== "solana" && c.id !== "stellar" : c.id === kind))?.id;
    setRow(i, chain ? { txHash, chain } : { txHash });
  }

  async function runCheck() {
    if (!staker) return;
    setRunning(true);
    setError(null);
    setResult(null);
    setCheck(null);
    try {
      setCheck(await api.check(rows));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setRunning(false);
    }
  }

  async function askForReview() {
    if (!staker || !check) return;
    setRunning(true);
    setError(null);
    try {
      const refused = check.results.filter((r) => r.status !== "accepted").map((r) => ({ chain: r.chain, txHash: r.txHash }));
      await api.review(refused.length ? refused : rows, contact);
      setReviewSent(true);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setRunning(false);
    }
  }

  const accepted: ClaimEntry[] = check
    ? check.results.filter((r) => r.status === "accepted").map((r) => ({ chain: r.chain, txHash: r.txHash }))
    : [];

  async function fileAccepted() {
    if (!staker || !accepted.length) return;
    setRunning(true);
    setError(null);
    try {
      setResult(await api.file(accepted));
      setCheck(null);
    } catch (e) {
      const { sent, next } = afterFailedFiling(e);
      setError(friendly(e) + next);
      if (sent) setCheck(null); // declined in the wallet: the check still stands
    } finally {
      setRunning(false);
    }
  }

  function rowLine(i: number, status: string, code: string | null): string {
    const n = rows.length > 1 ? `Transaction ${i + 1}` : "This transaction";
    if (status === "accepted") return `${n}: accepted.`;
    if (status === "not_accepted") return `${n}: not accepted.`;
    if (status === "fix_input") return `${n}: ${friendly(new Error(code ?? ""))}`;
    if (status === "held") return `${n}: needs a person to check it.`;
    return `${n}: we couldn't check it right now. Try again shortly.`;
  }

  const OUTCOME_LINE: Record<string, string> = {
    none_accepted: "None of these was accepted as a theft, so there's nothing to file.",
    fix_input: "Fix the transactions marked below, then check again.",
    held: "This one needs a person to check it. Send it to the team below and we'll get back to you.",
    try_later: "Some transactions couldn't be checked right now. Try again shortly, so none is left out.",
    incoherent: "These don't look like one theft. List only transactions from the same theft.",
    refused: "This claim can't be filed.",
  };

  // A claim just filed keeps its answer on screen, whatever the stake reads next.
  const stop = result ? null : !connected ? T.claim.need_wallet : stake === "none" ? T.claim.need_stake : stake === "used" ? T.claim.ended : null;
  if (stop) return <div className="field-group"><Guide text={stop} /></div>;

  return (
    <div className="field-group" style={{ marginBottom: 20 }}>
      {notice ? <div className="ramp-disclosure" style={{ marginBottom: 12 }}>{notice}</div> : null}

      {rows.map((r, i) => (
        <div key={i} className="field-group">
          <div className="field-label">
            <span>{chains ? `Transaction ${rows.length > 1 ? i + 1 : ""}: chain` : `Theft transaction ${rows.length > 1 ? i + 1 : ""}`}</span>
            {rows.length > 1 ? (
              <button className="details-link" onClick={() => editRows((cur) => cur.filter((_, j) => j !== i))}>remove</button>
            ) : <span>&nbsp;</span>}
          </div>
          {chains ? (
            <div className="ramp-toggle" style={{ marginBottom: 8 }}>
              {chains.map((c) => (
                <button key={c.id} className={`ramp-toggle-btn${r.chain === c.id ? " active" : ""}`} onClick={() => setRow(i, { chain: c.id })}>
                  {c.label}
                </button>
              ))}
            </div>
          ) : null}
          <div className="field-input">
            <input placeholder={placeholder} value={r.txHash} onChange={(e) => setHash(i, e.target.value)} aria-label={`Theft transaction ${i + 1}`} />
          </div>
        </div>
      ))}

      {rows.length < max ? (
        <button className="secondary-action" style={{ width: "100%", marginBottom: 12 }}
          onClick={() => editRows((cur) => [...cur, { chain: cur[cur.length - 1].chain, txHash: "" }])}>
          + Add another transaction (same theft) · {rows.length}/{max}
        </button>
      ) : null}

      <div className="ramp-disclosure" style={{ marginBottom: 12 }}>
        {fill(T.claim.list, { max })}
      </div>

      <button className="primary-action" disabled={!valid || running} onClick={runCheck}>
        {running && !check ? "Checking..." : "Check transactions"}
      </button>

      {check ? (
        <div style={{ marginTop: 12 }}>
          {check.outcome === "ready" ? (
            <div className="ramp-disclosure">
              {accepted.length === check.results.length
                ? `All ${accepted.length} accepted.`
                : `${accepted.length} of ${check.results.length} accepted. The others won't be part of this claim.`}{" "}
              Once filed, a claim is final: transactions can't be added or changed later.
            </div>
          ) : (
            <div className="tx-status error">
              <div>{OUTCOME_LINE[check.outcome] ?? OUTCOME_LINE.refused}</div>
            </div>
          )}
          {(check.outcome !== "refused" && check.results.length > 1) || check.outcome === "fix_input" ? (
            <ul style={{ margin: "8px 0", paddingLeft: 18 }}>
              {check.results.map((r, i) => (
                <li key={i}>{rowLine(i, r.status, r.code)}</li>
              ))}
            </ul>
          ) : null}
          {check.outcome === "refused" || check.outcome === "none_accepted" || check.outcome === "incoherent" ||
          check.outcome === "held" || check.results.some((r) => r.status === "not_accepted" || r.status === "held") ? (
            // Founder 2026-10-30: every refusal points to the team for more info. Info only: the
            // team explains, it never re-checks a drain by hand to get it paid.
            <div className="ramp-disclosure" style={{ marginTop: 8 }}>
              {reviewSent ? (
                <>Sent to the ROOF team. A person will look at it and reply on Telegram.</>
              ) : (
                <>
                  Think we got it wrong? Ask a person to look at it.
                  <div className="field-input" style={{ margin: "8px 0" }}>
                    <input placeholder="Your Telegram handle (optional)" value={contact} onChange={(e) => setContact(e.target.value)} />
                  </div>
                  <button className="secondary-action" disabled={running} onClick={askForReview}>
                    {running ? "Sending..." : "Request a human review"}
                  </button>
                  <div style={{ marginTop: 8 }}>
                    Or <a href={LINKS.telegram} target="_blank" rel="noopener noreferrer">ask the ROOF team on Telegram</a>.
                  </div>
                </>
              )}
            </div>
          ) : null}
          {check.outcome === "ready" ? (
            <button className="primary-action" disabled={running} onClick={fileAccepted}>
              {running ? "Filing..." : accepted.length === check.results.length ? "File claim" : accepted.length === 1 ? "File claim for the accepted one" : `File claim for the ${accepted.length} accepted`}
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="tx-status error" style={{ marginTop: 12 }}>
          <div>{error}</div>
        </div>
      ) : null}

      {result ? <div style={{ marginTop: 12 }}>{result}</div> : null}
    </div>
  );
}
