// The one line that says what to do now: only in the box that needs the user, never two at once.
import { useEffect, useSyncExternalStore } from "react";

export function Guide({ text }: { text: string | null | undefined }) {
  return text ? <div className="step-guide" role="status">{text}</div> : null;
}

// A card inside step 1 (save the words, prove the wallet) goes before the steps under it.
let holders = 0;
const heard = new Set<() => void>();
function hold(by: 1 | -1): void {
  holders += by;
  heard.forEach((fn) => fn());
}

/** While `on`, the steps below step 1 say nothing. */
export function useHoldGuide(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    hold(1);
    return () => hold(-1);
  }, [on]);
}

/** Step 4, "Save wallet": `open` while the payout wallet isn't in the user's own app, `done` only once it is. */
export type SaveMark = "open" | "done" | null;
let mark: SaveMark = null;
function setMark(to: SaveMark): void {
  mark = to;
  heard.forEach((fn) => fn());
}
export function useSetSaveMark(to: SaveMark): void {
  useEffect(() => {
    setMark(to);
    return () => setMark(null);
  }, [to]);
}
export const useSaveMark = (): SaveMark => useSyncExternalStore((fn) => {
  heard.add(fn);
  return () => heard.delete(fn);
}, () => mark, () => null);

export const useGuideHeld = (): boolean => useSyncExternalStore((fn) => {
  heard.add(fn);
  return () => heard.delete(fn);
}, () => holders > 0, () => false);
