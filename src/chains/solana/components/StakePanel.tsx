import { useEffect, useState } from "react";
import { useAction, useClient, useOwner } from "../lib/client";
import { claimYield, isHome, stake, withdraw } from "../lib/cctp/act";
import type { Owner } from "../lib/cctp/owner";
import { HeldHome } from "./HeldHome";
import { poolParam } from "../../../shell/proof/target";
import { PROOF_NET } from "../lib/proofNet";
import { coverAdapters, coverPassUntil, passFromStake } from "../lib/claimApi";
import { newStakeSecret } from "../lib/stakePass";
import { POOL, num, setting } from "../lib/pool";
import { fmtDuration, fmtUsdc, parseUsdc, readCoveredCount, readMyStake, refreshSoon, settle, stakeBounds, tierRatios, timeGateSecs, withdrawCheck } from "../lib/reads";
import type { MyStake } from "../lib/reads";
import { usePool } from "../lib/usePool";
import { toFriendlyError } from "../lib/friendly-error";
import { makesNewWallet, quickHref } from "../../../shell/quickstake/link";
import { TxStatus } from "./TxStatus";
import { fill, T } from "../../../shell/quickstake/hq";
import { CoverFlow } from "../../../shell/cover/CoverFlow";
import { StakeDoneStep, StakeManageStep, StakeOpenStep, StepStats, withdrawBlock } from "../../../shell/components/StakeSteps";

// Stake tab of the Solana USDC pool (roof_solana tag audit-freeze-2026-11-18, B10 + B54 live values).
// USDC goes into the pool, which lends most of it on Kamino for yield. Above the max stake, the rest of a
// deposit goes in as backing (the program splits it). Payouts (withdrawal, yield, claim payouts) go back to
// the staking wallet. Covered wallets: the shared B52 flow (shell/cover/CoverFlow.tsx), the same one the
// Stellar pool uses: 1 Stake -> 2 Add covered wallets (one approval for up to 3) -> 3 Prove it's yours.
// The cap comes from the program's IDL; the claim API enforces the same number.
const MAX_COVERED_WALLETS = Number(num("MAX_COVERED_WALLETS"));

export function StakePanel() {
  const client = useClient();
  // B52 step 3: an Ethereum/Stellar wallet stakes as its stake identity (lib/cctp/owner.ts), through the relayer.
  const owner = useOwner(client);
  const staker = owner?.stakeKey ?? null;
  const home = isHome(owner);
  const [step, setStep] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const { pool, now } = usePool(refreshKey);
  const [myStake, setMyStake] = useState<MyStake | null>(null);
  const [stakeRead, setStakeRead] = useState(false);
  // The program's own count (any browser); null = still checking or the read failed, which never shows green.
  const [coveredCount, setCoveredCount] = useState<number | null>(null);
  const [stakeAmount, setStakeAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCoveredCount(null);
    if (staker) {
      readCoveredCount(staker)
        .then((c) => !cancelled && setCoveredCount(c))
        .catch(() => !cancelled && setCoveredCount(null));
    }
    return () => {
      cancelled = true;
    };
  }, [staker, refreshKey]);

  // Another wallet: forget the last one's stake. A failed read below keeps what is shown.
  useEffect(() => {
    setMyStake(null);
    setStakeRead(false);
  }, [staker]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pool || !staker) return;
      const s = await settle(readMyStake(pool, staker));
      if (cancelled || !s.ok) return;
      setMyStake(s.value);
      setStakeRead(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [pool, staker]);

  const bounds = pool ? stakeBounds(pool) : null;
  const units = parseUsdc(stakeAmount);
  const amountValid = !!bounds && units !== null && units >= bounds.min;
  const overflow = bounds && units !== null && units > bounds.max ? units - bounds.max : 0n;
  const live = !!myStake && !myStake.forfeited;
  // B66: a first stake goes through /stake, which makes the staking wallet. Wait for the count: a returning
  // staking wallet must never be sent to make another one.
  const quick = makesNewWallet(client.walletName, coveredCount);
  const known = !client.address || coveredCount !== null;
  const lockedTo = Number(myStake?.penalty_locked_until ?? 0n);
  const blocked = myStake
    ? withdrawBlock(!!(myStake.active_claim ?? myStake.reserved_claim), lockedTo > now ? new Date(lockedTo * 1000) : null) : null;
  const done = () => refreshSoon(() => setRefreshKey((k) => k + 1));
  const act = () => ({ client, owner: owner as Owner, pool, onStep: setStep });
  const quiet = <T,>(p: Promise<T>) => p.finally(() => setStep(""));

  // B52: the stake carries a memo, so the stake itself unlocks adding (no prompt). If that pass can't be
  // had, step 2's one approval asks for it (spec §1: no unasked sign-in after staking).
  // Clear the amount only once it went through: a declined or failed send keeps it for a retry.
  // An Ethereum/Stellar stake can't carry the memo: step 2 asks for the sign-in instead (A4).
  const stakeAction = useAction(async () => {
    if (home) {
      const tx = await quiet(stake(act(), units ?? 0n).finally(done));
      setStakeAmount("");
      return tx;
    }
    const { secret, memo } = await newStakeSecret();
    const sig = await stake(act(), units ?? 0n, memo).finally(done);
    setStakeAmount("");
    if (staker) await passFromStake(staker, sig, secret);
    return sig;
  });
  // Blank = the whole stake. A part must leave at least the min stake (checked here and on-chain).
  const withdrawUnits = withdrawAmount.trim() === "" ? (myStake?.amount ?? 0n) : parseUsdc(withdrawAmount);
  const withdrawProblem =
    live && pool ? (withdrawUnits === null ? "Enter an amount in USDC." : withdrawCheck(pool, myStake.amount, withdrawUnits)) : null;
  const withdrawAction = useAction(() => quiet(withdraw(act(), withdrawUnits ?? 0n)).then((r) => (setWithdrawAmount(""), r)).finally(done));
  const takeYieldAction = useAction(() => quiet(claimYield(act())).finally(done));
  const running = (label: string) => (home && step ? step : label);

  const ratios = pool ? tierRatios(pool, myStake) : null;

  return (
    <div className="panel">
      <div>
        <CoverFlow
          pool="solana" staker={staker} staked={live} stakeRead={stakeRead} walletName={client.walletName ?? "your wallet"}
          stakingWallets={[...new Set([client.address, staker])]} evm="sepolia" max={MAX_COVERED_WALLETS} coveredCount={coveredCount}
          passUntil={staker ? coverPassUntil(staker) : null} net={PROOF_NET} poolParam={poolParam()}
          adapters={coverAdapters(client, staker)} onCovered={done} error={(e) => toFriendlyError(e).message}
          lockedHint={myStake?.forfeited ? "This stake paid a claim, so its cover has ended. A wallet that had a claim paid can't stake again." : undefined}
          stakeStep={!myStake ? (
            <StakeOpenStep
              range={bounds ? `${fmtUsdc(bounds.min)}–${fmtUsdc(bounds.max)} USDC` : " "}
              amount={stakeAmount} setAmount={setStakeAmount} unit="USDC"
              canStake={amountValid && known} running={stakeAction.isRunning}
              gate={pool ? fmtDuration(timeGateSecs(pool, null)) : undefined} label="Stake" onStake={() => (quick ? window.location.assign(quickHref("solana", stakeAmount)) : stakeAction.dispatch())} status={<TxStatus action={stakeAction} />}
            >
              {stakeAction.isRunning && step ? <div className="step-hint">{step}</div> : null}
              {home ? (
                <div className="step-hint">
                  Your {owner?.kind === "evm" ? POOL.evm.short : POOL.stellar.short} wallet sends this plus Circle's small
                  bridge fee. It lands in the pool on Solana in about a minute. You only sign in your {owner?.kind === "evm" ? POOL.evm.short : POOL.stellar.short} wallet.
                </div>
              ) : null}
              {overflow > 0n && bounds ? (
                <div className="step-hint">
                  {fmtUsdc(bounds.max)} USDC becomes your stake (the max) and the other {fmtUsdc(overflow)} USDC backs the
                  pool: it shares in the yield but gives no coverage, and taking it out works like any backing.
                </div>
              ) : null}
            </StakeOpenStep>
          ) : !manageOpen ? (
            <StakeDoneStep
              title={myStake.forfeited ? "Stake used to pay a claim" : `Staked ${fmtUsdc(myStake.amount)} USDC${myStake.yieldOwed > 0n ? ` · ${fmtUsdc(myStake.yieldOwed, 6)} USDC yield` : ""}`}
              onManage={() => setManageOpen(true)}
            />
          ) : (
            <StakeManageStep
              onClose={() => setManageOpen(false)}
              rows={[
                { k: "Staked", v: `${fmtUsdc(myStake.amount)} USDC` },
                { k: "Yield earned", v: `${fmtUsdc(myStake.yieldOwed, 6)} USDC` },
                ...(myStake.forfeited ? [{ k: "Status", v: "Used to pay a claim" }] : []),
              ]}
            >
              {live ? (
                <>
                  <div className="field-group">
                    <div className="field-label">
                      <span>Withdraw</span>
                      <span>blank = all of it</span>
                    </div>
                    <div className="field-input">
                      <input placeholder={fmtUsdc(myStake.amount)} value={withdrawAmount} onChange={(e) => setWithdrawAmount(e.target.value)}
                        inputMode="decimal" aria-label="Amount to withdraw in USDC" />
                      <span className="unit">USDC</span>
                    </div>
                    {withdrawAmount.trim() !== "" && withdrawProblem ? <div className="ramp-disclosure">{withdrawProblem}</div> : null}
                  </div>
                  {myStake.yieldOwed > 0n ? (
                    <button className="secondary-action cover-main" disabled={takeYieldAction.isRunning} onClick={() => takeYieldAction.dispatch()}>
                      {takeYieldAction.isRunning ? running("Sending...") : `Take ${fmtUsdc(myStake.yieldOwed, 6)} USDC yield, keep my stake`}
                    </button>
                  ) : null}
                  <TxStatus action={takeYieldAction} />
                  <button className="secondary-action cover-main" disabled={!!blocked || !!withdrawProblem || withdrawAction.isRunning} onClick={() => withdrawAction.dispatch()}>
                    {withdrawAction.isRunning ? running("Withdrawing...") : withdrawAmount.trim() === "" ? "Withdraw all + yield" : "Withdraw this + all yield"}
                  </button>
                  <TxStatus action={withdrawAction} />
                  <div className="step-warn">
                    {blocked ? `${blocked} ` : ""}{fill(T.withdraw.ends, { gate: pool ? fmtDuration(timeGateSecs(pool, null)) : "" })} A part shrinks your cover with it. Money open claims still
                    need stays in the pool until they're paid, so a withdrawal can wait. It's never lost.
                  </div>
                </>
              ) : null}
            </StakeManageStep>
          )}
        />
        <HeldHome client={client} owner={owner} pool={pool} mode="stake" refreshKey={refreshKey} onDone={done} />
      </div>

      <div className="panel-side">
        <StepStats items={[
          { k: "Pool cap", v: `${pool ? fmtUsdc(setting(pool, "POOL_CAP"), 0) : "--"} USDC` },
          { k: "Total staked", v: `${pool ? fmtUsdc(pool.total_staked) : "--"} USDC` },
          { k: "Stakers", v: pool ? pool.total_stakers.toString() : "--" },
          { k: "Cover", v: ratios ? `Up to ${ratios[0].toString()}x` : "--" },
        ]} />
      </div>
    </div>
  );
}
