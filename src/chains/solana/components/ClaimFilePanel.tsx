import { useClient, useOwner } from "../lib/client";
import { checkClaim, fileClaim, requestReview } from "../lib/claimApi";
import { toFriendlyError } from "../lib/friendly-error";
import { fmtUsdc } from "../lib/reads";
import { explorerTx, num } from "../lib/pool";
import { ClaimFileForm } from "../../../shell/components/ClaimFileForm";

const MAX_DRAINS = Number(num("MAX_TXIDS_PER_CLAIM")); // IDL; the claim API enforces the same constant

// File a claim tab (the shared form, shell/components/ClaimFileForm.tsx). An Ethereum/Stellar wallet files for its
// stake identity, and signs as its owner (B52 step 3).
export function ClaimFilePanel() {
  const client = useClient();
  const staker = useOwner(client)?.stakeKey ?? null;
  const who = () => {
    if (!staker) throw new Error("Connect a wallet first.");
    return staker;
  };
  return (
    <ClaimFileForm
      staker={staker} max={MAX_DRAINS} placeholder="Solana signature, Ethereum (0x...) or Stellar tx hash" friendly={(e) => toFriendlyError(e).message}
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
