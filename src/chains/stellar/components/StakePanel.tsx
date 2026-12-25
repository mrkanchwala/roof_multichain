import { useEffect, useState } from "react";
import { POOL } from "../lib/pool";
import { useAction, useClient } from "../lib/client";
import type { AppClient } from "../lib/client";
import { claimStakerYield, stake, withdrawStake } from "../lib/actions";
import { poolParam } from "../../../shell/proof/target";
import { PROOF_NET } from "../lib/proofNet";
import { countCoveredWallets, coverAdapters, coverPassUntil } from "../lib/claimApi";
import { CoverFlow } from "../../../shell/cover/CoverFlow";
import { CopyButton, StakeDoneStep, StakeManageStep, StakeOpenStep, StepStats, shortAddr, withdrawBlock } from "../../../shell/components/StakeSteps";
import {
  evmBurnToAdapter,
  evmUsdcBalance,
  finishOnStellar,
  relayHomeAction,
  burnForStake,
  solanaBurnToAdapter,
  solanaUsdcBalance,
} from "../lib/crosschain";
import {
  fmtExact, fmtUsdc, fmtYield, readMyBacking, readMyStake, readPoolStats, readStakeBounds, readStakeUsed, readYieldIndex,
} from "../lib/reads";
import type { MyStake } from "../lib/reads";
import { MIN_BRIDGEABLE_RAW, TIME_GATE_DAYS, YIELD_INDEX_PRECISION } from "../lib/network";
import { useStakeBounds } from "../lib/useStakeBounds";
import { SITE } from "../../../shell/lib/site";
import { useStaker } from "../lib/useStaker";
import { useTick } from "../../../shell/lib/useTick";
import { toFriendlyError } from "../lib/friendly-error";
import { TxStatus } from "./TxStatus";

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
  const { address: staker, crossChain } = useStaker(client, "stake");

  const [poolStats, setPoolStats] = useState({ totalStaked: 0n, totalStakers: 0 });
  const [myStake, setMyStake] = useState<MyStake | null>(null);
  // null = not read yet for this wallet. True: its stake went to a claim, and the pool never takes another.
  const [stakeUsed, setStakeUsed] = useState<boolean | null>(null);
  const [yieldIndex, setYieldIndex] = useState<bigint>(BigInt(YIELD_INDEX_PRECISION));
  const [homeUsdc, setHomeUsdc] = useState<bigint | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const tick = useTick();
  const bounds = useStakeBounds();

  const [stakeAmount, setStakeAmount] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  // B19: the count comes from the server (any browser); null = still checking or the read failed,
  // which never shows green.
  const [coveredCount, setCoveredCount] = useState<number | null>(null);
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCoveredCount(null);
    if (staker) {
      countCoveredWallets(staker)
        .then((count) => !cancelled && setCoveredCount(count))
        .catch(() => !cancelled && setCoveredCount(null));
    }
    return () => {
      cancelled = true;
    };
  }, [staker, refreshKey]);

  // Another wallet: forget the last one's stake.
  useEffect(() => {
    setMyStake(null);
    setStakeUsed(null);
  }, [staker]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [stats, idx] = await Promise.all([readPoolStats(client), readYieldIndex(client)]);
      if (!cancelled) {
        setPoolStats(stats);
        setYieldIndex(idx);
      }
      if (staker) {
        const [s, used] = await Promise.all([readMyStake(client, staker), readStakeUsed(staker)]);
        if (!cancelled) {
          setMyStake(s);
          setStakeUsed(used);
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
    if (!client.address) throw new Error("Connect a wallet first.");
    if (!staker) throw new Error("Still loading your account. Try again in a moment.");
    // Read the stake fresh before sending anything (2026-10-31: a Solana user staked 3 times; the
    // pool took one, the other two waited in the safu-account). A failed read stops here too:
    // never send money on a guess.
    const before = await depositSnapshot(client, staker).catch(() => null);
    if (!before) throw new Error("Couldn't check your stake right now. Try again in a moment.");
    if (await readStakeUsed(staker)) throw new Error("This wallet had a claim approved, so it can't stake again. Use a new wallet.");
    if (before.stake > 0n) {
      throw new Error("You already have a stake. A wallet holds one stake: withdraw it first to stake a new amount.");
    }
    try {
      if (client.kind === "stellar") {
        // Beneficiary == staker (stake.rs, 2026-09-19): payouts land back on the wallet that staked.
        return await stake(client, null, stakeAmount, client.address);
      }
      const kind = client.kind as "evm" | "solana";
      const usdc6 = BigInt(Math.round(Number(stakeAmount) * 1e6));
      // Circle's fee comes out of the burn, so it is sent on top: the typed amount is what gets staked.
      // Fresh limits for the send itself: never burn on a cached or guessed number.
      const live = await readStakeBounds();
      const burn6 = burnForStake(usdc6, BigInt(Math.round(live.min * 1e6)), BigInt(Math.round(live.max * 1e6)));
      const sending = String(Number(burn6) / 1e6);
      if (homeUsdc !== null && burn6 > homeUsdc) {
        throw new Error(`You don't have enough USDC in this wallet. Staking ${stakeAmount} USDC sends ${sending}, including Circle's fee.`);
      }
      setProgress(`Sending ${sending} USDC on ${kind === "evm" ? POOL.evm.label : POOL.solana.label} (${stakeAmount} to stake + Circle's fee)...`);
      const burn = kind === "evm"
        ? await evmBurnToAdapter(client, burn6, "stake", setProgress)
        : await solanaBurnToAdapter(client, burn6, "stake");
      const account = await finishOnStellar("stake", kind, burn, setProgress, signal);
      // A deposit the pool refuses (already staked, full, paused) waits in the safu-account
      // (cctp-adapter). Say where THIS deposit went by comparing before and after, never by
      // "a stake exists". New pool: above the max stake, the rest becomes backing (stake.rs A7).
      const out = await depositOutcome(client, account, before);
      if (out.staked <= 0n && out.backed <= 0n) {
        throw new Error("Your USDC reached your safu-account but wasn't staked. It's safe there. Message the SAFU team and we'll help you finish it.");
      }
      const parts = [
        out.staked > 0n ? `Staked ${fmtUsdc(out.staked)} USDC` : null,
        out.backed > 0n ? `${fmtUsdc(out.backed)} USDC went to backing` : null,
      ].filter(Boolean);
      return `${parts.join(", ")} from your safu-account ${account.slice(0, 6)}...`;
    } finally {
      setProgress(null);
      setStakeAmount("");
      setRefreshKey((k) => k + 1);
    }
  });

  const withdrawAction = useAction(async () => {
    if (!client.address || !staker) throw new Error("Connect a wallet first.");
    try {
      if (client.kind === "stellar") return await withdrawStake(client, null, client.address);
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
  const blocked = myStake ? withdrawBlock(myStake.claimOpen, myStake.lockedUntil) : null;
  const adapters = coverAdapters(client, staker,
    crossChain ? "Stake first: your safu-account covers the wallets." : "Connect a wallet first.");

  return (
    <div className="panel">
      <div>
        <CoverFlow
          pool="stellar" staker={staker} staked={staked} stakeRead={stakeUsed !== null} walletName={client.walletName ?? "your wallet"}
          stakingWallets={[staker, client.address]} evm={POOL.evm.chain_key} max={MAX_COVERED_WALLETS} coveredCount={coveredCount}
          passUntil={staker ? coverPassUntil(staker) : null} net={PROOF_NET} poolParam={poolParam()} adapters={adapters}
          onCovered={() => setRefreshKey((k) => k + 1)} error={(e) => toFriendlyError(e).message}
          lockedHint={stakeUsed ? "This stake went to a claim, so its cover has ended. A wallet with an approved claim can't stake again." : undefined}
          stakeStep={<>
          {!staked && stakeUsed ? (
            <StakeDoneStep title="Stake used for a claim" />
          ) : !staked ? (
            <StakeOpenStep
              range={bounds ? `$${bounds.min}–$${bounds.max.toLocaleString()}` : " "}
              amount={stakeAmount} setAmount={setStakeAmount} unit="USDC"
              canStake={!!client.address && amountValid} running={stakeAction.isRunning}
              gate={`${TIME_GATE_DAYS} days`} label="Stake" onStake={() => stakeAction.dispatch()}
              status={<>{progress ? <div className="ramp-disclosure" style={{ marginTop: 8 }}>{progress}</div> : null}<TxStatus action={stakeAction} /></>}
            >
              {crossChain ? (
                <div className="step-hint">
                  Your USDC crosses to Stellar on Circle's bridge and your own safu-account stakes it.
                  {homeUsdc !== null ? ` USDC in your wallet: ${(Number(homeUsdc) / 1e6).toFixed(2)}.` : ""}
                </div>
              ) : null}
            </StakeOpenStep>
          ) : !manageOpen ? (
            <StakeDoneStep title={`Staked ${fmtUsdc(myStake.amount)} USDC${myStake.yieldOwed > 0n ? ` · ${fmtYield(myStake.yieldOwed)} USDC yield` : ""}`} onManage={() => setManageOpen(true)} />
          ) : (
            <StakeManageStep
              onClose={() => setManageOpen(false)}
              rows={[
                { k: "Staked", v: `${fmtUsdc(myStake.amount)} USDC` },
                { k: "Withdrawable now", v: `${fmtExact(myStake.withdrawable)} USDC (+${yieldStripPct(myStake.withdrawable, myStake.amount)}%)` },
                ...(staker && crossChain
                  ? [{ k: "Your safu-account (Stellar)", v: <span className="addr-copy"><span title={staker}>{shortAddr(staker)}</span><CopyButton text={staker} /></span> }]
                  : []),
              ]}
            >
              {myStake.yieldOwed >= (crossChain ? MIN_BRIDGEABLE_RAW : 1n) ? (
                <button className="secondary-action" style={{ width: "100%", marginTop: 8 }} disabled={takeYieldAction.isRunning}
                  onClick={() => takeYieldAction.dispatch()}>
                  {takeYieldAction.isRunning ? "Sending..." : `Take ${fmtYield(myStake.yieldOwed)} USDC yield, keep my stake`}
                </button>
              ) : null}
              <TxStatus action={takeYieldAction} />
              <button className="secondary-action" style={{ width: "100%", marginTop: 8 }} disabled={!!blocked || withdrawAction.isRunning}
                onClick={() => withdrawAction.dispatch()}>
                {withdrawAction.isRunning ? "Withdrawing..." : crossChain ? "Withdraw to my wallet" : "Withdraw principal + yield"}
              </button>
              {progress ? <div className="ramp-disclosure" style={{ marginTop: 8 }}>{progress}</div> : null}
              <TxStatus action={withdrawAction} />
              <div className="step-warn">{blocked ?? "Withdrawing ends cover for all your wallets. To keep cover, take only the yield."}</div>
            </StakeManageStep>
          )}
          </>}
        />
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

type DepositSnapshot = { stake: bigint; backing: bigint | null };

/** Stake and backing for this account. The stake read must succeed (it throws otherwise); a failed
 *  backing read is null, so it never blocks a stake or fakes a backing result. */
async function depositSnapshot(client: AppClient, account: string): Promise<DepositSnapshot> {
  const [s, b] = await Promise.all([
    readMyStake(client, account),
    readMyBacking(account).catch(() => undefined),
  ]);
  return {
    stake: s?.amount ?? 0n,
    backing: b === undefined ? null : b ? b.amount + b.pendingAmount : 0n,
  };
}

/** How much of THIS deposit the pool took as stake and as backing. Re-read a few times: the RPC
 *  can lag the relay's tx. */
async function depositOutcome(
  client: AppClient, account: string, before: DepositSnapshot,
): Promise<{ staked: bigint; backed: bigint }> {
  let out = { staked: 0n, backed: 0n };
  for (let i = 0; i < 3; i++) {
    const now = await depositSnapshot(client, account).catch(() => null);
    if (now) {
      out = {
        staked: now.stake - before.stake,
        backed: now.backing !== null && before.backing !== null ? now.backing - before.backing : 0n,
      };
      if (out.staked > 0n || out.backed > 0n) return out;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return out;
}
