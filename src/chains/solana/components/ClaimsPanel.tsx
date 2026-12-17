import { useEffect, useState } from "react";
import { useAction, useClient, useOwner } from "../lib/client";
import { releaseQueuedClaim, unlockPendingClaim } from "../lib/actions";
import { approveClaim, collectClaim, isHome } from "../lib/cctp/act";
import type { Owner } from "../lib/cctp/owner";
import { num, setting } from "../lib/pool";
import { fmtDuration, fmtUsdc, readMyClaim, readMyStake, refreshSoon, timeGateSecs, vested } from "../lib/reads";
import type { ClaimStatus, MyClaim, MyStake } from "../lib/reads";
import { usePool } from "../lib/usePool";
import { TxStatus } from "./TxStatus";

// Collect payout tab. The claim's steps, each a button when it's the next one:
//   Reserved (waiting on the pool's daily room) -> "Try to move it forward" (anyone can)
//   PendingTime (stake younger than the time gate) -> "Start the claim" once the gate passes (anyone can)
//   AwaitingApproval -> "Approve claim" (the staker only; gives up the stake, starts the payout)
//   Active -> "Collect payout" after the cooldown (the staker signs; USDC goes to the staking wallet)
const TIER_NAME: Record<number, string> = {
  [Number(num("TIER_A"))]: "A",
  [Number(num("TIER_B"))]: "B",
  [Number(num("TIER_C"))]: "C",
};

function statusLabel(status: ClaimStatus, timeGate: number): string {
  switch (status) {
    case "Reserved":
      return "In line: accepted, waiting for room in the pool's daily limit";
    case "PendingTime":
      return `Waiting: your stake has to be ${fmtDuration(timeGate)} old before a claim can start`;
    case "AwaitingApproval":
      return "Ready to approve";
    case "Active":
      return "Paying out";
    case "Completed":
      return "Paid in full";
    case "Expired":
      return "Expired: the time to approve ran out";
    case "Cancelled":
      return "Cancelled by the SAFU team";
    default:
      return "No claim";
  }
}

export function ClaimsPanel() {
  const client = useClient();
  // B52 step 3: an Ethereum/Stellar wallet's claim is on its stake identity; it approves and collects
  // through the relayer, and the payout is sent home.
  const owner = useOwner(client);
  const staker = owner?.stakeKey ?? null;
  const home = isHome(owner);
  const [step, setStep] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const { pool, now } = usePool(refreshKey);
  // Live settings: what an approval now would start with.
  const COOLDOWN = pool ? Number(setting(pool, "COOLDOWN_SECS")) : 0;
  const VESTING = pool ? Number(setting(pool, "VESTING_SECS")) : 0;
  const [stake, setStake] = useState<MyStake | null>(null);
  const [claim, setClaim] = useState<MyClaim | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pool || !staker) {
        setStake(null);
        setClaim(null);
        return;
      }
      const s = await readMyStake(pool, staker).catch(() => null);
      const c = await readMyClaim(s).catch(() => null);
      if (!cancelled) {
        setStake(s);
        setClaim(c);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pool, staker]);

  const done = <T,>(p: Promise<T>) => p.finally(() => (setStep(""), refreshSoon(() => setRefreshKey((k) => k + 1))));
  const act = () => ({ client, owner: owner as Owner, pool, onStep: setStep });
  const running = (label: string) => (home && step ? step : label);
  const need = () => {
    if (!staker || !claim) throw new Error("You don't have a claim open.");
    return claim;
  };
  const releaseAction = useAction(() => done((async () => { const c = need(); return releaseQueuedClaim(client, pool, c.address, c.data); })()));
  const unlockAction = useAction(() => done((async () => { const c = need(); return unlockPendingClaim(client, pool, c.address, c.data); })()));
  const approveAction = useAction(() => done((async () => approveClaim(act(), need()))()));
  const collectAction = useAction(() => done((async () => collectClaim(act(), need()))()));

  const status = claim?.data.status;
  const timeGate = pool ? timeGateSecs(pool, stake) : 0;
  const gateOpensAt = stake ? Number(stake.staked_at) + timeGate : 0;
  const cooldownLeft = claim ? Number(claim.data.cooldown_ends) - now : 0;
  const collectable = claim && status === "Active" ? vested(claim.data, now) - claim.data.streamed : 0n;

  return (
    <div className="panel">
      <div>
        <div className="field-group">
          <div className="field-label">
            <span>Your claim</span>
            <span>&nbsp;</span>
          </div>
          <div className="side-stat">
            <div className="k">Status</div>
            <div className="v" style={{ fontFamily: "var(--font-body)", fontSize: 14 }}>
              {claim ? statusLabel(claim.data.status, timeGate) : staker ? "No open claim" : "Connect the wallet you staked with"}
            </div>
          </div>
        </div>

        {/* Moving a claim forward is a Solana transaction anyone may send: a home wallet has no SOL for it. */}
        {status === "Reserved" && !home ? (
          <button className="primary-action" disabled={releaseAction.isRunning} onClick={() => releaseAction.dispatch()}>
            {releaseAction.isRunning ? "Checking..." : "Try to move it forward"}
          </button>
        ) : null}
        <TxStatus action={releaseAction} />

        {status === "PendingTime" ? (
          <>
            <div className="ramp-disclosure" style={{ marginTop: 8 }}>
              {gateOpensAt > now ? `This can start in ${fmtDuration(gateOpensAt - now)}.` : "The wait is over. Start the claim."}
            </div>
            {!home ? (
              <button className="primary-action" disabled={gateOpensAt > now || unlockAction.isRunning} onClick={() => unlockAction.dispatch()}>
                {unlockAction.isRunning ? "Starting..." : "Start the claim"}
              </button>
            ) : null}
          </>
        ) : null}
        <TxStatus action={unlockAction} />

        {status === "AwaitingApproval" ? (
          <>
            <div className="ramp-disclosure" style={{ marginTop: 8 }}>
              Approving gives up your staked USDC and starts the payout: a {fmtDuration(COOLDOWN)} wait, then
              it pays out over {fmtDuration(VESTING)}. Only you can do this, it can't be undone, and it has to
              happen by {new Date(Number(claim!.data.approve_deadline) * 1000).toLocaleString()}.
            </div>
            <button className="primary-action" disabled={approveAction.isRunning} onClick={() => approveAction.dispatch()}>
              {approveAction.isRunning ? running("Approving...") : "Approve claim"}
            </button>
          </>
        ) : null}
        <TxStatus action={approveAction} />

        <div className="field-group" style={{ marginTop: 20 }}>
          <div className="field-label">
            <span>Payout</span>
            <span>&nbsp;</span>
          </div>
          {status === "Active" && cooldownLeft > 0 ? (
            <div className="ramp-disclosure" style={{ marginBottom: 8 }}>Payout starts in {fmtDuration(cooldownLeft)}.</div>
          ) : null}
          <button
            className="primary-action"
            disabled={status !== "Active" || cooldownLeft > 0 || collectable <= 0n || collectAction.isRunning}
            onClick={() => collectAction.dispatch()}
          >
            {collectAction.isRunning ? running("Sending...") : collectable > 0n ? `Collect ${fmtUsdc(collectable)} USDC` : "Collect payout"}
          </button>
        </div>
        <TxStatus action={collectAction} />
      </div>
      <div>
        {claim ? (
          <>
            <div className="side-stat">
              <div className="k">Payout total</div>
              <div className="v">{fmtUsdc(claim.data.entitlement)} USDC</div>
            </div>
            <div className="side-stat">
              <div className="k">Paid so far</div>
              <div className="v">{fmtUsdc(claim.data.streamed)} USDC</div>
            </div>
            <div className="side-stat">
              <div className="k">Tier</div>
              <div className="v">{TIER_NAME[claim.data.tier] ?? "--"}</div>
            </div>
          </>
        ) : (
          <div className="side-stat">
            <div className="k">How this works</div>
            <div className="v good">
              After you approve, the payout builds up over time. Each time you press Collect, whatever has built
              up so far is sent to your staking wallet, in USDC (an Ethereum or Stellar wallet gets it back at home).
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
