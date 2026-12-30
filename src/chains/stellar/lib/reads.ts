import { BPS_DENOMINATOR, LEDGERS_PER_DAY, USDC_DECIMALS } from "./network";
import type { StakeBounds } from "./network";
import { addr, bytesn32, hexFromBytes, isLive, latestLedger, poolId, readContract } from "./soroban";
import { readStakeSettings } from "./settings";
import { sharedRead } from "./useLiveRead";
import { COVERED_STORE } from "../../../shell/lib/coveredHere";

// WIRED TO THE LIVE POOL, 2026-09-19 (after the pool-read fix) -- these used to be Stage 1
// stubs returning fixed dummy values regardless of real chain state, a leftover
// from before the pool deployed. `isLive()` now gates each one exactly the way
// `actions.ts`'s write path already did; when live, every read below is a real
// Soroban simulation via `readContract` (soroban.ts), verified against the
// actual deployed pool (`CBGWPWU6...`) before writing this, not guessed from
// the Rust source alone -- see `get_stake`/`get_claim`'s real output shapes.
//
// Pruned 2026-09-18: MockPosition / MockSupplier / MockBacker and their reads
// (readUstryBalance, readPosition, readSupplier, readBacker, readInventory,
// readBackstopConfig, readMarket) were the old vault+backstop money-market
// shapes -- dead with the dropped money market. fmtUstry / maxBorrowRaw /
// maxSafeWithdrawRaw / collateralValueRaw / fmtPrice / PRICE_SCALE went with
// them (LTV/collateral concepts that no longer apply to a staker/depositor
// pool). `readActiveClaim` and its Claim types stay, flagged below.

// FIXED 2026-09-19 (A9): ClaimStatus now matches the REAL contract enum
// exactly (types.rs:246-266) -- 8 states, u32-valued, not the old vault's
// 7-state mock with different names.
//
// FIXED again 2026-09-19 (after the pool-read fix): the real `get_claim` struct, verified
// live against the deployed pool, has no `loss` or `payout` field -- those
// were invented for the old mock. The real fields used here are `entitlement`
// (what the oracle signed, capped at the tier ceiling) and `streamed` (how
// much of it has actually paid out so far).
export type MockClaim = {
  status: ClaimStatus; entitlement: bigint; streamed: bigint;
  /** The stake the claim uses up. */
  stake: bigint;
  /** When the payout starts / the last day to approve. Null when it doesn't apply or can't be read. */
  startsAt: Date | null; approveBy: Date | null;
};

// `erasableSyntaxOnly` (tsconfig) disallows real TS enums (they emit runtime
// code) -- a const object + derived union type is the erasable equivalent.
// Values match the contract's #[repr(u32)] exactly, so a raw read never
// needs a name-remapping table.
export const ClaimStatus = {
  Unused: 0,
  Active: 1,
  Completed: 2,
  Cancelled: 3,
  Reserved: 4,
  PendingTime: 5,
  AwaitingApproval: 6,
  Expired: 7,
} as const;
export type ClaimStatus = (typeof ClaimStatus)[keyof typeof ClaimStatus];

const DUMMY_DELAY_MS = 250;
function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), DUMMY_DELAY_MS));
}

export async function readUsdcBalance(_rpc: unknown, _owner: string): Promise<bigint> {
  return delay(0n);
}

/** `get_total_staked` / `get_total_stakers` (storage.rs:182,206). */
export async function readPoolStats(
  _rpc: unknown,
): Promise<{ totalStaked: bigint; totalStakers: number }> {
  if (!isLive()) return delay({ totalStaked: 0n, totalStakers: 0 });
  const [totalStaked, totalStakers] = await Promise.all([
    readContract<bigint>(poolId(), "get_total_staked"),
    readContract<number>(poolId(), "get_total_stakers"),
  ]);
  return { totalStaked, totalStakers };
}

export type MyStake = {
  amount: bigint; // fixed admission-time principal -- the entitlement basis
  withdrawable: bigint; // principal + accrued yield -- get_withdrawable_amount
  yieldOwed: bigint; // r3: yield takeable now without unstaking -- get_staker_yield_owed
  claimOpen: boolean; // a claim is open or in line: the pool refuses a withdrawal
  lockedUntil: Date | null; // set after a cancelled claim
};

/**
 * r3 (code review W1): yield takeable right now, INCLUDING vault growth nobody has harvested
 * yet. The on-chain views count only credited yield, and nothing harvests on a schedule, so a
 * view alone would hide real yield. This simulates the claim itself: its harvest runs inside the
 * simulation and nothing is submitted. If the claim would be refused (no yield, a claim open on
 * the stake), fall back to the credited-only view.
 */
async function takeableYield(
  claimMethod: string, claimArgs: ReturnType<typeof addr>[], viewMethod: string, owner: string,
): Promise<bigint> {
  // New pool (B1 rule 22): one read-only view, growth included, and it works while a claim is
  // open. Index 0 = as staker, 1 = as backer. Older pools lack it, so fall through.
  try {
    const [asStaker, asBacker] = await readContract<[bigint, bigint]>(
      poolId(), "get_pending_yield", [addr(owner)],
    );
    return claimMethod === "claim_backer_yield" ? asBacker : asStaker;
  } catch {
    // older pool
  }
  try {
    return await readContract<bigint>(poolId(), claimMethod, claimArgs);
  } catch {
    return readContract<bigint>(poolId(), viewMethod, [addr(owner)]);
  }
}

/** `get_stake` (lib.rs): `Option<StakeRecord>`, null/undefined when this address never staked. */
const readStakeRecord = (owner: string) =>
  readContract<Record<string, unknown> | null | undefined>(poolId(), "get_stake", [addr(owner)]);

/** Roughly when a ledger number comes round (a deadline in the pool is a ledger, not a time). */
export const ledgerDate = (ledger: number, now: number): Date => new Date(Date.now() + ((ledger - now) * 86_400_000) / LEDGERS_PER_DAY);

/** A future ledger as a date; null when there is none, it has passed, or the clock can't be read. */
async function futureDate(ledger: unknown): Promise<Date | null> {
  const at = Number(ledger ?? 0);
  if (!(at > 0)) return null;
  const now = await latestLedger().catch(() => null);
  return now !== null && at > now ? ledgerDate(at, now) : null;
}

/** What this wallet's stake record says about its past. `used`: its stake went to an approved claim, and the pool never
 *  takes a new one from it. `before`: it has staked here, also when everything was taken out since. */
export async function readStakePast(owner: string): Promise<{ used: boolean; before: boolean }> {
  if (!isLive()) return { used: false, before: false };
  const record = await readStakeRecord(owner);
  return { used: record?.claim_approved === true, before: !!record };
}
export const readStakeUsed = async (owner: string): Promise<boolean> => (await readStakePast(owner)).used;

/** The live stake: `get_stake` + `get_withdrawable_amount` (lib.rs). */
export async function readMyStake(_rpc: unknown, owner: string): Promise<MyStake | null> {
  if (!isLive()) return delay(null);
  const record = await readStakeRecord(owner);
  // A fully withdrawn stake keeps its record (withdrawn, amount 0); the pool takes a new stake on
  // it, so the site must show the stake form again, not a 0 stake (2026-10-29).
  if (!record || record.withdrawn === true || !(BigInt(String(record.amount ?? 0)) > 0n)) return null;
  const [withdrawable, yieldOwed, lockedUntil] = await Promise.all([
    readContract<bigint>(poolId(), "get_withdrawable_amount", [addr(owner)]),
    // The stake's beneficiary is the staker itself (Stellar wallets and safu-accounts alike).
    takeableYield("claim_yield", [addr(owner), addr(owner)], "get_staker_yield_owed", owner),
    futureDate(record.penalty_locked_until_ledger),
  ]);
  const amount = record.amount as bigint;
  return {
    amount,
    // The view counts harvested yield only; a withdraw harvests first, so principal + takeable yield
    // (growth included) is what the staker actually gets.
    withdrawable: amount + yieldOwed > withdrawable ? amount + yieldOwed : withdrawable,
    yieldOwed,
    claimOpen: !!(record.active_claim_id ?? record.reserved_claim_id),
    lockedUntil,
  };
}

/** No `get_claim`-by-wallet exists on-chain, by design -- `get_claim` takes a
 * claim id. The stake record itself names this staker's claim: `active_claim_id`, or
 * `reserved_claim_id` while it waits in line. Read from the RECORD, never from `readMyStake`:
 * approving a claim marks the stake `withdrawn`, which `readMyStake` rightly calls "no stake",
 * and the claim was hidden with its Collect button (B63, 2026-12-25). Real field names verified live against the
 * deployed pool: `entitlement`, `streamed`, `status` -- see MockClaim's note. */
export async function readActiveClaim(
  _rpc: unknown,
  owner: string,
): Promise<{ claimIdHex: string; data: MockClaim } | null> {
  if (!isLive()) return delay(null);
  const stake = await readStakeRecord(owner);
  const claimBytes = (stake?.active_claim_id ?? stake?.reserved_claim_id) as Uint8Array | null | undefined;
  if (!claimBytes) return null;
  const claimIdHex = hexFromBytes(claimBytes);
  const claim = await readContract<Record<string, unknown> | null | undefined>(
    poolId(),
    "get_claim",
    [bytesn32(claimIdHex)],
  );
  if (!claim) return null;
  const status = claim.status as ClaimStatus;
  const [startsAt, approveBy] = await Promise.all([
    status === ClaimStatus.Active ? futureDate(claim.cooldown_ends_ledger) : null,
    status === ClaimStatus.AwaitingApproval ? futureDate(claim.approve_deadline_ledger) : null,
  ]);
  return {
    claimIdHex,
    data: {
      status,
      entitlement: claim.entitlement as bigint,
      streamed: claim.streamed as bigint,
      stake: claim.stake as bigint,
      startsAt,
      approveBy,
    },
  };
}

/** The pool call that moves a waiting claim on. Anyone may send it (no staker signature); the pool
 *  has no clock of its own, so nothing happens until someone does. */
const MOVE_ON: Partial<Record<ClaimStatus, string>> = {
  [ClaimStatus.Reserved]: "try_release_queued_claim",
  [ClaimStatus.PendingTime]: "unlock_pending_claim",
};

/** The call that would move this claim on right now, or null. The pool itself answers: the call is
 *  simulated, so the site keeps no copy of the 90-day gate or the daily room. */
export async function readMoveOn(claimIdHex: string, status: ClaimStatus): Promise<string | null> {
  const method = MOVE_ON[status];
  if (!method || !isLive()) return null;
  return readContract(poolId(), method, [bytesn32(claimIdHex)]).then(() => method, () => null);
}

/** What Collect would pay right now. The pool answers (the collect call, simulated, never sent), so the site keeps
 *  no copy of the payout maths or the daily limit. `amount` null = couldn't tell: the button stays usable. */
export type Collectable = { amount: bigint | null; dailyLimit: boolean };
const NOT_YET = ["#62)", "#63)"]; // error.rs: CooldownNotPassed, NothingVested
const DAILY_LIMIT_REACHED = "#64)"; // error.rs: DailyOutflowCapReached
export async function readCollectable(claimIdHex: string, owner: string): Promise<Collectable> {
  try {
    const amount = BigInt(await readContract<bigint>(poolId(), "claim_stream", [bytesn32(claimIdHex), addr(owner)]));
    return { amount, dailyLimit: false };
  } catch (e) {
    const why = String(e);
    const dailyLimit = why.includes(DAILY_LIMIT_REACHED);
    return { amount: dailyLimit || NOT_YET.some((c) => why.includes(c)) ? 0n : null, dailyLimit };
  }
}

/** `get_yield_index` (lib.rs). 1.0x (YIELD_INDEX_PRECISION) is the correct
 * value for a pool that has never realised yield -- NOT zero, which would
 * misread as "no stakes exist" -- so that stays the not-live fallback. */
export async function readYieldIndex(_rpc: unknown): Promise<bigint> {
  if (!isLive()) return delay(1_000_000_000_000n);
  return readContract<bigint>(poolId(), "get_yield_index");
}

export type CoveredWallet = { chain: string; wallet: string; registeredAt: number };

/**
 * WIRED 2026-09-19 -- `POST /covered-wallets` now exists (`backend/app.py`)
 * and writes to the real `backend/registry.py`-backed file, the same store
 * `/claim`'s auto-match checks against. There is deliberately NO matching
 * GET/list endpoint (standing privacy decision, `app.py`'s own comment: "no
 * list wallets by staker" -- revealing which wallets one staker covers across
 * chains is a cross-chain identity link, not just "their own data"). So the
 * DISPLAY list below stays local (localStorage, keyed per owner address) --
 * a convenience mirror of what you told the server, never re-fetched from it.
 * The registration-of-record that `/claim` actually checks lives server-side.
 */
function _storageKey(owner: string): string {
  return `${COVERED_STORE.stellar}${owner}`;
}

export class WalletAlreadyCovered extends Error {}

export async function readCoveredWallets(owner: string): Promise<CoveredWallet[]> {
  try {
    const raw = localStorage.getItem(_storageKey(owner));
    return delay(raw ? (JSON.parse(raw) as CoveredWallet[]) : []);
  } catch {
    return delay([]);
  }
}

/** Remember a registered covered wallet in the local display list (see the note above). */
export function rememberCoveredWallet(owner: string, chain: string, wallet: string, registeredAt: number): CoveredWallet {
  const local: CoveredWallet = { chain, wallet, registeredAt: registeredAt * 1000 };
  try {
    const raw = localStorage.getItem(_storageKey(owner));
    const existing = raw ? (JSON.parse(raw) as CoveredWallet[]) : [];
    if (!existing.some((w) => w.chain === chain && w.wallet === wallet)) {
      localStorage.setItem(_storageKey(owner), JSON.stringify([...existing, local]));
    }
  } catch {
    // Display cache only; the server-side registration already succeeded.
  }
  return local;
}

export function fromRaw(raw: bigint | number, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

export function toRaw(ui: number, decimals: number): bigint {
  return BigInt(Math.round(ui * 10 ** decimals));
}

/** Stake limits from the pool's live cap (instance storage; the contract has no getter for it). Before the
 *  pool is deployed, the pool file's cap. Throws on a failed read: callers never stake on a guessed limit. */
/** stake.rs: min/max stake = pool cap x bps / BPS_DENOMINATOR, all three live settings. No pool, no limits:
 *  nothing then claims a number, and staking stays off. */
export async function readStakeBounds(): Promise<StakeBounds> {
  if (!isLive()) throw new Error("Couldn't read the pool's limits. Try again in a moment.");
  const { cap, minBps, maxBps } = await readStakeSettings();
  const usdc = (raw: bigint) => fromRaw(raw, USDC_DECIMALS);
  const bps = BigInt(BPS_DENOMINATOR);
  return { cap: usdc(cap), min: usdc((cap * minBps) / bps), max: usdc((cap * maxBps) / bps) };
}

// One read per page for the display (numbers section + Stake tab share it, CIE 16 Nov).
// The stake send itself always calls readStakeBounds() fresh.
export const readStakeBoundsShared = sharedRead(readStakeBounds);

export const fmtUsdc = (raw: bigint) => fromRaw(raw, USDC_DECIMALS).toFixed(2);

/** Yield is often under a cent, which two decimals would show as 0.00. Below a cent this keeps
 *  three significant digits (0.0010721 -> 0.00107), never more than the token's 7 decimals. */
export const fmtYield = (raw: bigint) => {
  const v = fromRaw(raw, USDC_DECIMALS);
  if (v === 0 || v >= 0.01) return v.toFixed(2);
  return v.toFixed(Math.min(USDC_DECIMALS, 2 + Math.ceil(-Math.log10(v))));
};

/** A balance that includes yield, to the token's full 7 decimals so the yield part shows
 *  (1.0010721 rather than 1.00); trailing zeros trimmed, never fewer than 2 decimals. */
export const fmtExact = (raw: bigint) => {
  const [whole, frac = ""] = fromRaw(raw, USDC_DECIMALS).toFixed(USDC_DECIMALS).split(".");
  return `${whole}.${frac.replace(/0+$/, "").padEnd(2, "0")}`;
};

export type MyBacking = {
  amount: bigint; // matured: counts toward capacity
  pendingAmount: bigint; // deposited, not matured yet
  pendingMaturesAt: number; // unix seconds, 0 when nothing pending
  withdrawAmount: bigint; // open withdrawal request, 0 when none
  withdrawReadyAt: number; // unix seconds
  yieldOwed: bigint; // r3: yield takeable now -- get_backer_yield_owed
};

/** `get_backer` (lib.rs:277) -> Option<BackerRecord> (types.rs:350). */
export async function readMyBacking(owner: string): Promise<MyBacking | null> {
  if (!isLive()) return delay(null);
  const [r, yieldOwed] = await Promise.all([
    readContract<Record<string, unknown> | null | undefined>(poolId(), "get_backer", [addr(owner)]),
    takeableYield("claim_backer_yield", [addr(owner)], "get_backer_yield_owed", owner),
  ]);
  if (!r) return null;
  const n = (k: string) => BigInt((r[k] as bigint | number | undefined) ?? 0);
  return {
    amount: n("amount"),
    pendingAmount: n("pending_amount"),
    pendingMaturesAt: Number(r.pending_matures_at ?? 0),
    withdrawAmount: n("withdraw_amount"),
    withdrawReadyAt: Number(r.withdraw_ready_at ?? 0),
    yieldOwed,
  };
}
