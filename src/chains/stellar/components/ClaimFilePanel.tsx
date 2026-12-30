import { useEffect, useState } from "react";
import { useClient } from "../lib/client";
import type { AppClient } from "../lib/client";
import { checkClaim, fileClaim, requestReview } from "../lib/claimApi";
import { CHAINS } from "../lib/network";
import { fmtUsdc, readMyStake, readStakeUsed } from "../lib/reads";
import { useTick } from "../../../shell/lib/useTick";
import { useStaker } from "../lib/useStaker";
import { toFriendlyError } from "../lib/friendly-error";
import { ClaimFileForm } from "../../../shell/components/ClaimFileForm";
import type { StakeForClaim } from "../../../shell/components/ClaimFileForm";

const MAX_DRAINS = 20; // MAX_TXIDS_PER_CLAIM (backend roof/config.py), enforced again by the backend

// File a claim tab (the shared form, shell/components/ClaimFileForm.tsx). Signed by whichever wallet is connected: a
// Stellar staker directly, an EVM/Solana staker's own wallet for its safu-account.
export function ClaimFilePanel() {
  const client = useClient<AppClient>();
  const { address: staker, crossChain } = useStaker(client, "stake");
  const [stake, setStake] = useState<StakeForClaim>("unknown");
  const tick = useTick();
  useEffect(() => setStake("unknown"), [staker]);
  useEffect(() => {
    if (!staker) return;
    let live = true;
    void Promise.all([readMyStake(null, staker), readStakeUsed(staker)])
      .then(([s, used]) => live && setStake(used ? "used" : s ? "there" : "none")).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [staker, tick]);
  const who = () => {
    if (!staker) throw new Error("Connect a wallet first.");
    return staker;
  };
  return (
    <ClaimFileForm
      connected={!!client.address} staker={staker} stake={stake} max={MAX_DRAINS} chains={CHAINS} placeholder="Theft transaction hash" friendly={(e) => toFriendlyError(e).message}
      notice={crossChain && staker ? `Filing for your ROOF account ${staker.slice(0, 6)}...${staker.slice(-4)}. Your wallet signs the request.` : null}
      api={{
        check: (entries) => checkClaim(client, who(), entries),
        review: (entries, contact) => requestReview(client, who(), entries, contact),
        file: async (entries) => {
          const r = await fileClaim(client, who(), entries);
          return (
            <>
              <div className="ramp-disclosure">Filed and submitted on-chain. Open "Collect payout" to approve it and collect.</div>
              <div className="side-stat">
                <div className="k">Payout</div>
                <div className="v">{fmtUsdc(BigInt(r.entitlementUsdc))} USDC</div>
              </div>
              <div className="side-stat">
                <div className="k">Tier</div>
                <div className="v">{r.tier}</div>
              </div>
              <div className="side-stat">
                <div className="k">Claim id</div>
                <div className="v" style={{ fontFamily: "var(--font-body)", fontSize: 12 }}>{r.claimIdHex}</div>
              </div>
            </>
          );
        },
      }}
    />
  );
}
