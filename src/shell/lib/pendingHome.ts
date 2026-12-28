// Transfers home that left the pool and aren't in the user's wallet yet (B66 review F9). The last step is the user's
// own signature: a closed tab or a "no" there left the money at Circle with no button to finish it. This browser
// remembers the transfer (a public transaction id) until it has arrived.
import { useSyncExternalStore } from "react";

const KEY = "roof-home:";
const at = (pool: string, address: string) => `${KEY}${pool}:${address}`;
const running = new Set<string>();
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

export const forgetHome = (pool: string, address: string, tx: string): void =>
  write(at(pool, address), read(at(pool, address)).filter((t) => t !== tx));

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
  (address && read(at(pool, address)).find((t) => !running.has(t))) || null;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useWaitingHome = (pool: string, address: string | null): string | null =>
  useSyncExternalStore(subscribe, () => waitingHome(pool, address));
