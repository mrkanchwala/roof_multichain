import { useEffect, useState } from "react";
import { useAction, useClient } from "../lib/client";
import { relayAction, relayHomeAction } from "../lib/crosschain";
import { useStaker } from "../lib/useStaker";
import { useTick } from "../../../shell/lib/useTick";
import type { AppClient } from "../lib/client";
import { approveClaim, moveClaimOn, pullClaimPayout } from "../lib/actions";
import { ClaimStatus, fmtUsdc, readActiveClaim, readCollectable, readMoveOn } from "../lib/reads";
import type { Collectable } from "../lib/reads";
import { MIN_BRIDGEABLE_RAW } from "../lib/network";
import { LINKS } from "../../../shell/lib/links";
import { TxStatus } from "./TxStatus";

// One line per claim state (types.rs ClaimStatus). B63, 25 Dec: same words as the Solana pool, dates read from the
// claim itself, never a typed-in number of days.
function statusLabel(status: ClaimStatus): string {
  switch (status) {
    case ClaimStatus.Unused:
      return "No open claim";
    case ClaimStatus.PendingTime:
      return "Accepted. It can start once your stake is old enough";
    case ClaimStatus.AwaitingApproval:
      return "Ready to approve";
    case ClaimStatus.Reserved:
      return "Accepted and in line. The pool pays a set amount per day";
    case ClaimStatus.Active:
      return "Approved";
    case ClaimStatus.Completed:
      return "Paid in full";
    case ClaimStatus.Expired:
      return "Expired. It wasn't approved or collected in time";
    case ClaimStatus.Cancelled:
      return "Cancelled by the SAFU team. Ask us why on Telegram";
    default:
      return "Unknown";
  }
}

// Collect payout tab (2026-09-24): the old "Manage claim" view, promoted to a main tab. Filing moved
// to its own tab (ClaimFilePanel).
export function ClaimsPanel() {
  const client = useClient<AppClient>();
  // Stellar staker: acts directly. EVM/Solana staker: its safu-account, owner-signed via the relayer;
  // the payout goes home over CCTP (`claim_home`) to the wallet's own chain (2026-09-24).
  const { address: staker, crossChain } = useStaker(client, "stake");
  const [claim, setClaim] = useState<Awaited<ReturnType<typeof readActiveClaim>>>(null);
  // loading until the first answer; failed = we don't know, which must never read as "no claim".
  const [read, setRead] = useState<"loading" | "ok" | "failed">("loading");
  const [pay, setPay] = useState<Collectable | null>(null);
  const [moveOn, setMoveOn] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const tick = useTick();

  useEffect(() => {
    setClaim(null);
    setMoveOn(null);
    setPay(null);
    setRead("loading");
  }, [staker]);
  useEffect(() => {
    if (!staker) return;
    let cancelled = false;
    (async () => {
      const c = await readActiveClaim(client, staker);
      const next = c ? await readMoveOn(c.claimIdHex, c.data.status) : null;
      const collectable = c?.data.status === ClaimStatus.Active ? await readCollectable(c.claimIdHex, staker) : null;
      if (cancelled) return;
      setClaim(c);
      setMoveOn(next);
      setPay(collectable);
      setRead("ok");
    })().catch(() => !cancelled && setRead((r) => (r === "ok" ? r : "failed"))); // keep what is shown
    return () => {
      cancelled = true;
    };
  }, [client, staker, refreshKey, tick]);

  const pullAction = useAction(async () => {
    if (!staker) throw new Error("Connect a wallet first.");
    if (!claim) throw new Error("You don't have a claim to collect.");
    const sig = crossChain
      ? await relayHomeAction(client, staker, "claim_home", { claim_id: claim.claimIdHex })
      : await pullClaimPayout(client, null, claim.claimIdHex);
    setRefreshKey((k) => k + 1);
    return sig;
  });

  const approveAction = useAction(async () => {
    if (!staker) throw new Error("Connect a wallet first.");
    if (!claim) throw new Error("You don't have a claim to approve.");
    const sig = crossChain
      ? await relayAction(client, staker, "approve_claim", { claim_id: claim.claimIdHex })
      : await approveClaim(client, null, claim.claimIdHex);
    setRefreshKey((k) => k + 1);
    return sig;
  });

  const moveOnAction = useAction(async () => {
    if (!claim || !moveOn) throw new Error("You don't have a claim to start.");
    const sig = await moveClaimOn(client, moveOn, claim.claimIdHex);
    setRefreshKey((k) => k + 1);
    return sig;
  });

  const canApprove = claim && claim.data.status === ClaimStatus.AwaitingApproval;
  const startsAt = claim?.data.startsAt ?? null;
  // Below the bridge's smallest amount nothing can go home yet. Unknown (null) keeps the button: the pool decides.
  const ready = pay?.amount ?? null;
  const enough = ready === null || ready >= (crossChain ? MIN_BRIDGEABLE_RAW : 1n);
  const canPull = claim?.data.status === ClaimStatus.Active && !startsAt && enough;
  const none = !staker ? "Connect the wallet you staked with" : read === "loading" ? "Checking…"
    : read === "failed" ? "We couldn't load your claim. Refresh in a minute." : "No open claim";

  return (
    <div className="panel">
      <div>
        <>
            <div className="field-group">
              <div className="field-label">
                <span>Your claim</span>
                <span>&nbsp;</span>
              </div>
              {!claim ? (
                <div className="side-stat">
                  <div className="k">Status</div>
                  <div className="v" style={{ fontFamily: "var(--font-body)", fontSize: 14 }}>{none}</div>
                </div>
              ) : (
                <div className="side-stat">
                  <div className="k">Status</div>
                  <div className="v" style={{ fontFamily: "var(--font-body)", fontSize: 14 }}>
                    {statusLabel(claim.data.status)}
                  </div>
                </div>
              )}
            </div>
            {moveOn ? (
              <>
                <div className="ramp-disclosure" style={{ marginTop: 8 }}>
                  Your claim can move forward now. {crossChain ? (
                    <><a href={LINKS.telegram} target="_blank" rel="noopener noreferrer">Message the SAFU team</a> and we'll start it.</>
                  ) : null}
                </div>
                {crossChain ? null : (
                  <button className="primary-action" disabled={moveOnAction.isRunning} onClick={() => moveOnAction.dispatch()}>
                    {moveOnAction.isRunning ? "Starting..." : "Start the claim"}
                  </button>
                )}
              </>
            ) : null}
            {/* Outside the block above: a started claim hides it, and the result must stay visible. */}
            <TxStatus action={moveOnAction} />
            {canApprove ? (
              <>
                <div className="ramp-disclosure" style={{ marginTop: 8 }}>
                  Approving uses up your {fmtUsdc(claim.data.stake)} USDC stake and can't be undone. The payout starts
                  after a waiting period, then builds up over time.
                  {claim.data.approveBy ? ` Approve by ${claim.data.approveBy.toLocaleDateString()} or the claim expires.` : ""}
                </div>
                <button
                  className="primary-action"
                  disabled={!staker || approveAction.isRunning}
                  onClick={() => approveAction.dispatch()}
                >
                  {approveAction.isRunning ? "Approving..." : "Approve claim"}
                </button>
              </>
            ) : null}
            {/* Outside the block above: approving hides it, and the result must stay visible. */}
            <TxStatus action={approveAction} />

            <div className="field-group" style={{ marginTop: 20 }}>
              <div className="field-label">
                <span>Payout</span>
                <span>&nbsp;</span>
              </div>
              {startsAt ? (
                <div className="ramp-disclosure" style={{ marginBottom: 8 }}>
                  Approved. Your payout starts around {startsAt.toLocaleDateString()}.
                </div>
              ) : pay?.dailyLimit ? (
                <div className="ramp-disclosure" style={{ marginBottom: 8 }}>
                  The pool has paid its limit for today. Collect the rest tomorrow.
                </div>
              ) : claim?.data.status === ClaimStatus.Active && !enough ? (
                <div className="ramp-disclosure" style={{ marginBottom: 8 }}>Nothing new to collect yet. It builds up over time.</div>
              ) : null}
              <button
                className="primary-action"
                disabled={!staker || !canPull || pullAction.isRunning}
                onClick={() => pullAction.dispatch()}
              >
                {pullAction.isRunning ? "Sending..." : ready ? `Collect ${fmtUsdc(ready)} USDC` : "Collect payout"}
              </button>
            </div>
            <TxStatus action={pullAction} />
        </>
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
          </>
        ) : (
          <div className="side-stat">
            <div className="k">How this works</div>
            <div className="v good">
              After you approve, the payout builds up over time. Each time you press Collect, whatever has built
              up so far is sent to your staking wallet, in USDC.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
