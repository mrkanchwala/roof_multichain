// Talks to backend/colosseum_app.py (the claim API). Message formats MUST stay byte-identical with it:
//   SAFU_SOLANA_COVERED_WALLET:v3:{cluster}:{staker}:{chain}:{wallet}:{ts}
//   SAFU_SOLANA_CLAIM:v2:{cluster}:{staker}:{tx1,tx2,...}:{ts}
// The cluster is named so a devnet signature never works on another cluster.
// The staking wallet signs each one (Solana signMessage). Nothing about the payout is typed in: the
// backend reads the loss, the hack time and the tier from the chain, and the oracle submits the claim.
import { SCAN_MS, postJson } from "../../../shell/lib/http";
import type { AppClient } from "./client";
import { POOL } from "./pool";
import { hasLivePass, passExpiry, storePass, withStakerPass } from "../../../shell/lib/stakerSession";
import { poolAdapters } from "../../../shell/cover/adapters";
import type { CoverAdapters } from "../../../shell/cover/CoverFlow";
import type { BatchRowResult } from "../../../shell/cover/rows";
import { STAKE_PASS_PATH, buildSignIn, fetchNonce, passFromConnect, postSignIn } from "../../../shell/lib/signInMessage";
import type { StakerPass } from "../../../shell/lib/stakerSession";

/** Chains a covered wallet can be on. Ethereum is Sepolia and Stellar is testnet while the pool is on devnet. */
export type CoverChain = "solana" | "sepolia" | "stellar";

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
  entitlement_usdc: number; // USDC base units
  tier: string;
  demo_mode: Record<string, string>;
};

const now = () => Math.floor(Date.now() / 1000);

/** One readable sign-in for a 30-minute pass (backend staker_routes.py). A Solana staker signs as itself;
 *  an Ethereum or Stellar wallet signs as the OWNER of its stake identity (`staker`), which the claim API
 *  maps back (colosseum_app._solana_owner, B52 step 3). */
async function stakerPass(client: AppClient, staker: string): Promise<StakerPass> {
  const kind = client.kind ?? "solana";
  const owner = client.address ?? staker;
  const atConnect = await passFromConnect(POOL.apiBase, kind, owner, staker);
  if (atConnect) return atConnect;
  const { nonce, issuedAt } = await fetchNonce(POOL.apiBase);
  const message = buildSignIn(kind, owner, nonce, issuedAt, kind === "evm" ? String(POOL.evm.chain_id) : undefined);
  const signature = await client.signMessage(message);
  return postSignIn(POOL.apiBase, { staker, message, signature, owner_chain: kind, owner });
}

/** An Ethereum/Stellar owner, sent with every pass and claim call: the pass is bound to the owner that
 *  signed in (B52 blocker 1), and a claim names who signed for the stake identity. */
function ownerField(client: AppClient): { owner?: string } {
  return client.kind && client.kind !== "solana" && client.address ? { owner: client.address } : {};
}

const passKey = (staker: string) => `solana-pool:${staker}`;

/** Founder 15 Dec (decision 4): a staked wallet with no covered wallet signs in right after
 *  connecting, so adding needs no prompt. No-op while a pass is live (e.g. from the stake itself). */
export async function signInForCover(client: AppClient, staker: string): Promise<void> {
  if (hasLivePass(passKey(staker))) return;
  storePass(passKey(staker), await stakerPass(client, staker));
}

/** The stake tx carried hex(sha256(secret)) as a memo (lib/stakePass.ts): the secret proves this page
 *  staked, so the pass comes with no prompt. Best effort: on any refusal the connect sign-in runs instead. */
export async function passFromStake(staker: string, tx: string, secret: string): Promise<boolean> {
  for (let i = 0; i < STAKE_PASS_TRIES; i++) {
    try {
      const r = await postJson<{ session: string; expires_at: number }>(
        `${POOL.apiBase}${STAKE_PASS_PATH}`, { staker, tx, secret });
      storePass(passKey(staker), { session: r.session, expiresAt: r.expires_at });
      return true;
    } catch {
      // The claim API may not see a just-confirmed stake yet: wait and ask again.
      await new Promise((res) => setTimeout(res, STAKE_PASS_WAIT_MS));
    }
  }
  return false;
}

/** Asks for the stake pass up to this many times, this far apart (the stake has just confirmed). */
const STAKE_PASS_TRIES = 3;
const STAKE_PASS_WAIT_MS = 2_000;

export async function addCoveredWallet(
  client: AppClient,
  staker: string,
  chain: CoverChain,
  wallet: string,
): Promise<CoveredWalletResponse> {
  // B52: one signature per visit (backend staker_session.py); the pass then adds every wallet.
  return withStakerPass(passKey(staker), () => stakerPass(client, staker),
    (session) => postJson<CoveredWalletResponse>(`${POOL.apiBase}/covered-wallets`, { staker, chain, wallet, session, ...ownerField(client) }));
}

/** B52: up to 3 wallets with ONE approval (or none while the pass is live); an answer per row. */
export async function addCoveredWallets(
  client: AppClient, staker: string, rows: { chain: string; wallet: string }[],
): Promise<BatchRowResult[]> {
  const body = await withStakerPass(passKey(staker), () => stakerPass(client, staker),
    (session) => postJson<{ rows: BatchRowResult[] }>(`${POOL.apiBase}/covered-wallets/batch`, { staker, rows, session, ...ownerField(client) }, SCAN_MS));
  return body.rows;
}

/** B52: unix seconds the staker's pass ends, or null. */
export const coverPassUntil = (staker: string) => passExpiry(passKey(staker));

/** B52 plug-and-play: everything CoverFlow needs from this pool. The USDC pool's panel renders
 *  <CoverFlow adapters={coverAdapters(client, staker)} passUntil={coverPassUntil(staker)} …/>. */
export function coverAdapters(client: AppClient, staker: string | null): CoverAdapters {
  return poolAdapters({
    apiBase: POOL.apiBase, staker, notReady: "Connect a wallet first.",
    addBatch: (s, rows) => addCoveredWallets(client, s, rows),
    confirm: (s, chain, wallet, proofTx) => confirmCoveredWallet(s, chain as CoverChain, wallet, proofTx),
  });
}

export function confirmCoveredWallet(
  staker: string, chain: CoverChain, wallet: string, proofTx?: string | null,
): Promise<CoveredWalletResponse> {
  return postJson(`${POOL.apiBase}/covered-wallets/confirm`, { staker, chain, wallet, proof_tx: proofTx ?? null }, SCAN_MS);
}

export async function fileClaim(client: AppClient, staker: string, txHashes: string[]): Promise<FileClaimResult> {
  const tx_hashes = txHashes.map((t) => t.trim());
  const timestamp = now();
  const signature = await client.signMessage(`SAFU_SOLANA_CLAIM:v2:${POOL.cluster}:${staker}:${tx_hashes.join(",")}:${timestamp}`);
  return postJson(`${POOL.apiBase}/claim`, { staker, tx_hashes, timestamp, signature, ...ownerField(client) }, SCAN_MS);
}
