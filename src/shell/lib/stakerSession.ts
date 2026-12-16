// B52: one staking-wallet sign-in per 30 minutes for covered wallets. The backend (staker_routes.py)
// trades one readable sign-in (signInMessage.ts), or on the Solana pool the stake itself, for a pass
// bound to that staker; adding (and on the Stellar pool, listing) covered wallets then sends the pass
// instead of asking the wallet again. Kept in memory only (founder 15 Dec, decision 3: a reload asks
// once more, so an injected script can never read a stored pass). Claims never use it.
import { ApiError } from "./http";

/** A pass from POST <api>/covered-wallets/signin or /stake-pass. */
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

/** Keep a pass the page got without asking (the stake itself) or right after connecting. */
export function storePass(key: string, pass: StakerPass): void {
  passes.set(key, pass);
}

/** Unix seconds the pass for `key` ends, or null when there is none live (B52: "Approved until 12:40"). */
export function passExpiry(key: string): number | null {
  const pass = passes.get(key);
  return pass !== undefined && pass.expiresAt - RENEW_BEFORE_S > nowS() ? pass.expiresAt : null;
}

/** True while `key` holds a pass that is not about to run out. */
export function hasLivePass(key: string): boolean {
  const pass = passes.get(key);
  return pass !== undefined && pass.expiresAt - RENEW_BEFORE_S > nowS();
}
