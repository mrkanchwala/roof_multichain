// The browser's own "Leave this page?" while the new wallet is only in this browser. The wallet survives a reload or a
// closed tab; this stops someone from walking away before their wallet app holds it. No key code here.
import { useEffect } from "react";

/** Computers only: on a phone, opening the wallet app counts as leaving the page. */
const computer = (): boolean => window.matchMedia?.("(pointer: fine)").matches ?? false;

export function useLeaveWarning(on: boolean): void {
  useEffect(() => {
    if (!on || !computer()) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [on]);
}
