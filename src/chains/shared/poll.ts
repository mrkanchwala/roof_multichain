// Visibility-aware wait, ONE copy for every pool (B52 step 3, A2).
//
// Mobile browsers pause timers while the user is in their wallet app, so a plain receipt poll can
// sit for minutes. Wait `ms`, or less: the wait ends the moment the page is visible again
// (2026-09-29 mainnet stall).
export function nextPoll(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
      resolve();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") done();
    };
    const t = setTimeout(done, ms);
    document.addEventListener("visibilitychange", onVis);
  });
}

/** Plain wait (relay polling, where the page being hidden changes nothing). */
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** One look at a transaction already sent. A look that fails (rate limit, dropped connection) says nothing
 *  about the transaction, so it is "not seen yet", never a failure (22 Dec, partner kit: one 429 told a
 *  staker the stake failed after it had landed). */
export const look = <T>(ask: () => Promise<T>): Promise<T | undefined> => ask().catch(() => undefined);

export const toHexString = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const fromHex = (h: string): Uint8Array =>
  Uint8Array.from((h.replace(/^0x/, "").match(/../g) ?? []).map((x) => parseInt(x, 16)));

/** A wallet's 64-byte Ed25519 signature, sent as base64 (SEP-43) or hex. Anything unreadable = empty. */
export function decodeSignature(signed: string): Uint8Array {
  if (/^[0-9a-fA-F]{128}$/.test(signed)) return fromHex(signed);
  try {
    return Uint8Array.from(atob(signed), (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
}
