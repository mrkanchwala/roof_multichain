import { useEffect, useState } from "react";
import { POOL } from "../lib/pool";
import { useAction, useClient } from "../lib/client";
import type { AppClient } from "../lib/client";
import { claimStakerYield, withdrawStake } from "../lib/actions";
import { stakeFrom } from "../lib/stakeFlow";
import { poolParam } from "../../../shell/proof/target";
import { PROOF_API_BASE, PROOF_NET } from "../lib/proofNet";
import { countCoveredWallets, coverAdapters } from "../lib/claimApi";
import { CoverFlow } from "../../../shell/cover/CoverFlow";
import { ClaimWaiting, CopyButton, StakeDoneStep, StakeFailedStep, StakeManageStep, StakeOpenStep, StepStats, shortAddr, withdrawBlock } from "../../../shell/components/StakeSteps";
import { evmUsdcBalance, relayHomeAction, solanaUsdcBalance } from "../lib/crosschain";
import {
  ClaimStatus, fmtExact, fmtUsdc, fmtYield, readActiveClaim, readMyStake, readPoolStats, readStakeUsed, readYieldIndex,
} from "../lib/reads";
import type { MyStake } from "../lib/reads";
import { MIN_BRIDGEABLE_RAW, TIME_GATE_DAYS, YIELD_INDEX_PRECISION } from "../lib/network";
import { useStakeBounds } from "../lib/useStakeBounds";
import { SITE } from "../../../shell/lib/site";
import { useStaker } from "../lib/useStaker";
import { useTick } from "../../../shell/lib/useTick";
import { toFriendlyError } from "../lib/friendly-error";
import { makesNewWallet } from "../../../shell/quickstake/link";
import { useQuickStep } from "../../../shell/quickstake/open";
import { isPhone } from "../../../shell/proof/phoneLinks";
import { LOCAL_NAME } from "../../shared/local-wallet";
import { useOpenTab } from "../../../shell/lib/poolTab";
import { useStakeElsewhere } from "../../../shell/components/StakeElsewhere";
import { TxStatus } from "./TxStatus";
import { fill, stakeHint, T } from "../../../shell/quickstake/hq";

// Stake tab. Rebuilt 2026-09-24 (multichain build) for all three wallet families:
//   Stellar wallet  -> `stake` directly, signed by the wallet kit (unchanged).
//   EVM / Solana    -> USDC burned on the home chain to the stake adapter over Circle's CCTP; the
//                      relayer finishes it on Stellar, where the wallet's own safu-account stakes.
// Covered wallets: the shared B52 flow (shell/cover/CoverFlow.tsx): 1 Stake -> 2 Add covered wallets (one
// approval for up to 3) -> 3 Prove it's yours. The covered-wallet cap (3) matches registry.py.
const MAX_COVERED_WALLETS = Number(SITE.integrate.max_covered);

function yieldStripPct(withdrawable: bigint, principal: bigint): string {
  if (principal <= 0n) return "0.0000";
  // Four decimals: on a small stake a few days of yield is well under 0.01%.
  const ppm = ((withdrawable - principal) * 1_000_000n) / principal;
  return (Number(ppm) / 10_000).toFixed(4);
}

export function StakePanel() {
  const client = useClient<AppClient>();
  const [refreshKey, setRefreshKey] = useState(0);
  const { address: staker, crossChain, failed: noAccount } = useStaker(client, "stake", refreshKey);

  const [poolStats, setPoolStats] = useState({ totalStaked: 0n, totalStakers: 0 });
  const [myStake, setMyStake] = useState<MyStake | null>(null);
  // null = not read yet for this wallet. True: its stake went to a claim, and the pool never takes another.
  const [stakeUsed, setStakeUsed] = useState<boolean | null>(null);
  /** The first read failed: said, never shown as "no stake". */
  const [readFailed, setReadFailed] = useState(false);
  /** Without the count, a returning staking wallet can't be told from a new one, so nothing may be staked. */
  const [countFailed, setCountFailed] = useState(false);
  const [claimWaits, setClaimWaits] = useState(false);
  const openTab = useOpenTab();
  const [yieldIndex, setYieldIndex] = useState<bigint>(BigInt(YIELD_INDEX_PRECISION));
  const [homeUsdc, setHomeUsdc] = useState<bigint | null>(null);
  const tick = useTick();
  const bounds = useStakeBounds();

  const [stakeAmount, setStakeAmount] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  // B19: the count comes from the server (any browser); null = still checking or the read failed,
  // which never shows green.
  const [coveredCount, setCoveredCount] = useState<number | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  /** What the last withdrawal paid out to this wallet, in USDC. */
  const [took, setTook] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCoveredCount(null);
    setCountFailed(false);
    if (staker) {
      countCoveredWallets(staker)
        .then((count) => !cancelled && setCoveredCount(count))
        .catch(() => !cancelled && setCountFailed(true));
    }
    return () => {
      cancelled = true;
    };
  }, [staker, refreshKey]);

  // Another wallet: forget the last one's stake.
  useEffect(() => {
    setMyStake(null);
    setStakeUsed(null);
    setReadFailed(false);
    setClaimWaits(false);
    setManageOpen(false);
    setTook(null);
  }, [staker]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // The pool's numbers and this wallet's stake are read apart: one that fails never hides the other.
      void Promise.all([readPoolStats(client), readYieldIndex(client)]).then(([stats, idx]) => {
        if (cancelled) return;
        setPoolStats(stats);
        setYieldIndex(idx);
      }).catch(() => undefined);
      if (staker) {
        try {
          const [s, used] = await Promise.all([readMyStake(client, staker), readStakeUsed(staker)]);
          if (cancelled) return;
          setMyStake(s);
          setStakeUsed(used);
          setReadFailed(false);
          const claim = s?.claimOpen ? await readActiveClaim(client, staker).catch(() => undefined) : null;
          if (!cancelled && claim !== undefined) setClaimWaits(claim?.data.status === ClaimStatus.AwaitingApproval);
        } catch {
          if (!cancelled) setReadFailed(true);
        }
      } else if (!cancelled) {
        setMyStake(null);
      }
      if (client.address && client.kind === "evm") {
        const b = await evmUsdcBalance(client.address).catch(() => null);
        if (!cancelled) setHomeUsdc(b);
      } else if (client.address && client.kind === "solana") {
        const b = await solanaUsdcBalance(client.address).catch(() => null);
        if (!cancelled) setHomeUsdc(b);
      } else if (!cancelled) setHomeUsdc(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [client, staker, refreshKey, tick]);

  const amountValid = !!bounds && Number(stakeAmount) >= bounds.min && Number(stakeAmount) <= bounds.max;
  // B52 (spec §1): no unasked sign-in after staking. Step 2's one approval gets the pass when it's needed.

  const stakeAction = useAction(async (signal) => {
    setTook(null);
    if (!client.address) throw new Error("Connect a wallet first.");
    if (!staker) throw new Error("Still loading your account. Try again in a moment.");
    try {
      return await stakeFrom(client, staker, stakeAmount, { onStep: setProgress, signal });
    } finally {
      setProgress(null);
      setStakeAmount("");
      setRefreshKey((k) => k + 1);
    }
  });

  const withdrawAction = useAction(async () => {
    setTook(null);
    if (!client.address || !staker) throw new Error("Connect a wallet first.");
    try {
      if (client.kind === "stellar") {
        const pays = myStake?.withdrawable;
        const tx = await withdrawStake(client, null, client.address);
        if (pays) setTook(fmtUsdc(pays));
        return tx;
      }
      // withdraw_home: unstake and send the USDC back over CCTP to the wallet's own chain.
      return await relayHomeAction(client, staker, "withdraw_home", {}, setProgress);
    } finally {
      setProgress(null);
      setRefreshKey((k) => k + 1);
    }
  });

  // r3: take the yield, keep the stake. Stellar: paid to the staking wallet itself (the
  // beneficiary, stake.rs 2026-09-19). EVM / Solana: claim_yield_home sends it over CCTP.
  const takeYieldAction = useAction(async () => {
    if (!client.address || !staker) throw new Error("Connect a wallet first.");
    try {
      if (client.kind === "stellar") return await claimStakerYield(client, client.address);
      return await relayHomeAction(client, staker, "claim_yield_home", {}, setProgress);
    } finally {
      setProgress(null);
      setRefreshKey((k) => k + 1);
    }
  });

  const staked = myStake !== null;
  // B66: a first stake goes through quick stake, which makes the staking wallet. Wait for the count: a returning
  // staking wallet must never be sent to make another one.
  const quickStep = useQuickStep();
  const quick = makesNewWallet(client.walletName, coveredCount);
  const known = !client.address || coveredCount !== null;
  const failed = noAccount || (stakeUsed === null ? readFailed : countFailed && !staked && !stakeUsed);
  const elsewhere = useStakeElsewhere("stellar", PROOF_API_BASE,
    client.kind && client.address && client.walletName !== LOCAL_NAME && stakeUsed === false && !staked && coveredCount === 0 ? { kind: client.kind, address: client.address } : null);
  const blocked = myStake ? withdrawBlock(myStake.claimOpen, myStake.lockedUntil) : null;
  const adapters = coverAdapters(client, staker,
    crossChain ? "Stake first: your ROOF account covers the wallets." : "Connect a wallet first.");

  return (
    <div className="panel">
      <div>
        {claimWaits ? <ClaimWaiting onOpen={() => openTab("collect")} /> : null}
        <CoverFlow
          pool="stellar" staker={staker} staked={staked} stakeRead={stakeUsed !== null} walletName={client.walletName ?? "your wallet"}
          stakingWallets={[staker, client.address]} evm={POOL.evm.chain_key} max={MAX_COVERED_WALLETS} coveredCount={coveredCount}
          payer={quick ? client.address : null} net={PROOF_NET} poolParam={poolParam()} adapters={adapters}
          onCovered={() => setRefreshKey((k) => k + 1)} error={(e) => toFriendlyError(e).message}
          lockedHint={stakeUsed ? T.claim.ended : undefined}
          stakeStep={quickStep.step(failed ? <StakeFailedStep onRetry={() => setRefreshKey((k) => k + 1)} /> : !staked && stakeUsed ? (
            <StakeDoneStep title={T.claim.used} />
          ) : !staked ? (
            <StakeOpenStep
              pool="stellar" connected={!!client.address} reading={!!client.address && !(stakeUsed !== null && known)} silent={client.walletName === LOCAL_NAME} elsewhere={elsewhere}
              range={bounds ? `${bounds.min}–${bounds.max.toLocaleString()} USDC` : " "}
              amount={stakeAmount} setAmount={setStakeAmount} unit="USDC"
              canStake={amountValid && known && (!!client.address || isPhone())} running={stakeAction.isRunning}
              hint={stakeHint(quick, client.kind)} label={T.start.stake} onStake={() => (quick ? quickStep.open(stakeAmount) : stakeAction.dispatch())}
              status={<>{progress ? <div className="ramp-disclosure" style={{ marginTop: 8 }}>{progress}</div> : null}<TxStatus action={stakeAction} /></>}
            >
              {homeUsdc !== null ? <div className="step-hint">{fill(T.start.of, { balance: (Number(homeUsdc) / 1e6).toFixed(2) })}</div> : null}
            </StakeOpenStep>
          ) : !manageOpen ? (
            <StakeDoneStep title={`Staked ${fmtUsdc(myStake.amount)} USDC${myStake.yieldOwed > 0n ? ` · ${fmtYield(myStake.yieldOwed)} USDC yield` : ""}`} onWithdraw={() => setManageOpen(true)} />
          ) : (
            <StakeManageStep
              onClose={() => setManageOpen(false)}
              rows={[
                { k: "Staked", v: `${fmtUsdc(myStake.amount)} USDC` },
                { k: "Withdrawable now", v: `${fmtExact(myStake.withdrawable)} USDC (+${yieldStripPct(myStake.withdrawable, myStake.amount)}%)` },
                ...(staker && crossChain
                  ? [{ k: "Your ROOF account (Stellar)", v: <span className="addr-copy"><span title={staker}>{shortAddr(staker)}</span><CopyButton text={staker} /></span> }]
                  : []),
              ]}
            >
              {myStake.yieldOwed >= (crossChain ? MIN_BRIDGEABLE_RAW : 1n) ? (
                <button className="secondary-action" style={{ width: "100%", marginTop: 8 }} disabled={takeYieldAction.isRunning}
                  onClick={() => takeYieldAction.dispatch()}>
                  {takeYieldAction.isRunning ? "Sending..." : T.withdraw.yield_only}
                </button>
              ) : null}
              <TxStatus action={takeYieldAction} />
              <button className="secondary-action" style={{ width: "100%", marginTop: 8 }} disabled={!!blocked || withdrawAction.isRunning}
                onClick={() => withdrawAction.dispatch()}>
                {withdrawAction.isRunning ? "Withdrawing..." : T.withdraw.all}
              </button>
              {progress ? <div className="ramp-disclosure" style={{ marginTop: 8 }}>{progress}</div> : null}
              <TxStatus action={withdrawAction} />
              <div className="step-warn">{blocked ?? fill(T.withdraw.ends, { gate: `${TIME_GATE_DAYS} days` })}</div>
            </StakeManageStep>
          ), failed ? "failed" : staked || stakeUsed ? "there" : client.address && stakeUsed === null ? "reading" : "none")}
        />
        {took ? <div className="step-hint" role="status">{fill(T.withdraw.done, { amount: took })}</div> : null}
      </div>

      <div className="panel-side">
        <StepStats items={[
          { k: "Pool cap", v: bounds ? `$${bounds.cap.toLocaleString()}` : "--" },
          { k: "Total staked", v: `${fmtUsdc(poolStats.totalStaked)} USDC` },
          { k: "Stakers", v: poolStats.totalStakers },
          { k: "Yield so far", v: `+${((Number(yieldIndex) / Number(YIELD_INDEX_PRECISION) - 1) * 100).toFixed(2)}%` },
        ]} />
      </div>
    </div>
  );
}
