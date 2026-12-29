// Transfers home that left the pool and aren't in the user's wallet yet (B66 review F9). The last step is the user's
// own signature: a closed tab or a "no" there left the money at Circle with no button to finish it. This browser
// remembers the transfer (a public transaction id) until it has arrived.
//
// A phone's browser can also lose the answer to the first signature while the wallet app is in front (29 Dec, real
// money): then this browser never knew the transfer. So the server writes each one down too (backend relay_homes.py),
// and the page asks for it on connect and whenever it comes back to the front.
import { useEffect, useSyncExternalStore } from "react";
import { sleep } from "../../chains/shared/poll";
import { ApiError, pollJson } from "./http";

const KEY = "roof-home:";
/** Transfers known to have arrived, or hidden by the user: never offered again. */
const OVER = "roof-home-over:";
const at = (pool: string, address: string) => `${KEY}${pool}:${address}`;
/** More than the server keeps per wallet (relay_homes.py MAX_PER_OWNER). */
const OVER_KEPT = 100;
const running = new Set<string>();
/** From the server, seen on chain as not received yet. */
const offered = new Map<string, string[]>();
/** Wallets whose first signature is being sent: what turns up now is that action's own transfer. */
const sending = new Set<string>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

function read(key: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function write(key: string, txs: string[]): void {
  try {
    if (txs.length) localStorage.setItem(key, JSON.stringify(txs));
    else localStorage.removeItem(key);
  } catch {
    // Blocked storage: the transfer itself goes on as before, only without a reminder.
  }
  tell();
}

const over = (pool: string, address: string): string => `${OVER}${pool}:${address}`;

export function forgetHome(pool: string, address: string, tx: string): void {
  const key = at(pool, address);
  offered.set(key, (offered.get(key) ?? []).filter((t) => t !== tx));
  write(over(pool, address), [...read(over(pool, address)).filter((t) => t !== tx), tx].slice(-OVER_KEPT));
  write(key, read(key).filter((t) => t !== tx));
}

/** Runs the last step of transfer `tx`: remembered before, forgotten once it is through. */
export async function finishing<T>(pool: string, address: string, tx: string, step: () => Promise<T>): Promise<T> {
  const key = at(pool, address);
  running.add(tx);
  write(key, [...read(key).filter((t) => t !== tx), tx]);
  try {
    const out = await step();
    forgetHome(pool, address, tx);
    return out;
  } finally {
    running.delete(tx);
    tell();
  }
}

/** The oldest transfer waiting for its last step, or null. One that is running right now isn't waiting. */
export const waitingHome = (pool: string, address: string | null): string | null =>
  (address && !sending.has(at(pool, address)) &&
    [...read(at(pool, address)), ...(offered.get(at(pool, address)) ?? [])].find((t) => !running.has(t))) || null;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useWaitingHome = (pool: string, address: string | null): string | null =>
  useSyncExternalStore(subscribe, () => waitingHome(pool, address));

/** What the page needs to find a transfer again. `address` is the wallet at home; the server keeps public ids only. */
export type HomeTrail = { pool: string; address: string; api: string };

const homesOf = async (t: HomeTrail): Promise<string[] | null> =>
  (await pollJson<{ txs?: string[] }>(`${t.api}/relay/homes`, { owner: t.address }).catch(() => null))?.txs ?? null;

const LOOK_MS = 3_000;
const LOOKS = 10;

/** The answer never came, so nobody knows whether it went out: no connection, a timeout, or a gateway's own error. */
const unanswered = (e: unknown): boolean =>
  !(e instanceof ApiError) || e.status === 0 || e.message.startsWith("Request failed") || e.message.includes("NOT_CONFIRMED");

/** Call before the first signature; the result sends it and gives the transfer's id, also when the answer got lost. */
export async function sentHome(trail: HomeTrail): Promise<(send: () => Promise<string>) => Promise<string>> {
  const before = await homesOf(trail);
  const key = at(trail.pool, trail.address);
  const look = async (still: () => boolean): Promise<string | null> => {
    for (let i = 0; before && i < LOOKS && still(); i++) {
      const tx = (await homesOf(trail))?.find((t) => !before.includes(t));
      if (tx) return tx;
      await sleep(LOOK_MS);
    }
    return null;
  };
  return async (send) => {
    let open = true;
    let onFront = () => undefined as void;
    // Back from the wallet app with no answer yet: a request the phone put to sleep may never end.
    const found = new Promise<string>((ok) => {
      onFront = () => { if (document.visibilityState === "visible") void look(() => open).then((tx) => tx && ok(tx)); };
      document.addEventListener("visibilitychange", onFront);
    });
    sending.add(key);
    tell();
    try {
      return await Promise.race([found, send().catch(async (e: unknown) => {
        const tx = unanswered(e) ? await look(() => open) : null;
        if (tx) return tx;
        throw e;
      })]);
    } finally {
      open = false;
      document.removeEventListener("visibilitychange", onFront);
      sending.delete(key);
      tell();
    }
  };
}

const WATCH_MS = 30_000;
/** Transfers looked up on chain per round: the relay allows 30 requests a minute per visitor. */
const PER_ROUND = 5;

/** Offers every transfer this wallet still has to receive, whichever browser started it. `arrived`: true = it is in the
 *  wallet, false = ready to be received, null = not known (yet). */
export function useHomeWatch(trail: HomeTrail, arrived: (tx: string) => Promise<boolean | null>): void {
  const { pool, address, api } = trail;
  useEffect(() => {
    if (!address) return;
    const key = at(pool, address);
    const looked = new Map<string, number>();
    let live = true;
    let busy = false;
    const round = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const done = read(over(pool, address));
        const all = [...new Set([...read(key), ...((await homesOf({ pool, address, api })) ?? [])])];
        const todo = all.filter((t) => !done.includes(t) && !running.has(t))
          .sort((a, b) => (looked.get(a) ?? 0) - (looked.get(b) ?? 0)).slice(0, PER_ROUND);
        for (const tx of todo) {
          looked.set(tx, (looked.get(tx) ?? 0) + 1);
          const there = await arrived(tx).catch(() => null);
          if (!live) return;
          if (there) forgetHome(pool, address, tx);
          else if (there === false && !read(key).includes(tx)) {
            offered.set(key, [...(offered.get(key) ?? []).filter((t) => t !== tx), tx]);
            tell();
          }
        }
      } finally {
        busy = false;
      }
    };
    const go = () => void round();
    go();
    const id = setInterval(go, WATCH_MS);
    document.addEventListener("visibilitychange", go);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", go);
    };
  }, [pool, address, api, arrived]);
}
