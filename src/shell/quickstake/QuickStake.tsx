// Quick stake (B66) inside step 1 of the Stake tab: amount → approve → staked, then the pool's own step 1 with the new
// wallet already open. It holds a new wallet's key, so the main page loads it only when a stake starts (load.ts).
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { ChainAdapter } from "../../chains/types";
import { fill, T } from "./hq";
import { linked, withLink } from "./phoneLink";
import type { Return } from "./phoneLink";
import "./quick.css";
import type { StakeSeen } from "./open";
import type { QuickPool } from "./pool";
import { sameWallet } from "./same";
import { FundCard } from "./screens/FundCard";
import { PhoneWallets } from "./screens/PhoneWallets";
import { StakeDoneStep } from "../components/StakeSteps";
import { StartCard } from "./screens/StartCard";
import { StepOne } from "./screens/StepOne";
import { WalletCard } from "./screens/WalletCard";
import { WorkCard } from "./screens/WorkCard";
import { useQuickStake } from "./useQuickStake";

export interface QuickStakeProps {
  adapter: ChainAdapter;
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

export function QuickStake({ adapter, pool, back, first, pressed, own, stake }: QuickStakeProps) {
  const payer = withLink(pool.usePayer(), linked());
  const q = useQuickStake(pool, payer, back);
  const [amount, setAmount] = useState(first);
  const [connecting, setConnecting] = useState(false);
  const [fresh, setFresh] = useState(pressed);
  const { kept, justStaked, stakeSeen } = q;
  // A network a few seconds behind still says "no stake": never the empty form right after staking.
  const waiting = stake === "reading" || (stake === "none" && justStaked);
  useEffect(() => { if (stake === "there") stakeSeen(); }, [stake, stakeSeen]);
  const wallet = <adapter.Wallet />;
  const pay = <PhoneWallets pool={pool} amount={amount}>{wallet}</PhoneWallets>;
  const staked = kept?.stage === "staked" || kept?.stage === "added";
  const mine = !!kept && sameWallet(payer.address, kept.address);

  const body = () => {
    if (!q.ready) return null;
    const start = (auto: boolean) => (
      <StartCard pool={pool} payer={payer} wallet={pay} amount={amount} setAmount={setAmount} busy={q.busy} problem={q.problem} auto={auto}
        onStart={(n) => void q.start(n, () => setFresh(false))} />
    );
    // A wallet made for an earlier try that never got money: the amount just typed counts, not the old one. A
    // wallet already saved in the user's own app is finished with: this is a new stake.
    if (fresh && (!kept || kept.stage === "made" || kept.backedUp)) return start(true);
    if (kept && !staked) {
      if (kept.stage === "funded") return <WorkCard step={q.step} problem={q.problem} onRetry={() => void q.finish(kept)} />;
      return <FundCard pool={pool} payer={payer} wallet={pay} kept={kept} busy={q.busy} problem={q.problem} onSend={() => void q.send()} onBack={() => void q.again()} />;
    }
    if (kept && staked && mine) {
      return (
        <>
          {waiting ? <StakeDoneStep title={T.start.reading} /> : own}
          {!kept.backedUp && q.local ? <WalletCard kept={kept} readWords={q.readWords} onConnect={() => setConnecting(true)} /> : null}
          {connecting && q.local ? <div className="step active"><div className="step-hint">{T.back.body}</div>{wallet}</div> : null}
          {q.unproven ? (
            <div className="step active">
              <div className="step-h">{T.prove.title}</div>
              <div className="step-hint">{fill(T.prove.body, { wallet: payer.name })}</div>
              <button className="primary-action" disabled={q.busy} onClick={() => void q.prove()}>{T.prove.button}</button>
              {q.problem ? <div className="step-warn-box">{q.problem}</div> : null}
            </div>
          ) : null}
        </>
      );
    }
    if (kept && staked && !kept.backedUp) {
      return (
        <div className="step active">
          <StepOne title={T.done.yours} />
          <button className="primary-action" disabled={q.busy} onClick={() => void q.reopen()}>{T.back.button}</button>
          {connecting ? <div className="quick-gap">{wallet}</div> : null}
          {q.problem ? <div className="step-warn-box">{q.problem}</div> : null}
        </div>
      );
    }
    return start(false);
  };

  return <div className="quick-page">{body()}</div>;
}
