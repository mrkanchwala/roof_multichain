import { useEffect, useState } from "react";
import { useClient, useOwner } from "../lib/client";
import { checkClaim, fileClaim, requestReview } from "../lib/claimApi";
import { toFriendlyError } from "../lib/friendly-error";
import { fmtUsdc, readMyStake, settle } from "../lib/reads";
import { usePool } from "../lib/usePool";
import { explorerTx, num } from "../lib/pool";
import { ClaimFileForm } from "../../../shell/components/ClaimFileForm";
import type { StakeForClaim } from "../../../shell/components/ClaimFileForm";

const MAX_DRAINS = Number(num("MAX_TXIDS_PER_CLAIM")); // IDL; the claim API enforces the same constant

// File a claim tab (the shared form, shell/components/ClaimFileForm.tsx). An Ethereum/Stellar wallet files for its
// stake identity, and signs as its owner (B52 step 3).
export function ClaimFilePanel() {
  const client = useClient();
  const staker = useOwner(client)?.stakeKey ?? null;
  const { pool } = usePool();
  const [stake, setStake] = useState<StakeForClaim>("unknown");
  useEffect(() => setStake("unknown"), [staker]);
  useEffect(() => {
    if (!pool || !staker) return;
    let live = true;
    void settle(readMyStake(pool, staker)).then((s) => {
      if (live && s.ok) setStake(!s.value ? "none" : s.value.forfeited ? "used" : "there");
    });
    return () => {
      live = false;
    };
  }, [pool, staker]);
  const who = () => {
    if (!staker) throw new Error("Connect a wallet first.");
    return staker;
  };
  return (
    <ClaimFileForm
      connected={!!client.address} staker={staker} stake={stake} max={MAX_DRAINS} placeholder="Solana signature, Ethereum (0x...) or Stellar tx hash" friendly={(e) => toFriendlyError(e).message}
      api={{
        check: (entries) => checkClaim(client, who(), entries.map((e) => e.txHash)),
        review: (entries, contact) => requestReview(client, who(), entries.map((e) => e.txHash), contact),
        file: async (entries) => {
          const r = await fileClaim(client, who(), entries.map((e) => e.txHash));
          return (
            <>
              <div className="ramp-disclosure">
                Filed on-chain. Open "Collect payout" for the next step.{" "}
                <a href={explorerTx(r.tx_signature)} target="_blank" rel="noreferrer">View on explorer</a>
              </div>
              <div className="side-stat">
                <div className="k">Payout</div>
                <div className="v">{fmtUsdc(BigInt(r.entitlement_usdc))} USDC</div>
              </div>
              <div className="side-stat">
                <div className="k">Tier</div>
                <div className="v">{r.tier}</div>
              </div>
            </>
          );
        },
      }}
    />
  );
}
