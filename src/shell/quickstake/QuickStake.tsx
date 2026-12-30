// Quick stake (B66) inside step 1 of the Stake tab: amount → payout wallet in the user's app → approve → staked, then
// the pool's own step 1 with the new wallet already open. It holds a new wallet's key, so the main page loads it only when a stake starts (load.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { fill, T } from "./hq";
import { linked, withLink } from "./phoneLink";
import type { Return } from "./phoneLink";
import "./quick.css";
import type { StakeSeen } from "./open";
import type { QuickPool } from "./pool";
import { sameWallet } from "./same";
import { useLeaveWarning } from "./leaveWarning";
import { inUsersApp } from "../../keys/protocol";
import { FundCard } from "./screens/FundCard";
import { ImportCard } from "./screens/ImportCard";
import { OpenCard } from "./screens/OpenCard";
import { PhoneWallets, phoneWalletsShown } from "./screens/PhoneWallets";
import { useSaveWallet } from "./useSaveWallet";
import { useSetSaveMark } from "../components/Guide";
import { shortAddr, StakeDoneStep, StakeReadingStep } from "../components/StakeSteps";
import { CopyWords } from "./screens/CopyWords";
import { SaveCard } from "./screens/SaveCard";
import { StartCard } from "./screens/StartCard";
import { StepOne } from "./screens/StepOne";
import { WorkCard } from "./screens/WorkCard";
import { useQuickStake } from "./useQuickStake";

export interface QuickStakeProps {
  pool: QuickPool;
  /** What a phone's wallet app sent back in the address. */
  back: Return | null;
  /** The amount typed in the Stake box or in the link. */
  first: string;
  /** Stake was pressed with that amount: go on without asking for a second click. */
  pressed: boolean;
  /** The pool's own step 1, shown again once the stake is in. */
  own: ReactNode;
  stake: StakeSeen;
  /** How many wallets the connected wallet's stake covers; null = not known. */
  covered: number | null;
  /** The wallet that paid was covered just now: the panel reads its count again. */
  onCovered: () => void;
}

export function QuickStake({ pool, back, first, pressed, own, stake, covered, onCovered }: QuickStakeProps) {
  const payer = withLink(pool.usePayer(), linked());
  const q = useQuickStake(pool, payer, back, covered, onCovered);
  const [amount, setAmount] = useState(first);
  const [fresh, setFresh] = useState(pressed);
  const { kept, justStaked, stakeSeen } = q;
  const save = useSaveWallet(pool, kept, q.unproven, q.prove);
  const [copied, setCopied] = useState(false);
  const onCopied = useCallback(() => setCopied(true), []);
  // A network a few seconds behind still says "no stake": never the empty form right after staking.
  const waiting = stake === "reading" || (stake === "none" && justStaked);
  useEffect(() => { if (stake === "there") stakeSeen(); }, [stake, stakeSeen]);
  useEffect(() => { if (justStaked) setAmount(""); }, [justStaked]); // staked: the next stake starts from an empty box
  const phone = phoneWalletsShown(pool) ? <PhoneWallets pool={pool} amount={amount} /> : null;
  const staked = kept?.stage === "staked" || kept?.stage === "added";
  /** The user's own app has it and the stake is in: a new stake may start. */
  const settled = !!kept && inUsersApp(kept);
  // Money is on its way and not staked yet, or only this browser holds the wallet it is in.
  useLeaveWarning(!!kept && kept.stage !== "made" && !settled);
  const mine = !!kept && sameWallet(payer.address, kept.address);
  useSetSaveMark(staked && !settled ? "open" : q.saved && mine ? "done" : null);
  // Another wallet was connected, and it has its own stake here (or that can't be read): its own step, not a new stake.
  const another = !!payer.address && !mine && (stake === "there" || stake === "failed");

  const body = () => {
    if (!q.ready) return <OpenCard pool={pool} problem={q.unopened} onRetry={q.load} />;
    // Stake was pressed already: say what is happening, never flash the empty form again.
    if (fresh && q.busy && !q.problem) return <OpenCard pool={pool} problem={null} onRetry={q.load} />;
    const start = (auto: boolean) => (
      <StartCard pool={pool} payer={payer} phone={phone} amount={amount} setAmount={setAmount} busy={q.busy || stake === "reading"} problem={q.problem} auto={auto}
        onStart={(n) => void q.start(n, () => setFresh(false))} />
    );
    // A wallet made for an earlier try that never got money: the amount just typed counts, not the old one. A
    // wallet already saved in the user's own app is finished with: this is a new stake.
    const free = !kept || kept.stage === "made" || settled;
    if (kept && q.uncovered && !mine) return <WorkCard bridged={kept.kind !== pool.native} sent={false} step={T.work.adding} problem={q.problem} onRetry={() => void q.finish(kept)} />;
    if (another && free) return own;
    if (fresh && free) return start(!q.failed); // a start that failed waits for the user: never again by itself
    if (kept && !staked) {
      if (kept.stage === "funded") return <WorkCard bridged={kept.kind !== pool.native} sent={!!kept.burnTx} step={q.step} problem={q.problem} onRetry={() => void q.finish(kept)} />;
      if (kept.stage === "made" && !kept.imported) return <ImportCard kept={kept} busy={q.busy} problem={q.problem} onImported={() => void q.imported()} onBack={() => void q.again()} />;
      return <FundCard pool={pool} payer={payer} phone={phone} kept={kept} busy={q.busy} ask={q.ask} problem={q.problem} onSend={() => void q.send()} onBack={() => void q.again()} />;
    }
    if (kept && staked && mine) {
      return (
        <>
          {waiting ? <StakeReadingStep /> : own}
          {q.notCovered !== null && stake === "there" ? (
            <div className="step-warn-box" role="alert">
              {fill(T.cover.failed, { address: shortAddr(kept.covered) })} {q.notCovered}{" "}
              <button className="step-link inline" disabled={q.busy} onClick={() => void q.finish(kept)}>{T.cover.failed_again}</button>
            </div>
          ) : null}
          {settled && kept.imported && q.local ? <div className="step-hint quick-later">{kept.stage === "added" ? `${T.import.done} ` : ""}{fill(T.import.later, { address: shortAddr(kept.address) })}</div> : null}
          {!settled && (q.local || q.unproven) ? (
            <SaveCard kept={kept} unproven={q.unproven} copied={copied} state={save.state} words={<CopyWords kept={kept} onCopied={onCopied} />}
              onConnect={save.connect} onSign={() => void save.prove()} />
          ) : null}
          {kept.backedUp && q.saved ? <div role="status"><StakeDoneStep title={T.save.done} /></div> : null}
        </>
      );
    }
    if (kept && staked && !settled) {
      return (
        <>
          {another ? own : null}
          <div className="step active">
            <StepOne title={payer.address ? T.back.first : T.done.yours} />
            <div className="step-hint">{fill(T.back.why, { payer: shortAddr(kept.covered) })}</div>
            <div className="step-rows"><div className="step-row"><span className="k">{T.done.wallet}</span><span className="v">{shortAddr(kept.address)}</span></div></div>
            <button className="primary-action" disabled={q.busy} onClick={() => void q.reopen()}>{T.back.button}</button>
            {q.problem ? <div className="step-warn-box">{q.problem}</div> : null}
          </div>
        </>
      );
    }
    return start(false);
  };

  // The import screen is long and the approve screen short: on a phone the page would stay below the new one.
  const top = useRef<HTMLDivElement>(null);
  const approving = !!kept?.imported && kept.stage === "made";
  const was = useRef(approving);
  useEffect(() => {
    if (approving && !was.current) top.current?.scrollIntoView({ block: "center" });
    was.current = approving;
  }, [approving]);

  return <div className="quick-page" ref={top}>{body()}</div>;
}
