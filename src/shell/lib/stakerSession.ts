// B52 (founder 14 Dec): one staking-wallet signature per visit for covered wallets. The backend
// (staker_session.py) trades one signature for a short pass bound to that staker; adding (and on the
// Stellar pool, listing) covered wallets then sends the pass instead of asking the wallet again.
// Kept in memory only: a reload asks once more. Claims never use it.
import { ApiError } from "./http";

/** A pass from POST <api>/covered-wallets/session. */
export type StakerPass = { session: string; expiresAt: number };

/** Ask for a new pass this many seconds before the old one runs out. */
const RENEW_BEFORE_S = 30;
const UNAUTHORIZED = 401;

const passes = new Map<string, StakerPass>();

const nowS = () => Math.floor(Date.now() / 1000);

/**
 * Runs `call` with a live pass for `key` (pool + staker), signing for one only when there is none.
 * A pass the server no longer knows (it restarted) gets one fresh signature and one retry.
 */
export async function withStakerPass<T>(
  key: string, getPass: () => Promise<StakerPass>, call: (session: string) => Promise<T>,
): Promise<T> {
  let pass = passes.get(key);
  const cached = pass !== undefined && pass.expiresAt - RENEW_BEFORE_S > nowS();
  if (!cached) {
    pass = await getPass();
    passes.set(key, pass);
  }
  try {
    return await call(pass!.session);
  } catch (e) {
    if (!(cached && e instanceof ApiError && e.status === UNAUTHORIZED)) throw e;
    passes.delete(key);
    const fresh = await getPass();
    passes.set(key, fresh);
    return call(fresh.session);
  }
}

/** Forget every pass (tests; a wallet switch never needs it: passes are per staker). */
export function clearStakerPasses(): void {
  passes.clear();
}

/** The path both claim APIs serve the pass on (backend staker_session.SESSION_PATH). */
export const SESSION_PATH = "/covered-wallets/session";
