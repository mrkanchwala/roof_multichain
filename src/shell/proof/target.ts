import type { ProofChain, ProofTarget } from "./types";

/** The backend's pending answer (both pools) as what the proof box sends. */
export function proofTarget(p: {
  chain: string; wallet: string; amount?: string | null; asset?: string | null; code?: string | null; expires_at?: number | null;
}): ProofTarget {
  return {
    chain: p.chain as ProofChain, wallet: p.wallet, amount: p.amount ?? "", asset: p.asset ?? "",
    code: p.code ?? null, expiresAt: p.expires_at ?? null,
  };
}

/** The page's ?chain= (which pool), carried into the proof page link. */
export function poolParam(search: string = window.location.search): string | null {
  return new URLSearchParams(search).get("chain");
}
