// B52 (eng review 16 Dec: drop the status route): this browser keeps its own rows per pool + staker, so a
// returning staker sees which wallets still need a send with no new signature. Display only: the server
// decides; a stored row is re-checked by its code (GET /covered-wallets/challenge/{code}) before use.
import type { CoverChain } from "./detectChain";
import { type BatchRowResult, type Row, addedAt } from "./rows";

const storeKey = (pool: string, staker: string) => `safu_cover_rows:${pool}:${staker}`;
const KEEP: Row["status"][] = ["needs_proof", "checking", "covered"];

export function loadRows(pool: string, staker: string): Row[] {
  try {
    const raw = localStorage.getItem(storeKey(pool, staker));
    const rows = raw ? (JSON.parse(raw) as Row[]) : [];
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r.wallet === "string" && KEEP.includes(r.status)) : [];
  } catch {
    return [];
  }
}

export function saveRows(pool: string, staker: string, rows: Row[]): void {
  try {
    localStorage.setItem(storeKey(pool, staker), JSON.stringify(rows.filter((r) => KEEP.includes(r.status))));
  } catch {
    // Display cache only.
  }
}

/** Quick stake (B66) covers the paying wallet before the panel opens: listed here, the panel shows it and knows it. */
export function rememberCovered(pool: string, staker: string, r: BatchRowResult): void {
  const rows = loadRows(pool, staker).filter((x) => x.wallet !== r.wallet);
  saveRows(pool, staker, [...rows, {
    wallet: r.wallet, chain: (r.chain ?? null) as CoverChain | null, status: "covered", method: r.method ?? null, coveredAt: addedAt(r.method),
  }]);
}
