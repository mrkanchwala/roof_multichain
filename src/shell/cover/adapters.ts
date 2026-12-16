// B52: what a pool gives CoverFlow, built the same way for every pool (founder 16 Dec: the Solana USDC pool
// must plug in with no new flow code). A pool supplies its API base, its pass and its add/confirm calls.
import { ApiError } from "../lib/http";
import { getChallenge } from "../proof/api";
import type { CoverAdapters } from "./CoverFlow";
import type { BatchRowResult, Row } from "./rows";

/** True while the check with this code still waits for its send; false once it's used or gone. */
export function codeLive(apiBase: string): (code: string) => Promise<boolean> {
  return async (code) => {
    try {
      await getChallenge(apiBase, code);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) return false;
      throw e;
    }
  };
}

/** A pool's CoverFlow adapters from its two calls. `staker` null = not ready (the flow says so). */
export function poolAdapters(p: {
  apiBase: string;
  staker: string | null;
  notReady: string;
  addBatch: (staker: string, rows: { chain: string; wallet: string }[]) => Promise<BatchRowResult[]>;
  confirm: (staker: string, chain: string, wallet: string, proofTx?: string | null) => Promise<{ status: string }>;
}): CoverAdapters {
  return {
    addBatch: async (rows) => {
      if (!p.staker) throw new Error(p.notReady);
      return p.addBatch(p.staker, rows);
    },
    confirm: async (row: Row, proofTx) => {
      if (!p.staker || !row.chain) return false;
      return (await p.confirm(p.staker, row.chain, row.wallet, proofTx)).status === "registered";
    },
    checkCode: codeLive(p.apiBase),
  };
}
