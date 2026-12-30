import { useEffect, useState } from "react";
import { useAction, useClient, useOwner } from "../lib/client";
import { back, cancelBackerWithdrawal, claimBackerYield, completeBackerWithdrawal, isHome, matureBacking, requestBackerWithdrawal } from "../lib/cctp/act";
import type { Owner } from "../lib/cctp/owner";
import { useWalletPurse } from "../../../shell/quickstake/walletUsdc";
import { useTick } from "../../../shell/lib/useTick";
import { HeldHome } from "./HeldHome";
import { setting } from "../lib/pool";
import { fmtDuration, fmtUsdc, parseUsdc, readMyBacking, refreshSoon, settle } from "../lib/reads";
import type { MyBacking } from "../lib/reads";
import { usePool } from "../lib/usePool";
import { TxStatus } from "./TxStatus";
import { BackForm, BackingStatus, BackSide } from "../../../shell/components/BackParts";
import type { BackingRead } from "../../../shell/components/BackParts";
import { fill, T } from "../../../shell/quickstake/hq";

// Back the pool tab: like Stake, without covered wallets. Backing adds capacity for claims and shares
// in the yield, no coverage. Each new deposit waits on its own clock before it counts (up to
// MAX_PENDING_DEPOSITS at once); T.backing.count moves the matured ones in (`mature_backing`, anyone).
// Taking it out: a request is paid a little each day, over a few days on a quiet pool and longer on a
// busy one (`DRIP_MIN_SECS`..`DRIP_MAX_SECS`); "Collect" takes what the day allows.

function when(ts: bigint, now: bigint): string {
  return ts <= now ? "now" : `in ${fmtDuration(Number(ts - now))}`;
}

export function BackPanel() {
  const client = useClient();
  // B52 step 3: an Ethereum/Stellar wallet backs as its back identity, through the relayer.
  const owner = useOwner(client);
  const backer = owner?.backKey ?? null;
  const home = isHome(owner);
  const [step, setStep] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const { pool, now: chainTime, error: poolDown } = usePool(refreshKey);
  // Live settings.
  const DRIP_MIN = pool ? Number(setting(pool, "DRIP_MIN_SECS")) : 0;
  const DRIP_MAX = pool ? Number(setting(pool, "DRIP_MAX_SECS")) : 0;
  const [amount, setAmount] = useState("");
  const [backing, setBacking] = useState<MyBacking | null>(null);
  // failed = we don't know, which must never read as "no backing".
  const [read, setRead] = useState<BackingRead>("loading");

  const purse = useWalletPurse("solana", client.kind, client.address, `${refreshKey}:${useTick()}`);

  // Another wallet: forget the last one's backing.
  useEffect(() => {
    setBacking(null);
    setRead("loading");
  }, [backer]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pool || !backer) return;
      const b = await settle(readMyBacking(pool, backer));
      if (cancelled) return;
      if (!b.ok) return setRead((r) => (r === "ok" ? r : "failed")); // keep what is shown
      setBacking(b.value);
      setRead("ok");
    })();
    return () => {
      cancelled = true;
    };
  }, [pool, backer]);

  const bump = () => refreshSoon(() => setRefreshKey((k) => k + 1));
  const done = <T,>(p: Promise<T>) => p.finally(() => (setStep(""), bump()));
  const act = () => ({ client, owner: owner as Owner, pool, onStep: setStep });
  const units = parseUsdc(amount);
  const backAction = useAction(() => done(back(act(), units ?? 0n).then((r) => (setAmount(""), r))));
  // Counting matured deposits in is a Solana transaction anyone may send; for a home wallet the relayer pays it.
  const matureAction = useAction(() => done(matureBacking(act())));
  const requestAction = useAction(() => done(requestBackerWithdrawal(act(), backing?.amount ?? 0n)));
  const cancelAction = useAction(() => done(cancelBackerWithdrawal(act())));
  const completeAction = useAction(() => done(completeBackerWithdrawal(act())));
  const takeYieldAction = useAction(() => done(claimBackerYield(act())));
  const running = (label: string) => (home && step ? step : label);

  const now = BigInt(chainTime);
  const maturing = backing?.maturing ?? [];
  const maturingTotal = maturing.reduce((s, d) => s + d.amount, 0n);
  const nextCounts = maturing.reduce<bigint | null>((m, d) => (m === null || d.matures_at < m ? d.matures_at : m), null);
  const anyMatured = maturing.some((d) => d.matures_at <= now);
  const hasRequest = !!backing && backing.withdraw_amount > 0n;
  const canRequest = !!backing && backing.amount > 0n && !hasRequest;

  return (
    <div className="panel">
      <div>
        <BackForm connected={!!client.address} amount={amount} setAmount={setAmount} ready={!!backer && !!units} running={backAction.isRunning}
          busyLabel={running("Backing...")} onBack={() => backAction.dispatch()} status={<TxStatus action={backAction} />} bridged={home} has={purse && purse.usdc6} />

        <div className="field-group" style={{ marginTop: 20 }}>
          <div className="field-label">
            <span>Your backing</span>
            <span>&nbsp;</span>
          </div>
          {!backing ? <BackingStatus connected={!!client.address} read={poolDown && !pool ? "failed" : read} /> : (
            <>
              <div className="side-stat">
                <div className="k">{T.backing.counting}</div>
                <div className="v">{fmtUsdc(backing.amount)} USDC</div>
              </div>
              {maturingTotal > 0n && nextCounts !== null ? (
                <div className="side-stat">
                  <div className="k">{T.backing.waiting}</div>
                  <div className="v">
                    {fmtUsdc(maturingTotal)} USDC · {anyMatured ? "ready to count" : `next counts ${when(nextCounts, now)}`}
                  </div>
                </div>
              ) : null}
              {backing.yieldOwed > 0n ? (
                <div className="side-stat">
                  <div className="k">Yield earned</div>
                  <div className="v">{fmtUsdc(backing.yieldOwed, 6)} USDC</div>
                </div>
              ) : null}
              {hasRequest ? (
                <div className="side-stat">
                  <div className="k">{T.backing.requested}</div>
                  <div className="v">
                    {fmtUsdc(backing.withdraw_paid)} of {fmtUsdc(backing.withdraw_amount)} USDC paid ·{" "}
                    {backing.collectable > 0n ? `${fmtUsdc(backing.collectable)} USDC ready` : "next part tomorrow"}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        {anyMatured ? (
          <button className="secondary-action" style={{ width: "100%" }} disabled={matureAction.isRunning} onClick={() => matureAction.dispatch()}>
            {matureAction.isRunning ? "Updating..." : T.backing.count}
          </button>
        ) : null}
        {/* Results sit outside the conditional blocks: each step hides its own button once done. */}
        <TxStatus action={matureAction} />
        {canRequest ? (
          <button className="secondary-action" style={{ width: "100%" }} disabled={requestAction.isRunning} onClick={() => requestAction.dispatch()}>
            {requestAction.isRunning ? running("Requesting...") : T.backing.request}
          </button>
        ) : null}
        {canRequest ? <div className="step-hint">{fill(T.backing.daily, { min: fmtDuration(DRIP_MIN), max: fmtDuration(DRIP_MAX) })}</div> : null}
        <TxStatus action={requestAction} />
        {hasRequest ? (
          <>
            <button className="secondary-action" style={{ width: "100%" }} disabled={backing.collectable <= 0n || completeAction.isRunning} onClick={() => completeAction.dispatch()}>
              {completeAction.isRunning ? running("Collecting...") : T.backing.collect}
            </button>
            <button className="secondary-action" style={{ width: "100%", marginTop: 8 }} disabled={cancelAction.isRunning} onClick={() => cancelAction.dispatch()}>
              {cancelAction.isRunning ? running("Cancelling...") : T.backing.cancel}
            </button>
          </>
        ) : null}
        <TxStatus action={completeAction} />
        <TxStatus action={cancelAction} />
        {backing && backing.yieldOwed > 0n ? (
          <button className="secondary-action" style={{ width: "100%", marginTop: 8 }} disabled={takeYieldAction.isRunning} onClick={() => takeYieldAction.dispatch()}>
            {takeYieldAction.isRunning ? running("Sending...") : `Take ${fmtUsdc(backing.yieldOwed, 6)} USDC yield`}
          </button>
        ) : null}
        <TxStatus action={takeYieldAction} />
        <HeldHome client={client} owner={owner} pool={pool} mode="back" refreshKey={refreshKey} onDone={bump} />
      </div>

      <div>
        <div className="side-stat">
          <div className="k">Total backed</div>
          <div className="v">{pool ? fmtUsdc(pool.total_backed) : "--"} USDC</div>
        </div>
        <BackSide />
      </div>
    </div>
  );
}
