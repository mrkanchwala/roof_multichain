import { useEffect, useState } from "react";
import { useAction, useClient, useOwner } from "../lib/client";
import { claimYield, isHome, stake, withdraw } from "../lib/cctp/act";
import type { Owner } from "../lib/cctp/owner";
import { HeldHome } from "./HeldHome";
import { poolParam } from "../../../shell/proof/target";
import { PROOF_NET } from "../lib/proofNet";
import { coverAdapters, passFromStake } from "../lib/claimApi";
import { newStakeSecret } from "../lib/stakePass";
import { num, POOL, setting } from "../lib/pool";
import { fmtDuration, fmtUsdc, parseUsdc, readCoveredCount, readMyClaim, readMyStake, stakedHere, refreshSoon, settle, stakeBounds, tierRatios, timeGateSecs, withdrawCheck } from "../lib/reads";
import type { MyStake } from "../lib/reads";
import { usePool } from "../lib/usePool";
import { toFriendlyError } from "../lib/friendly-error";
import { makesNewWallet } from "../../../shell/quickstake/link";
import { useQuickStep } from "../../../shell/quickstake/open";
import { lowFee } from "../../../shell/quickstake/coin";
import { useWalletPurse } from "../../../shell/quickstake/walletUsdc";
import { isPhone } from "../../../shell/proof/phoneLinks";
import { LOCAL_NAME } from "../../shared/local-wallet";
import { useOpenTab } from "../../../shell/lib/poolTab";
import { useStakeElsewhere } from "../../../shell/components/StakeElsewhere";
import { useCoveredCount, useJustStaked } from "../../../shell/lib/stakeReads";
import { TxStatus } from "./TxStatus";
import { fill, stakeHint, T } from "../../../shell/quickstake/hq";
import { fromUnits, USDC_DECIMALS } from "../../../shell/quickstake/amounts";
import { CoverFlow } from "../../../shell/cover/CoverFlow";
import { ClaimWaiting, StakeDoneStep, StakeFailedStep, StakeManageStep, StakeOpenStep, StakeReadingStep, StepStats, withdrawBlock } from "../../../shell/components/StakeSteps";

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
  const { pool, now, error: poolDown } = usePool(refreshKey);
  const [myStake, setMyStake] = useState<MyStake | null>(null);
  const [stakeRead, setStakeRead] = useState(false);
  /** The first read failed: said, never shown as "no stake". */
  const [readFailed, setReadFailed] = useState(false);
  /** This wallet has staked here: it is a staking wallet, whatever it covers. Known once `stakeRead` is. */
  const [stakedBefore, setStakedBefore] = useState(false);
  const [claimWaits, setClaimWaits] = useState(false);
  const openTab = useOpenTab();
  // The program's own count (any browser); null = still checking or the read failed, which never shows green.
  /** Without the count, a returning staking wallet can't be told from a new one, so nothing may be staked. */
  const { count: coveredCount, failed: countFailed } = useCoveredCount(staker, refreshKey, readCoveredCount);
  const { settling, sent } = useJustStaked(staker, !!myStake);
  const [stakeAmount, setStakeAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [manageOpen, setManageOpen] = useState(false);
  /** What the last withdrawal paid out to this wallet, in USDC. */
  const [took, setTook] = useState<string | null>(null);

  // Another wallet: forget the last one's stake. A failed read below keeps what is shown.
  useEffect(() => {
    setMyStake(null);
    setStakeRead(false);
    setStakedBefore(false);
    setReadFailed(false);
    setClaimWaits(false);
    setManageOpen(false);
    setTook(null);
  }, [staker]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pool || !staker) return;
      const s = await settle(readMyStake(pool, staker));
      const past = s.ok && !s.value ? await settle(stakedHere(staker)) : { ok: s.ok, value: true };
      if (cancelled) return;
      setReadFailed(!s.ok || !past.ok);
      if (!s.ok || !past.ok) return;
      setStakedBefore(past.value);
      setMyStake(s.value);
      setStakeRead(true);
      const c = await settle(readMyClaim(s.value));
      if (!cancelled && c.ok) setClaimWaits(c.value?.data.status === "AwaitingApproval");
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
  // B66: a first stake goes through quick stake, which makes the staking wallet. Wait for the count: a returning
  // staking wallet must never be sent to make another one.
  const quickStep = useQuickStep();
  const quick = makesNewWallet(client.walletName, coveredCount, stakedBefore);
  const known = !client.address || (coveredCount !== null && stakeRead);
  const failed = !!staker && (stakeRead ? countFailed && !myStake : readFailed || (poolDown && !pool));
  const elsewhere = useStakeElsewhere("solana", POOL.apiBase,
    client.kind && client.address && client.walletName !== LOCAL_NAME && stakeRead && !myStake && coveredCount === 0 ? { kind: client.kind, address: client.address } : null);
  const purse = useWalletPurse("solana", client.kind, myStake ? null : client.address, refreshKey);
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
    setTook(null);
    if (home) {
      const tx = await quiet(stake(act(), units ?? 0n).finally(done));
      sent();
      setStakeAmount("");
      return tx;
    }
    const { secret, memo } = await newStakeSecret();
    const sig = await stake(act(), units ?? 0n, memo).finally(done);
    sent();
    setStakeAmount("");
    if (staker) await passFromStake(staker, sig, secret);
    return sig;
  });
  // A part must leave at least the min stake (checked here and on-chain).
  const withdrawUnits = parseUsdc(withdrawAmount);
  const withdrawProblem =
    live && pool ? (withdrawUnits === null ? "Enter an amount in USDC." : withdrawCheck(pool, myStake.amount, withdrawUnits)) : null;
  const withdrawAction = useAction(async () => {
    setTook(null);
    const pays = (withdrawUnits ?? 0n) + (myStake?.yieldOwed ?? 0n);
    const r = await quiet(withdraw(act(), withdrawUnits ?? 0n)).finally(done);
    setWithdrawAmount("");
    setTook(fmtUsdc(pays));
    return r;
  });
  const takeYieldAction = useAction(() => quiet(claimYield(act())).finally(done));

  const ratios = pool ? tierRatios(pool, myStake) : null;

  /** Next to the button while its box is open, above the steps once the box is gone with the stake: seen without scrolling. */
  const outcome = <><TxStatus action={takeYieldAction} /><TxStatus action={withdrawAction} /></>;
  return (
    <div className="panel">
      <div>
        {claimWaits ? <ClaimWaiting onOpen={() => openTab("collect")} /> : null}
        <div className="stake-outcome">
          {took ? <div className="stake-outcome-done" role="status">{fill(T.withdraw.done, { amount: took })}</div> : null}
          {live && manageOpen ? null : outcome}
        </div>
        <CoverFlow
          pool="solana" staker={staker} staked={live} stakeRead={stakeRead && !settling}
          stakingWallets={[...new Set([client.address, staker])]} evm="sepolia" max={MAX_COVERED_WALLETS} coveredCount={coveredCount}
          payer={quick && known ? client.address : null} net={PROOF_NET} poolParam={poolParam()}
          adapters={coverAdapters(client, staker)} onCovered={done} error={(e) => toFriendlyError(e).message}
          lockedHint={myStake?.forfeited ? T.claim.ended : undefined}
          stakeStep={quickStep.step(failed ? <StakeFailedStep onRetry={() => setRefreshKey((k) => k + 1)} /> : settling ? <StakeReadingStep /> : !myStake ? (
            <StakeOpenStep
              pool="solana" connected={!!client.address} reading={!!client.address && !(stakeRead && known)} silent={client.walletName === LOCAL_NAME} elsewhere={elsewhere} has={purse && purse.usdc6} low={quick && known ? lowFee(client.kind, purse) : null}
              range={bounds ? `${fromUnits(bounds.min, USDC_DECIMALS)}–${fromUnits(bounds.max, USDC_DECIMALS)} USDC` : " "}
              amount={stakeAmount} setAmount={setStakeAmount} unit="USDC"
              canStake={amountValid && known && (!!client.address || isPhone()) && !(quick && overflow > 0n)} running={stakeAction.isRunning}
              hint={stakeHint(quick && known, client.kind)} label={T.start.stake} onStake={() => (quick ? quickStep.open(stakeAmount) : stakeAction.dispatch())} status={<TxStatus action={stakeAction} />}
            >
              {stakeAction.isRunning && step ? <div className="step-hint">{step}</div> : null}
              {overflow > 0n && bounds && !quick ? <div className="step-hint">{fill(T.withdraw.over, { max: fromUnits(bounds.max, USDC_DECIMALS) })}</div> : null}
            </StakeOpenStep>
          ) : !live || !manageOpen ? (
            <StakeDoneStep
              title={myStake.forfeited ? T.claim.used : `Staked ${fmtUsdc(myStake.amount)} USDC${myStake.yieldOwed > 0n ? ` · ${fmtUsdc(myStake.yieldOwed, 6)} USDC yield` : ""}`}
              onWithdraw={live ? () => setManageOpen(true) : undefined}
            />
          ) : (
            <StakeManageStep
              onClose={() => setManageOpen(false)}
              rows={[
                { k: "Staked", v: `${fmtUsdc(myStake.amount)} USDC` },
                { k: "Yield earned", v: `${fmtUsdc(myStake.yieldOwed, 6)} USDC` },
              ]}
            >
              <div className="field-group">
                <div className="field-label">
                  <span>{T.withdraw.button}</span>
                </div>
                <div className="field-input">
                  <input placeholder={fmtUsdc(myStake.amount)} value={withdrawAmount} onChange={(e) => setWithdrawAmount(e.target.value)}
                    inputMode="decimal" aria-label="Amount to withdraw in USDC" />
                  <span className="unit">USDC</span>
                  <button type="button" className="max" onClick={() => setWithdrawAmount(fromUnits(myStake.amount, USDC_DECIMALS))}>{T.withdraw.max}</button>
                </div>
                {withdrawAmount.trim() !== "" && withdrawProblem ? <div className="ramp-disclosure">{withdrawProblem}</div> : null}
              </div>
              {myStake.yieldOwed > 0n ? (
                <button className="secondary-action cover-main" disabled={takeYieldAction.isRunning} onClick={() => takeYieldAction.dispatch()}>
                  {takeYieldAction.isRunning ? "Sending..." : T.withdraw.yield_only}
                </button>
              ) : null}
              <button className="secondary-action cover-main" disabled={!!blocked || !!withdrawProblem || withdrawAction.isRunning} onClick={() => withdrawAction.dispatch()}>
                {withdrawAction.isRunning ? "Withdrawing..." : T.withdraw.button}
              </button>
              {outcome}
              <div className="step-warn">
                {blocked ? `${blocked} ` : ""}{fill(T.withdraw.ends, { gate: pool ? fmtDuration(timeGateSecs(pool, null)) : "" })}
              </div>
            </StakeManageStep>
          ), failed ? "failed" : myStake ? "there" : settling || (client.address && !stakeRead) ? "reading" : "none", coveredCount, done)}
        />
        {/* Outside the stake's box: that closes as soon as the pool has paid out, and a signature may still be due. */}
        {home && step && (withdrawAction.isRunning || takeYieldAction.isRunning) ? <div className="step-warn-box" role="status">{step}</div> : null}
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
