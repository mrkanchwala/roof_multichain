import { useEffect, useState } from "react";
import { useAction, useClient } from "../lib/client";
import { claimYield, stake, withdraw } from "../lib/actions";
import { poolParam } from "../../../shell/proof/target";
import { PROOF_NET } from "../lib/proofNet";
import { coverAdapters, coverPassUntil, passFromStake } from "../lib/claimApi";
import { newStakeSecret } from "../lib/stakePass";
import { num, setting } from "../lib/pool";
import { fmtUsdc, parseUsdc, readCoveredCount, readMyStake, refreshSoon, stakeBounds, tierRatios, withdrawCheck } from "../lib/reads";
import type { MyStake } from "../lib/reads";
import { usePool } from "../lib/usePool";
import { toFriendlyError } from "../lib/friendly-error";
import { TxStatus } from "./TxStatus";
import { CoverFlow } from "../../../shell/cover/CoverFlow";
import { StakeDoneStep, StakeManageStep, StakeOpenStep, StepStats } from "../../../shell/components/StakeSteps";

// Stake tab of the Solana USDC pool (safu_solana tag audit-freeze-2026-11-18, B10 + B54 live values).
// USDC goes into the pool, which lends most of it on Kamino for yield. Above the max stake, the rest of a
// deposit goes in as backing (the program splits it). Payouts (withdrawal, yield, claim payouts) go back to
// the staking wallet. Covered wallets: the shared B52 flow (shell/cover/CoverFlow.tsx), the same one the
// Stellar pool uses: 1 Stake -> 2 Add covered wallets (one approval for up to 3) -> 3 Prove it's yours.
// The cap comes from the program's IDL; the claim API enforces the same number.
const MAX_COVERED_WALLETS = Number(num("MAX_COVERED_WALLETS"));

export function StakePanel() {
  const client = useClient();
  const staker = client.address;
  const [refreshKey, setRefreshKey] = useState(0);
  const { pool } = usePool(refreshKey);
  const [myStake, setMyStake] = useState<MyStake | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pool || !staker) return setMyStake(null);
      const s = await readMyStake(pool, staker).catch(() => null);
      if (!cancelled) setMyStake(s);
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
  const done = () => refreshSoon(() => setRefreshKey((k) => k + 1));

  // B52: the stake carries a memo, so the stake itself unlocks adding (no prompt). If that pass can't be
  // had, step 2's one approval asks for it (spec §1: no unasked sign-in after staking).
  // Clear the amount only once it went through: a declined or failed send keeps it for a retry.
  const stakeAction = useAction(async () => {
    const { secret, memo } = await newStakeSecret();
    const sig = await stake(client, pool, units ?? 0n, memo).finally(done);
    setStakeAmount("");
    if (staker) await passFromStake(staker, sig, secret);
    return sig;
  });
  // Blank = the whole stake. A part must leave at least the min stake (checked here and on-chain).
  const withdrawUnits = withdrawAmount.trim() === "" ? (myStake?.amount ?? 0n) : parseUsdc(withdrawAmount);
  const withdrawProblem =
    live && pool ? (withdrawUnits === null ? "Enter an amount in USDC." : withdrawCheck(pool, myStake.amount, withdrawUnits)) : null;
  const withdrawAction = useAction(() => withdraw(client, pool, withdrawUnits ?? 0n).then((r) => (setWithdrawAmount(""), r)).finally(done));
  const takeYieldAction = useAction(() => claimYield(client, pool).finally(done));

  const ratios = pool ? tierRatios(pool, myStake) : null;

  return (
    <div className="panel">
      <div>
        <CoverFlow
          pool="solana" staker={staker} staked={live} walletName={client.walletName ?? "your wallet"}
          stakingWallets={[staker]} evm="sepolia" max={MAX_COVERED_WALLETS} coveredCount={coveredCount}
          passUntil={staker ? coverPassUntil(staker) : null} net={PROOF_NET} poolParam={poolParam()}
          adapters={coverAdapters(client, staker)} onCovered={done} error={(e) => toFriendlyError(e).message}
          lockedHint={myStake?.forfeited ? "This stake paid a claim, so its cover has ended. A wallet that had a claim paid can't stake again." : undefined}
          stakeStep={!myStake ? (
            <StakeOpenStep
              range={bounds ? `${fmtUsdc(bounds.min)}–${fmtUsdc(bounds.max)} USDC` : " "}
              amount={stakeAmount} setAmount={setStakeAmount} unit="USDC"
              canStake={!!staker && amountValid} running={stakeAction.isRunning}
              label="Stake" onStake={() => stakeAction.dispatch()} status={<TxStatus action={stakeAction} />}
            >
              {overflow > 0n && bounds ? (
                <div className="step-hint">
                  {fmtUsdc(bounds.max)} USDC becomes your stake (the max) and the other {fmtUsdc(overflow)} USDC backs the
                  pool: it shares in the yield but gives no coverage, and taking it out works like any backing.
                </div>
              ) : null}
            </StakeOpenStep>
          ) : !manageOpen ? (
            <StakeDoneStep
              title={myStake.forfeited ? "Stake used to pay a claim" : `Staked ${fmtUsdc(myStake.amount)} USDC`}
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
                      {takeYieldAction.isRunning ? "Sending..." : `Take ${fmtUsdc(myStake.yieldOwed, 6)} USDC yield, keep my stake`}
                    </button>
                  ) : null}
                  <TxStatus action={takeYieldAction} />
                  <button className="secondary-action cover-main" disabled={!!withdrawProblem || withdrawAction.isRunning} onClick={() => withdrawAction.dispatch()}>
                    {withdrawAction.isRunning ? "Withdrawing..." : withdrawAmount.trim() === "" ? "Withdraw all + yield" : "Withdraw this + all yield"}
                  </button>
                  <TxStatus action={withdrawAction} />
                  <div className="step-warn">
                    Withdrawing all of it ends cover for your wallets; a part shrinks your cover with it. Money open claims still
                    need stays in the pool until they're paid, so a withdrawal can wait. It's never lost.
                  </div>
                </>
              ) : null}
            </StakeManageStep>
          )}
        />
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
