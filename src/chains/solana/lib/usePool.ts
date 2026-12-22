import { useEffect, useSyncExternalStore } from "react";
import { readPoolWithClock } from "./reads";
import type { PoolRecord } from "./reads";

// ONE poller for the Solana pool (CIE P-1, B42). Every component that shows pool data (badge, numbers, the open
// panel, each live FAQ duration) reads the same snapshot, so a visitor costs one pool read + one clock read per
// tick, not one per component. The poll runs only while something on the page is reading it.

export type Snapshot = { pool: PoolRecord | null; error: boolean; now: number };

/** 10 s (was 5): with the shared wallet reads, one open page stays well under Cloudflare's 30 requests per
 *  10 s per visitor (B52 18 Dec). A send still re-reads at once (refreshKey). */
const POLL_MS = 10_000;
/** Failed reads in a row before the page says the pool is unreachable: one blip (a dropped request) is not an
 *  outage, and the last good numbers stay on screen meanwhile (B52 step 4, founder 18 Dec). */
export const FAILS_BEFORE_NOTICE = 3;
let fails = 0;

/** The snapshot after one failed read: the last good pool stays; the notice shows only from the Nth failure. */
export function afterFailedRead(prev: Snapshot, failsInARow: number): Snapshot {
  return { ...prev, error: failsInARow >= FAILS_BEFORE_NOTICE };
}
let snapshot: Snapshot = { pool: null, error: false, now: Math.floor(Date.now() / 1000) };
const readers = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let reading = false;
let again = false;

function read(): void {
  if (reading) {
    again = true; // a refresh asked for mid-read reads once more after it, so it sees the new state
    return;
  }
  reading = true;
  readPoolWithClock()
    .then(({ value: pool, now }) => {
      fails = 0;
      snapshot = { pool, error: !pool, now };
    })
    .catch(() => {
      fails += 1;
      snapshot = afterFailedRead(snapshot, fails);
    })
    .finally(() => {
      reading = false;
      readers.forEach((notify) => notify());
      if (again) {
        again = false;
        read();
      }
    });
}

function subscribe(notify: () => void): () => void {
  readers.add(notify);
  if (!timer) {
    read();
    timer = setInterval(read, POLL_MS);
  }
  return () => {
    readers.delete(notify);
    if (readers.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** The pool record and the chain's clock, shared by every reader. A new `refreshKey` (after a transaction)
 *  re-reads at once. `now` is the chain's time: use it for every "ready at" comparison. */
export function usePool(refreshKey = 0): Snapshot {
  const snap = useSyncExternalStore(subscribe, () => snapshot);
  useEffect(() => {
    if (refreshKey) read();
  }, [refreshKey]);
  return snap;
}
