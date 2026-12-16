// Talks to backend/app.py (2026-09-19) -- the demo claim-preparation API, NOT
// the Soroban contract. This produces a signed claim; it never broadcasts
// anything on-chain. See that file's own header for what's real vs demo-mode
// here (the response's `demoMode` says so per field, shown in ClaimFilePanel).
//
// tier + hackTimestamp REMOVED 2026-09-23 (message v1 -> v2) -- the backend
// measures the tier from the covered wallet's chain history and reads the
// hack time from the transaction itself. Neither is caller-supplied anymore.
//
// The wallet is auto-matched, not sent -- `staker` (the connected wallet) and
// `chain` are enough; the backend checks the tx against the staker's own
// registered covered wallets and reports which one matched (`wallet` in the
// RESPONSE). See claim.py's own docstring for the full reasoning.
//
// asset/lossAmount/entitlementUsdc REMOVED 2026-09-20 -- these used to be
// typed in and the pool just trusted them, capped only by the tier ceiling.
// Now derived server-side from the real transaction (backend/auto_loss.py).
//
// Caller-identity check ADDED 2026-09-20 (CSO HIGH fix, v2 same day) --
// both endpoints used to accept any `staker` address with no proof of
// ownership. v1 signed a plain message via StellarWalletsKit.signMessage;
// Albedo (the wallet this whole demo is built around) hard-refuses that
// call ("does not support the signMessage function"), so v1 broke covered-
// wallet registration and claim filing for exactly the wallet that matters
// most here. Every wallet in the kit DOES implement signTransaction
// (staking already proved this live), so the proof is now a throwaway
// SIGNED TRANSACTION that is never submitted -- same shape as a SEP-10
// web-auth challenge, for the same reason SEP-10 exists.
//
// The "transaction": source=staker, sequence=0 (Account(staker, -1) built
// locally -- sequence 0 can never be a real account's valid next sequence,
// so this can never be broadcast successfully even if the XDR leaked), one
// ManageData op named "safu_auth" whose value is the SHA-256 digest of the
// same canonical message v1 signed directly (32 bytes, fits ManageData's
// 64-byte limit; the full message does not). This must stay in lockstep
// with backend/app.py's `_verify_signed_request`.

import { CHECK_MS, SCAN_MS, postJson } from "../../../shell/lib/http";
import { codeLive, poolAdapters } from "../../../shell/cover/adapters";
import type { CoverAdapters } from "../../../shell/cover/CoverFlow";
import type { BatchRowResult } from "../../../shell/cover/rows";
import { Account, Memo, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";

import { EVM_CHAIN_ID, NETWORK_PASSPHRASE } from "./network";
import { SITE } from "../../../shell/lib/site";
import { buildSignIn, fetchNonce, passFromConnect, postSignIn } from "../../../shell/lib/signInMessage";
import type { ChainId } from "./network";

async function sha256(message: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(message);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest);
}

async function signAuthProof(staker: string, message: string): Promise<string> {
  const digest = await sha256(message);
  const account = new Account(staker, "-1");
  const tx = new TransactionBuilder(account, { fee: "100", networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.manageData({ name: "safu_auth", value: digest }))
    .setTimeout(300)
    .build();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
    address: staker,
  });
  return signedTxXdr;
}

// --- who signs (2026-09-24) -----------------------------------------------------------------------
// A Stellar staker signs the throwaway-transaction proof above. An EVM/Solana staker's `staker` is
// their safu-account (a contract, which can't sign messages), so their own wallet signs the plain
// message and the backend checks it against the account's owner (backend/owner_auth.py).
import type { AppClient } from "./client";
import { hasLivePass, passExpiry, storePass, withStakerPass } from "../../../shell/lib/stakerSession";
import type { StakerPass } from "../../../shell/lib/stakerSession";

async function signFor(client: AppClient, staker: string, message: string): Promise<Record<string, string>> {
  if (client.kind === "stellar") return { signature: await signAuthProof(staker, message) };
  if (client.kind === "evm" || client.kind === "solana") {
    if (!client.address) throw new Error("Connect a wallet first.");
    return { signature: await client.signMessage(message), owner_chain: client.kind, owner: client.address };
  }
  throw new Error("Connect a wallet first.");
}

export type ClaimEntry = { chain: ChainId; txHash: string };

export type FileClaimResult = {
  claimIdHex: string;
  wallet: string;
  staker: string;
  entitlementUsdc: number;
  tier: string;
  signatureHex: string;
  deadline: number;
  demoMode: Record<string, string>;
  broadcastResult: string;
};

/** v3 (2026-09-24): ONE claim over drains on up to three chains -- one entry per chain, the real
 *  shape of a stolen seed phrase. Message format MUST stay byte-identical with backend/app.py. */
/** /claim's reply (backend/app.py ClaimResponse), snake_case as sent. */
type ClaimReply = {
  claim_id_hex: FileClaimResult["claimIdHex"];
  wallet: FileClaimResult["wallet"];
  staker: FileClaimResult["staker"];
  entitlement_usdc: FileClaimResult["entitlementUsdc"];
  tier: FileClaimResult["tier"];
  signature_hex: FileClaimResult["signatureHex"];
  deadline: FileClaimResult["deadline"];
  demo_mode: FileClaimResult["demoMode"];
  broadcast_result: FileClaimResult["broadcastResult"];
};

export async function fileClaim(client: AppClient, staker: string, entries: ClaimEntry[]): Promise<FileClaimResult> {
  const clean = entries.map((e) => ({ chain: e.chain, tx_hash: e.txHash.trim() }));
  const timestamp = Math.floor(Date.now() / 1000);
  const canon = clean.map((e) => `${e.chain}:${e.tx_hash}`).join(",");
  const message = `SAFU_CLAIM:v3:${staker}:${canon}:${timestamp}`;
  const body = await postJson<ClaimReply>("/claim", { staker, entries: clean, timestamp, ...(await signFor(client, staker, message)) }, SCAN_MS);
  return {
    claimIdHex: body.claim_id_hex,
    wallet: body.wallet,
    staker: body.staker,
    entitlementUsdc: body.entitlement_usdc,
    tier: body.tier,
    signatureHex: body.signature_hex,
    deadline: body.deadline,
    demoMode: body.demo_mode,
    broadcastResult: body.broadcast_result,
  };
}

// B6 (2026-10-30): "ask first". Checks each drain on its own and files nothing. The user then
// files only the accepted ones with fileClaim, which the backend re-checks from scratch. Its own
// message prefix, so this signature can never file a claim. Byte-identical with backend/app.py.
export type CheckStatus = "accepted" | "not_accepted" | "fix_input" | "held" | "try_later";
export type CheckOutcome = "ready" | "none_accepted" | "fix_input" | "held" | "try_later" | "incoherent" | "refused";
export type CheckRow = { chain: ChainId; txHash: string; status: CheckStatus; code: string | null };
export type CheckClaimResult = { outcome: CheckOutcome; results: CheckRow[] };

export async function checkClaim(client: AppClient, staker: string, entries: ClaimEntry[]): Promise<CheckClaimResult> {
  const clean = entries.map((e) => ({ chain: e.chain, tx_hash: e.txHash.trim() }));
  const timestamp = Math.floor(Date.now() / 1000);
  const canon = clean.map((e) => `${e.chain}:${e.tx_hash}`).join(",");
  const message = `SAFU_CLAIM_CHECK:v1:${staker}:${canon}:${timestamp}`;
  const body = await postJson<{ outcome: CheckOutcome; results: { chain: ChainId; tx_hash: string; status: CheckStatus; code: string | null }[] }>("/claim/check", { staker, entries: clean, timestamp, ...(await signFor(client, staker, message)) }, CHECK_MS);
  return {
    outcome: body.outcome,
    results: body.results.map((r) => ({
      chain: r.chain, txHash: r.tx_hash, status: r.status, code: r.code,
    })),
  };
}

// Founder 30 Nov: a refused drain can go to a person. Files nothing and changes no verdict: the
// team gets the drains and the internal reasons, and replies on Telegram. Its own message prefix,
// so this signature can never file a claim. Byte-identical with backend/app.py.
export async function requestReview(client: AppClient, staker: string, entries: ClaimEntry[], contact: string): Promise<void> {
  const clean = entries.map((e) => ({ chain: e.chain, tx_hash: e.txHash.trim() }));
  const timestamp = Math.floor(Date.now() / 1000);
  const canon = clean.map((e) => `${e.chain}:${e.tx_hash}`).join(",");
  const message = `SAFU_CLAIM_REVIEW:v1:${staker}:${canon}:${timestamp}`;
  await postJson<{ queued: boolean }>("/claim/review-request",
    { staker, entries: clean, contact: contact.trim(), timestamp, ...(await signFor(client, staker, message)) }, CHECK_MS);
}

// Covered wallets (ownership proof, 2026-09-23): step 1 registers straight away only on a same-chain
// link; otherwise it returns a tiny amount the covered wallet must send TO ITSELF, then step 2
// (/covered-wallets/confirm) finds that transfer on-chain and registers. No list endpoint, by design.
export type CoveredWalletResponse = {
  staker: string;
  chain: string;
  wallet: string;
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

// B52 (founder 15 Dec): the Stellar witness for the readable sign-in. Same never-sendable shape as
// signAuthProof (sequence 0), but the wallet shows words: the memo and the data name (hq/site.toml
// [signin]), not `safu_auth` + hex. Lockstep with the claim API's stellar_witness.py.
async function stellarSignIn(staker: string, text: string): Promise<string> {
  const digest = await sha256(text);
  const tx = new TransactionBuilder(new Account(staker, "-1"), { fee: "100", networkPassphrase: NETWORK_PASSPHRASE })
    .addMemo(Memo.text(SITE.signin.stellar_memo))
    .addOperation(Operation.manageData({ name: SITE.signin.stellar_data_name, value: digest }))
    .setTimeout(300)
    .build();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXDR(), { networkPassphrase: NETWORK_PASSPHRASE, address: staker });
  return signedTxXdr;
}

/** One readable sign-in for a 30-minute pass (backend staker_routes.py). A `G…` staker signs the
 *  witness; a safu-account's EVM/Solana owner signs the text itself. */
async function stakerPass(client: AppClient, staker: string): Promise<StakerPass> {
  if ((client.kind === "evm" || client.kind === "solana") && client.address) {
    const atConnect = await passFromConnect("", client.kind, client.address, staker);
    if (atConnect) return atConnect;
  }
  const { nonce, issuedAt } = await fetchNonce("");
  if (client.kind === "stellar") {
    const message = buildSignIn("stellar", staker, nonce, issuedAt);
    return postSignIn("", { staker, message, signed_xdr: await stellarSignIn(staker, message) });
  }
  if ((client.kind === "evm" || client.kind === "solana") && client.address) {
    const chainId = client.kind === "evm" ? String(EVM_CHAIN_ID) : undefined;
    const message = buildSignIn(client.kind, client.address, nonce, issuedAt, chainId);
    const signature = await client.signMessage(message);
    return postSignIn("", { staker, message, signature, owner_chain: client.kind, owner: client.address });
  }
  throw new Error("Connect a wallet first.");
}

const passKey = (staker: string) => `stellar-pool:${staker}`;

/** A safu-account's owner, sent with every pass call: the pass is bound to the owner that signed in
 *  (B52 eng review blocker 1), so the server can trust it for the link check. */
function ownerFields(client: AppClient): { owner_chain?: string; owner?: string } {
  return (client.kind === "evm" || client.kind === "solana") && client.address
    ? { owner_chain: client.kind, owner: client.address } : {};
}

/** B52: unix seconds the staker's pass ends, or null ("Approved for adding wallets until 12:40"). */
export const coverPassUntil = (staker: string) => passExpiry(passKey(staker));

/** B52: up to 3 wallets with ONE approval (or none while the pass is live); an answer per row.
 *  Byte-identical rows with the claim API's covered_add.py (chain read from the address there too). */
export async function addCoveredWallets(
  client: AppClient, staker: string, rows: { chain: string; wallet: string }[],
): Promise<BatchRowResult[]> {
  const body = await withStakerPass(passKey(staker), () => stakerPass(client, staker),
    (session) => postJson<{ rows: BatchRowResult[] }>("/covered-wallets/batch",
      { staker, rows, session, ...ownerFields(client) }, SCAN_MS));
  return body.rows;
}

/** B52: everything CoverFlow needs from this pool (same shape as the Solana pool's coverAdapters). */
export function coverAdapters(client: AppClient, staker: string | null, notReady: string): CoverAdapters {
  return poolAdapters({
    apiBase: "", staker, notReady,
    addBatch: (s, rows) => addCoveredWallets(client, s, rows),
    confirm: (s, chain, wallet, proofTx) => confirmCoveredWallet(s, chain, wallet, proofTx),
  });
}

/** True while the check with this code still waits for its send (the Stellar pool's API is at the root). */
export const coverCodeLive = codeLive("");

/** Founder 15 Dec (decisions 1 + 4): a staked wallet with no covered wallet signs in right after
 *  connecting or staking, so adding needs no prompt. No-op while a pass is live. */
export async function signInForCover(client: AppClient, staker: string): Promise<void> {
  if (hasLivePass(passKey(staker))) return;
  storePass(passKey(staker), await stakerPass(client, staker));
}

export async function addCoveredWallet(
  client: AppClient, staker: string, chain: string, wallet: string,
): Promise<CoveredWalletResponse> {
  return withStakerPass(passKey(staker), () => stakerPass(client, staker),
    (session) => postJson<CoveredWalletResponse>("/covered-wallets", { staker, chain, wallet, session, ...ownerFields(client) }));
}

export async function confirmCoveredWallet(
  staker: string, chain: string, wallet: string, proofTx?: string | null,
): Promise<CoveredWalletResponse> {
  return postJson("/covered-wallets/confirm", { staker, chain, wallet, proof_tx: proofTx ?? null }, SCAN_MS);
}

// B19 (2026-10-28): the count is public (one registry hash per wallet), so no signature. The wallets
// come back only to their own staker, after a signature, and only as their last 4 characters.
export type CoveredWalletTail = { chain: string; tail: string; registered_at: number };

export async function countCoveredWallets(staker: string): Promise<number> {
  const body = await postJson<{ count?: unknown }>("/covered-wallets/count", { staker });
  if (typeof body.count !== "number") throw new Error("No count in the reply.");
  return body.count;
}

export async function listMyCoveredWallets(client: AppClient, staker: string): Promise<CoveredWalletTail[]> {
  const body = await withStakerPass(passKey(staker), () => stakerPass(client, staker),
    (session) => postJson<{ wallets: CoveredWalletTail[] }>("/covered-wallets/mine", { staker, session, ...ownerFields(client) }));
  return body.wallets;
}
