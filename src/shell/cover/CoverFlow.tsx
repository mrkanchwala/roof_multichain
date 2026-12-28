// B52: ONE covered-wallet flow for every pool (spec 2026-12-16 §1, MM wording, eng review).
//   1 Stake  ->  2 Add covered wallets (one staking-wallet approval for up to 3)  ->  3 Prove it's yours
// The whole path shows up front. Each pool passes its stake step and three adapters; this file owns
// the steps, rows and words. No inline styles here (design rule §4): classes in index.css "cover-".
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { FAQ_ANSWER, faqAnswerHref } from "../lib/links";
import { useTick } from "../lib/useTick";
import { coverStatus, shortAddr } from "../components/StakeSteps";
import { ProofBox } from "../proof/ProofBox";
import type { ProofNet } from "../proof/types";
import { CHAIN_NAME, type CoverChain, type EvmKey, splitPasted } from "./detectChain";
import { loadRows, saveRows } from "./pendingStore";
import {
  type BatchRowResult, type Row, addedAt, applyBatch, approvalFailed, approving, confirmed, draftRows, expireDue, holdsSlot,
  nextToProve, removeRow, rowText, sendSeen, toSend,
} from "./rows";

export type CoverAdapters = {
  /** One staking-wallet approval (or a live pass) for the batch; the backend's per-row answers. */
  addBatch: (rows: { chain: CoverChain; wallet: string }[]) => Promise<BatchRowResult[]>;
  /** Asks once whether the row's send landed; true when the wallet is now covered. */
  confirm: (row: Row, proofTx?: string | null) => Promise<boolean>;
  /** True while the check with this code is still waiting for its send. */
  checkCode: (code: string) => Promise<boolean>;
};

type Props = {
  pool: string;
  staker: string | null;
  staked: boolean;
  /** False until the stake was read once: nothing is said about cover before that. */
  stakeRead: boolean;
  /** Step 1's body: each pool's own stake / manage screens. */
  stakeStep: ReactNode;
  /** The staking wallet's name, for "Approve in Freighter". */
  walletName: string;
  stakingWallets: readonly (string | null | undefined)[];
  evm: EvmKey;
  max: number;
  /** The pool's own count (null = still reading). */
  coveredCount: number | null;
  /** Unix seconds the live pass ends, or null (then step 2 asks for one approval). */
  passUntil: number | null;
  net: ProofNet;
  poolParam: string | null;
  adapters: CoverAdapters;
  /** A wallet became covered: the pool re-reads its count. */
  onCovered: () => void;
  /** Replaces step 2's locked line (e.g. a stake that paid a claim). */
  lockedHint?: string;
  error: (e: unknown) => string;
};

const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
const nowS = () => Math.floor(Date.now() / 1000);

export function CoverFlow(p: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const tick = useTick(5_000);

  // Rows this browser added before (needs a send / covered), re-checked by their code.
  useEffect(() => {
    if (!p.staker) return setRows([]);
    const stored = loadRows(p.pool, p.staker);
    setRows(stored);
    let cancelled = false;
    Promise.all(stored.map(async (r): Promise<Row> => {
      if ((r.status !== "needs_proof" && r.status !== "checking") || !r.code) return r;
      const live = await p.adapters.checkCode(r.code).catch(() => true);
      if (live) return r;
      return r.expiresAt && r.expiresAt <= nowS() ? { ...r, status: "expired" } : { ...r, status: "covered", method: "self_transfer", coveredAt: addedAt() };
    })).then((checked) => !cancelled && setRows(checked));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per pool + staker
  }, [p.pool, p.staker]);

  useEffect(() => setRows((r) => expireDue(r, nowS())), [tick]);
  useEffect(() => {
    if (p.staker) saveRows(p.pool, p.staker, rows);
  }, [rows, p.pool, p.staker]);

  const counted = p.coveredCount ?? rows.filter((r) => r.status === "covered").length;
  const status = p.staker && !p.stakeRead ? { text: "Checking…", cls: "" } : coverStatus(p.staked, p.coveredCount, p.max);
  // Covered wallets this browser never listed (added elsewhere) hold a slot too.
  const elsewhere = Math.max(0, counted - rows.filter((r) => r.status === "covered").length);
  const free = Math.max(0, p.max - elsewhere - rows.filter(holdsSlot).length);
  const pending = toSend(rows);
  const proving = nextToProve(rows);
  const passLive = p.passUntil !== null && p.passUntil > nowS();
  const step = !p.staked ? 1 : pending.length || rows.length === 0 ? 2 : proving ? 3 : 2;
  const allDone = p.staked && counted > 0 && !proving && pending.length === 0;

  function paste(value: string) {
    setText(value);
    setMsg(null);
  }

  const draft = () => draftRows(splitPasted(text), p.evm, rows, p.max, p.stakingWallets, elsewhere);

  function addToList() {
    const out = draft();
    setRows(out.rows);
    setText("");
    setMsg(out.note);
  }

  async function approve() {
    // Anything still in the box goes in with this batch: one approval for all of it.
    const out = text.trim() ? draft() : { rows, note: null };
    setText("");
    setMsg(out.note);
    const batch = toSend(out.rows);
    if (batch.length === 0) return setRows(out.rows);
    setRows(approving(out.rows));
    setBusy(true);
    try {
      const results = await p.adapters.addBatch(batch.map((r) => ({ chain: r.chain as CoverChain, wallet: r.wallet })));
      setRows((cur) => applyBatch(cur, results));
      if (results.some((r) => r.status === "covered")) p.onCovered();
    } catch (e) {
      setRows((cur) => approvalFailed(cur));
      setMsg(p.error(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmRow(row: Row, proofTx?: string | null): Promise<boolean> {
    const ok = await p.adapters.confirm(row, proofTx).catch((e) => {
      setMsg(p.error(e));
      return false;
    });
    if (ok) {
      setRows((cur) => confirmed(cur, row.wallet));
      p.onCovered();
    }
    return ok;
  }

  function sendAgain(row: Row) {
    setRows((cur) => draftRows([row.wallet], p.evm, cur, p.max, p.stakingWallets, elsewhere).rows);
  }

  return (
    <div className="cover-flow">
      <Stepper step={step} allDone={allDone} staked={p.staked} />
      <div className="cover-line">
        Two approvals in your staking wallet: one to stake, one to add your covered wallets. A new wallet may also
        need one small send to itself.
      </div>

      {/* Step 1 draws its own box (StakeSteps: open, done, manage). */}
      <section className="cover-stake" aria-label="Step 1: Stake">{p.stakeStep}</section>

      <section className={`step cover-step ${!p.staked ? "locked" : step === 2 ? "active" : counted > 0 ? "done" : ""}`}
        aria-label="Step 2: Add covered wallets">
        <div className="step-h">
          <span className="step-n">{p.staked && counted > 0 && step !== 2 ? "✓" : "2"}</span>Add covered wallets
          <span className={`step-r ${status.cls}`}>{status.text}</span>
        </div>
        {!p.staked ? (
          <div className="step-hint">{p.lockedHint ?? (p.stakeRead && p.coveredCount
            ? "Cover ended when you withdrew. Stake again to bring it back." : "Stake first, then add the wallets you want covered.")}</div>
        ) : (
          <>
            {passLive ? <div className="cover-pass">Approved for adding wallets until {hhmm(p.passUntil!)}</div> : null}
            <RowList rows={rows} onRemove={(w) => setRows((cur) => removeRow(cur, w))} onSendAgain={sendAgain} />
            {free > 0 ? (
              <>
                <textarea className="cover-paste" rows={2} value={text} onChange={(e) => paste(e.target.value)}
                  onBlur={() => text.trim() && addToList()} aria-label="Wallets to cover"
                  placeholder={`Paste up to ${free} wallet address${free === 1 ? "" : "es"}: Ethereum, Solana or Stellar`} />
                <div className="step-hint">
                  Only thefts that happen after you add a wallet are covered. The chain is read from the address.{" "}
                  <a href={faqAnswerHref(FAQ_ANSWER.addCovered)}>What's a covered wallet?</a>
                </div>
              </>
            ) : null}
            {pending.length > 0 || text.trim() ? (
              // Keeps the focus in the box: leaving it adds a row, which moved this button from under the click (B66 Run 1).
              <button className="primary-action cover-main" disabled={busy} onMouseDown={(e) => e.preventDefault()} onClick={approve}>
                {busy ? `Waiting for ${p.walletName}…` : passLive ? "Add covered wallets" : `Approve in ${p.walletName}`}
              </button>
            ) : null}
            {msg ? <div className="tx-status msg cover-msg"><div>{msg}</div></div> : null}
          </>
        )}
      </section>

      <section className={`step cover-step ${step === 3 ? "active" : allDone ? "done" : "locked"}`} aria-label="Step 3: Prove it's yours">
        <div className="step-h">
          <span className="step-n">{allDone ? "✓" : "3"}</span>Prove it's yours
        </div>
        {proving ? (
          <ProofBox key={proving.wallet} target={{
            chain: proving.chain as CoverChain, wallet: proving.wallet, amount: proving.amount ?? "", asset: proving.asset ?? "",
            code: proving.code ?? null, expiresAt: proving.expiresAt ?? null,
          }} net={p.net} pool={p.poolParam} confirm={(tx) => confirmRow(proving, tx)}
            onSent={(tx) => setRows((cur) => sendSeen(cur, proving.wallet, tx))} />
        ) : (
          <div className="step-hint">
            {allDone ? `${counted} of ${p.max} wallets covered.` : "Each new wallet may need one small send to itself. Only the network fee leaves it."}
          </div>
        )}
      </section>
    </div>
  );
}

const STEPS = ["Stake", "Add covered wallets", "Prove it's yours"];

function Stepper({ step, allDone, staked }: { step: number; allDone: boolean; staked: boolean }) {
  return (
    <ol className="cover-stepper" aria-label="Steps">
      {STEPS.map((name, i) => {
        const n = i + 1;
        const done = n === 1 ? staked : allDone || n < step;
        const state = done ? "done" : n === step ? "now" : "todo";
        return (
          <li key={name} className={`cover-marker ${state}`} aria-current={state === "now" ? "step" : undefined}>
            <span className="cover-dot">{done ? "✓" : n}</span>
            <span className="cover-name">{name}</span>
          </li>
        );
      })}
    </ol>
  );
}

function RowList({ rows, onRemove, onSendAgain }: {
  rows: Row[]; onRemove: (wallet: string) => void; onSendAgain: (row: Row) => void;
}) {
  return (
    <>
      {rows.map((r) => (
        <div className={`step-wallet cover-row ${r.status}`} key={`${r.chain}-${r.wallet}`}>
          <span>
            <span className="c">{r.chain ? CHAIN_NAME[r.chain] : "Unknown"}</span>&nbsp; <span title={r.wallet}>{shortAddr(r.wallet)}</span>
          </span>
          <span className="s">
            {rowText(r)}
            {r.status === "expired" ? (
              <> · <button className="step-link inline" onClick={() => onSendAgain(r)}>Send again</button></>
            ) : null}
            {r.status === "not_added" || r.status === "error" ? (
              <button className="step-link inline cover-remove" aria-label={`Remove ${shortAddr(r.wallet)}`}
                onClick={() => onRemove(r.wallet)}>×</button>
            ) : null}
          </span>
        </div>
      ))}
    </>
  );
}
