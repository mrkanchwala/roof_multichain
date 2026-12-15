// B52 (founder 15 Dec, decision 4): the moment a connected wallet is known to be STAKED with NO covered
// wallet, ask once for the readable sign-in (signInMessage.ts), so adding covered wallets then needs no
// prompt for 30 minutes. A wallet without a stake is never asked; one with covered wallets already
// signs only when it adds or views. Asked once per staker per page; a decline is fine (asked at add).
import { useCallback, useEffect, useRef } from "react";

export function useSignInForCover(
  staker: string | null, staked: boolean, coveredCount: number | null, signIn: (staker: string) => Promise<void>,
): { alreadyHandled: (staker: string) => void } {
  const asked = useRef(new Set<string>());

  useEffect(() => {
    if (!staker || !staked || coveredCount !== 0 || asked.current.has(staker)) return;
    asked.current.add(staker);
    signIn(staker).catch(() => undefined);
  }, [staker, staked, coveredCount, signIn]);

  /** The page got (or is getting) a pass another way, e.g. from the stake itself: don't ask. */
  const alreadyHandled = useCallback((s: string) => void asked.current.add(s), []);
  return { alreadyHandled };
}
