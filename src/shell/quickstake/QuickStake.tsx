// Quick stake (B66) inside step 1 of the Stake tab: amount → approve → staked, then the pool's own step 1 with the new
// wallet already open. It holds a new wallet's key, so the main page loads it only when a stake starts (load.ts).
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { fill, T } from "./hq";
import { linked, withLink } from "./phoneLink";
import type { Return } from "./phoneLink";
import "./quick.css";
import type { StakeSeen } from "./open";
import type { QuickPool } from "./pool";
import { sameWallet } from "./same";
import { useLeaveWarning } from "./leaveWarning";
import { FundCard } from "./screens/FundCard";
import { OpenCard } from "./screens/OpenCard";
import { PhoneWallets } from "./screens/PhoneWallets";
import { useSaveWallet } from "./useSaveWallet";
import { useSetSaveMark } from "../components/Guide";
import { shortAddr, StakeDoneStep } from "../components/StakeSteps";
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
}

export function QuickStake({ pool, back, first, pressed, own, stake }: QuickStakeProps) {
  const payer = withLink(pool.usePayer(), linked());
  const q = useQuickStake(pool, payer, back);
  const [amount, setAmount] = useState(first);
  const [fresh, setFresh] = useState(pressed);
  const { kept, justStaked, stakeSeen } = q;
  const save = useSaveWallet(pool, kept, q.unproven, q.prove);
  const [copied, setCopied] = useState(false);
  const onCopied = useCallback(() => setCopied(true), []);
  // A network a few seconds behind still says "no stake": never the empty form right after staking.
  const waiting = stake === "reading" || (stake === "none" && justStaked);
  useEffect(() => { if (stake === "there") stakeSeen(); }, [stake, stakeSeen]);
  const phone = <PhoneWallets pool={pool} amount={amount} />;
  const staked = kept?.stage === "staked" || kept?.stage === "added";
  // Money is in it, or on its way, and only this browser holds it.
  useLeaveWarning(!!kept && kept.stage !== "made" && !kept.backedUp);
  const mine = !!kept && sameWallet(payer.address, kept.address);
  useSetSaveMark(staked && !kept.backedUp ? "open" : q.saved && mine ? "done" : null);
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
    if (another && (!kept || kept.stage === "made" || kept.backedUp)) return own;
    if (fresh && (!kept || kept.stage === "made" || kept.backedUp)) return start(!q.problem); // a start that failed waits for the user: never again by itself
    if (kept && !staked) {
      if (kept.stage === "funded") return <WorkCard step={q.step} problem={q.problem} onRetry={() => void q.finish(kept)} />;
      return <FundCard pool={pool} payer={payer} phone={phone} kept={kept} busy={q.busy} problem={q.problem} onSend={() => void q.send()} onBack={() => void q.again()} />;
    }
    if (kept && staked && mine) {
      return (
        <>
          {waiting ? <StakeDoneStep title={T.start.reading} /> : own}
          {!kept.backedUp && (q.local || q.unproven) ? (
            <SaveCard kept={kept} unproven={q.unproven} copied={copied} state={save.state} words={<CopyWords kept={kept} onCopied={onCopied} />}
              onConnect={save.connect} onSign={() => void save.prove()} />
          ) : null}
          {kept.backedUp && q.saved ? <div role="status"><StakeDoneStep title={T.save.done} /></div> : null}
        </>
      );
    }
    if (kept && staked && !kept.backedUp) {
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

  return <div className="quick-page">{body()}</div>;
}
