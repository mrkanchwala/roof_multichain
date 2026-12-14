// Talks to backend/colosseum_app.py (the claim API). Message formats MUST stay byte-identical with it:
//   SAFU_SOLANA_COVERED_WALLET:v2:{staker}:{chain}:{wallet}:{ts}
//   SAFU_SOLANA_CLAIM:v1:{staker}:{tx1,tx2,...}:{ts}
// The staking wallet signs each one (Solana signMessage). Nothing about the payout is typed in: the
// backend reads the loss, the hack time and the tier from the chain, and the oracle submits the claim.
import { SCAN_MS, postJson } from "../../../shell/lib/http";
import type { AppClient } from "./client";
import { POOL } from "./pool";
import { SESSION_PATH, withStakerPass } from "../../../shell/lib/stakerSession";
import type { StakerPass } from "../../../shell/lib/stakerSession";

/** Chains a covered wallet can be on. Ethereum is Sepolia while the pool is on devnet. */
export type CoverChain = "solana" | "sepolia";

export type CoveredWalletResponse = {
  staker: string;
  wallet: string;
  chain: CoverChain;
  status: "registered" | "send_required" | "not_found_yet";
  registered_at?: number | null;
  method?: string | null;
  asset?: string | null;
  amount?: string | null;
  send_to?: string | null;
  expires_at?: number | null;
  proof_tx?: string | null;
  /** B52: the pending check's link code (the proof page). */
  code?: string | null;
  onchain?: string | null;
};

export type FileClaimResult = {
  claim_address: string;
  claim_status: string;
  tx_signature: string;
  staker: string;
  wallets: string[];
  entitlement_lamports: number;
  tier: string;
  demo_mode: Record<string, string>;
};

const now = () => Math.floor(Date.now() / 1000);

/** One signature for a pass. Byte-identical with backend/colosseum_app.py's covered_wallets_session. */
async function stakerPass(client: AppClient, staker: string): Promise<StakerPass> {
  const timestamp = now();
  const signature = await client.signMessage(`SAFU_SOLANA_SESSION:v1:${staker}:${timestamp}`);
  const r = await postJson<{ session: string; expires_at: number }>(`${POOL.apiBase}${SESSION_PATH}`, { staker, timestamp, signature });
  return { session: r.session, expiresAt: r.expires_at };
}

export async function addCoveredWallet(
  client: AppClient,
  staker: string,
  chain: CoverChain,
  wallet: string,
): Promise<CoveredWalletResponse> {
  // B52: one signature per visit (backend staker_session.py); the pass then adds every wallet.
  return withStakerPass(`solana-pool:${staker}`, () => stakerPass(client, staker),
    (session) => postJson<CoveredWalletResponse>(`${POOL.apiBase}/covered-wallets`, { staker, chain, wallet, session }));
}

export function confirmCoveredWallet(
  staker: string, chain: CoverChain, wallet: string, proofTx?: string | null,
): Promise<CoveredWalletResponse> {
  return postJson(`${POOL.apiBase}/covered-wallets/confirm`, { staker, chain, wallet, proof_tx: proofTx ?? null }, SCAN_MS);
}

export async function fileClaim(client: AppClient, staker: string, txHashes: string[]): Promise<FileClaimResult> {
  const tx_hashes = txHashes.map((t) => t.trim());
  const timestamp = now();
  const signature = await client.signMessage(`SAFU_SOLANA_CLAIM:v1:${staker}:${tx_hashes.join(",")}:${timestamp}`);
  return postJson(`${POOL.apiBase}/claim`, { staker, tx_hashes, timestamp, signature }, SCAN_MS);
}
