import { useEffect, useState } from "react";
import { POOL } from "../lib/pool";
import { useAction, useClient } from "../lib/client";
import type { AppClient } from "../lib/client";
import {
  backPool,
  cancelBackerWithdrawal,
  claimBackerYield,
  completeBackerWithdrawal,
  matureBacking,
  requestBackerWithdrawal,
} from "../lib/actions";
import { fmtUsdc, fmtYield, readMyBacking, readPoolStats } from "../lib/reads";
import type { MyBacking } from "../lib/reads";
import { TxStatus } from "./TxStatus";
import { BackForm, BackingStatus, BackSide } from "../../../shell/components/BackParts";
import type { BackingRead } from "../../../shell/components/BackParts";
import { T } from "../../../shell/quickstake/hq";
import { MIN_BRIDGEABLE_RAW } from "../lib/network";
import { evmBurnToAdapter, finishOnStellar, relayAction, relayHomeAction, relayMature, solanaBurnToAdapter } from "../lib/crosschain";
import { useWalletPurse } from "../../../shell/quickstake/walletUsdc";
import { useStaker } from "../lib/useStaker";
import { useTick } from "../../../shell/lib/useTick";

// Back the pool tab (2026-09-24): like Stake, without covered wallets. Backing adds
// capacity for claims; it earns no coverage. Stellar wallets act directly. EVM/Solana wallets back
// through the BACK adapter over CCTP (its own safu-account, separate from the staking one; proven
// live by e2e groups BB/BBS); later steps are owner-signed and relayed.

function when(ts: number): string {
  if (!ts) return "--";
  const d = new Date(ts * 1000);
  return d.getTime() <= Date.now() ? "now" : d.toLocaleString();
}

export function BackPanel() {
  const client = useClient<AppClient>();
  // Also re-renders, so the buttons below appear when a "ready" time passes.
  const tick = useTick();
  const { address: backer, crossChain, failed: noAccount } = useStaker(client, "back", tick);
  const [progress, setProgress] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [backing, setBacking] = useState<MyBacking | null>(null);
  // failed = we don't know, which must never read as "no backing".
  const [read, setRead] = useState<BackingRead>("loading");
  const [pool, setPool] = useState({ totalStaked: 0n, totalStakers: 0 });
  const [refreshKey, setRefreshKey] = useState(0);

  const purse = useWalletPurse("stellar", client.kind, client.address, `${refreshKey}:${tick}`);

  // Another wallet: forget the last one's backing.
  useEffect(() => {
    setBacking(null);
    setRead("loading");
  }, [backer]);
  useEffect(() => {
    let cancelled = false;
    void readPoolStats(client).then((stats) => !cancelled && setPool(stats)).catch(() => undefined);
    if (backer) {
      void readMyBacking(backer).then((b) => {
        if (cancelled) return;
        setBacking(b);
        setRead("ok");
      }).catch(() => !cancelled && setRead((r) => (r === "ok" ? r : "failed"))); // keep what is shown
    }
    return () => {
      cancelled = true;
    };
  }, [client, backer, refreshKey, tick]);

  const done = <T,>(p: Promise<T>) => p.finally(() => setRefreshKey((k) => k + 1));
  const backAction = useAction((signal) => done((async () => {
    if (!crossChain) return backPool(client, amount);
    const kind = client.kind as "evm" | "solana";
    try {
      setProgress(`Sending ${amount} USDC on ${kind === "evm" ? POOL.evm.label : POOL.solana.label}...`);
      const usdc6 = BigInt(Math.round(Number(amount) * 1e6));
      const burn = kind === "evm" ? await evmBurnToAdapter(client, usdc6, "back", setProgress) : await solanaBurnToAdapter(client, usdc6, "back");
      const account = await finishOnStellar("back", kind, burn, setProgress, signal);
      return `Backing added from your ROOF account ${account.slice(0, 6)}...`;
    } finally {
      setProgress(null);
    }
  })()));
  const need = () => {
    if (!backer) throw new Error("Connect a wallet first.");
    return backer;
  };
  const matureAction = useAction(() => done(crossChain ? relayMature(need()) : matureBacking(client)));
  const requestAction = useAction(() => done(crossChain
    ? relayAction(client, need(), "request_back_withdrawal", { amount: String(backing?.amount ?? 0n) })
    : requestBackerWithdrawal(client, backing?.amount ?? 0n)));
  const cancelAction = useAction(() => done(crossChain ? relayAction(client, need(), "cancel_back_withdrawal") : cancelBackerWithdrawal(client)));
  const completeAction = useAction(() => done(crossChain
    ? relayHomeAction(client, need(), "complete_back_withdrawal_home", {}, setProgress).finally(() => setProgress(null))
    : completeBackerWithdrawal(client)));
  // r3: take backer yield any time, backing untouched. EVM / Solana: sent home over CCTP.
  const takeYieldAction = useAction(() => done(crossChain
    ? relayHomeAction(client, need(), "claim_backer_yield_home", {}, setProgress).finally(() => setProgress(null))
    : claimBackerYield(client)));

  const now = Date.now() / 1000;
  const canMature = !!backing && backing.pendingAmount > 0n && backing.pendingMaturesAt <= now;
  const canRequest = !!backing && backing.amount > 0n && backing.withdrawAmount === 0n;
  const hasRequest = !!backing && backing.withdrawAmount > 0n;
  const canComplete = hasRequest && backing!.withdrawReadyAt <= now;

  return (
    <div className="panel">
      <div>
        <BackForm connected={!!client.address} amount={amount} setAmount={setAmount} ready={!!client.address && Number(amount) > 0} running={backAction.isRunning}
          busyLabel="Backing..." onBack={() => backAction.dispatch()} bridged={crossChain} has={purse && purse.usdc6}
          status={<>{progress ? <div className="ramp-disclosure" style={{ marginTop: 8 }}>{progress}</div> : null}<TxStatus action={backAction} /></>} />

        <div className="field-group" style={{ marginTop: 20 }}>
          <div className="field-label">
            <span>Your backing</span>
            <span>&nbsp;</span>
          </div>
          {!backing ? <BackingStatus connected={!!client.address} read={noAccount ? "failed" : read} /> : (
            <>
              <div className="side-stat">
                <div className="k">{T.backing.counting}</div>
                <div className="v">{fmtUsdc(backing.amount)} USDC</div>
              </div>
              {backing.pendingAmount > 0n ? (
                <div className="side-stat">
                  <div className="k">{T.backing.waiting}</div>
                  <div className="v">
                    {fmtUsdc(backing.pendingAmount)} USDC · ready {when(backing.pendingMaturesAt)}
                  </div>
                </div>
              ) : null}
              {backing.yieldOwed > 0n ? (
                <div className="side-stat">
                  <div className="k">Yield earned</div>
                  <div className="v">{fmtYield(backing.yieldOwed)} USDC</div>
                </div>
              ) : null}
              {hasRequest ? (
                <div className="side-stat">
                  <div className="k">{T.backing.requested}</div>
                  <div className="v">
                    {fmtUsdc(backing.withdrawAmount)} USDC · ready {when(backing.withdrawReadyAt)}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        {canMature ? (
          <>
            <button className="secondary-action" style={{ width: "100%" }} disabled={matureAction.isRunning}
              onClick={() => matureAction.dispatch()}>
              {matureAction.isRunning ? "Updating..." : T.backing.count}
            </button>
          </>
        ) : null}
        {/* Results sit outside the conditional blocks: each step hides its own button once done,
            and the result must stay visible (2026-09-25, links vanished right away). */}
        <TxStatus action={matureAction} />
        {canRequest ? (
          <>
            <button className="secondary-action" style={{ width: "100%" }} disabled={requestAction.isRunning}
              onClick={() => requestAction.dispatch()}>
              {requestAction.isRunning ? "Requesting..." : T.backing.request}
            </button>
            <div className="step-hint">{T.backing.notice}</div>
          </>
        ) : null}
        <TxStatus action={requestAction} />
        {hasRequest ? (
          <>
            <button className="secondary-action" style={{ width: "100%" }}
              disabled={!canComplete || completeAction.isRunning} onClick={() => completeAction.dispatch()}>
              {completeAction.isRunning ? "Collecting..." : T.backing.collect}
            </button>
            <button className="secondary-action" style={{ width: "100%", marginTop: 8 }}
              disabled={cancelAction.isRunning} onClick={() => cancelAction.dispatch()}>
              {cancelAction.isRunning ? "Cancelling..." : T.backing.cancel}
            </button>
          </>
        ) : null}
        <TxStatus action={completeAction} />
        <TxStatus action={cancelAction} />
        {backing && backing.yieldOwed >= (crossChain ? MIN_BRIDGEABLE_RAW : 1n) ? (
          <button className="secondary-action" style={{ width: "100%", marginTop: 8 }}
            disabled={takeYieldAction.isRunning} onClick={() => takeYieldAction.dispatch()}>
            {takeYieldAction.isRunning ? "Sending..." : `Take ${fmtYield(backing.yieldOwed)} USDC yield`}
          </button>
        ) : null}
        <TxStatus action={takeYieldAction} />
      </div>

      <div>
        <div className="side-stat">
          <div className="k">Total staked</div>
          <div className="v">{fmtUsdc(pool.totalStaked)} USDC</div>
        </div>
        <BackSide />
      </div>
    </div>
  );
}
