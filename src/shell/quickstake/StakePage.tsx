// /stake (B66): the only page that ever holds a new wallet's key. Amount → approve → staked, then the pool's own
// panels (cover, unstake, claim, collect) with the new wallet already open.
import { useState } from "react";
import type { ChainAdapter, PoolTab } from "../../chains/types";
import { SiteHeader } from "../components/SiteHeader";
import { fill, T } from "./hq";
import { linked, withLink } from "./phoneLink";
import type { Return } from "./phoneLink";
import type { QuickPool } from "./pool";
import { sameWallet } from "./same";
import { FundCard } from "./screens/FundCard";
import { PhoneWallets } from "./screens/PhoneWallets";
import { StartCard } from "./screens/StartCard";
import { WalletCard } from "./screens/WalletCard";
import { WorkCard } from "./screens/WorkCard";
import { useQuickStake } from "./useQuickStake";

const TABS: { id: PoolTab; label: string }[] = [
  { id: "stake", label: T.done.yours }, { id: "file", label: "File a claim" }, { id: "collect", label: "Collect payout" },
];

function Manage({ adapter }: { adapter: ChainAdapter }) {
  const [tab, setTab] = useState<PoolTab>("stake");
  const Panel = adapter.panels[tab];
  return (
    <>
      <adapter.Unfinished />
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={`tab${tab === t.id ? " active" : ""}`} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      <Panel />
    </>
  );
}

export function StakePage({ adapter, pool, back }: { adapter: ChainAdapter; pool: QuickPool; back: Return | null }) {
  const payer = withLink(pool.usePayer(), linked());
  const q = useQuickStake(pool, payer, back);
  const [amount, setAmount] = useState(() => new URLSearchParams(window.location.search).get("amount") ?? "");
  const [connecting, setConnecting] = useState(false);
  const { kept } = q;
  const wallet = <adapter.Wallet />;
  const pay = <PhoneWallets pool={pool} amount={amount}>{wallet}</PhoneWallets>;
  const staked = kept?.stage === "staked" || kept?.stage === "added";
  const mine = !!kept && sameWallet(payer.address, kept.address);

  const body = () => {
    if (!q.ready) return null;
    if (kept && !staked) {
      if (kept.stage === "funded") return <WorkCard step={q.step} problem={q.problem} onRetry={() => void q.finish(kept)} />;
      return <FundCard pool={pool} payer={payer} wallet={pay} kept={kept} busy={q.busy} problem={q.problem} onSend={() => void q.send()} onBack={() => void q.again()} />;
    }
    if (kept && staked && mine) {
      return (
        <>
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
          <Manage adapter={adapter} />
        </>
      );
    }
    if (kept && staked && !kept.backedUp) {
      return (
        <div className="step active">
          <div className="step-h">{T.done.yours}</div>
          <button className="primary-action" disabled={q.busy} onClick={() => void q.reopen()}>{T.back.button}</button>
          {connecting ? <div className="quick-gap">{wallet}</div> : null}
          {q.problem ? <div className="step-warn-box">{q.problem}</div> : null}
        </div>
      );
    }
    return <StartCard pool={pool} payer={payer} wallet={pay} amount={amount} setAmount={setAmount} busy={q.busy} problem={q.problem} onStart={(n) => void q.start(n)} />;
  };

  return (
    <>
      <SiteHeader wallet={wallet} view="main" />
      <section className="dapp"><div className="wrap"><div className="dapp-shell quick-page">{body()}</div></div></section>
    </>
  );
}
