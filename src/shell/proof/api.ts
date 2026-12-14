import { SCAN_MS, getJson, postJson } from "../lib/http";
import type { ProofChain } from "./types";

// The proof page's two calls (backend covered_proof.py). Keyed by the check's random code; neither ever
// answers with the staker.

export type Challenge = { code: string; chain: ProofChain; wallet: string; amount: string; asset: string; expires_at: number };
export type CodeConfirm = { status: "registered" | "not_found_yet"; proof_tx?: string | null };

export function getChallenge(apiBase: string, code: string): Promise<Challenge> {
  return getJson(`${apiBase}/covered-wallets/challenge/${code}`);
}

export function confirmByCode(apiBase: string, code: string, proofTx?: string | null): Promise<CodeConfirm> {
  return postJson(`${apiBase}/covered-wallets/challenge/${code}/confirm`, { proof_tx: proofTx ?? null }, SCAN_MS);
}
