// What both pools' Stake tabs keep between two reads, so the box never shows a state that isn't true (29 Dec).
import { useEffect, useState } from "react";

/** The staking wallet's covered count. null = not read yet for this wallet. Read again, the last count stays until
 *  the new one is in: cleared in between, a returning wallet looked like a new one for a moment. */
export function useCoveredCount(staker: string | null, refreshKey: number, read: (staker: string) => Promise<number>) {
  const [count, setCount] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setCount(null);
    setFailed(false);
  }, [staker]);
  useEffect(() => {
    if (!staker) return;
    let cancelled = false;
    read(staker).then((n) => {
      if (cancelled) return;
      setCount(n);
      setFailed(false);
    }).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [staker, refreshKey, read]);
  return { count, failed };
}

/** A stake that went through but isn't in the pool's answer yet: `settling`, never "no stake". */
export function useJustStaked(staker: string | null, seen: boolean) {
  const [by, setBy] = useState<string | null>(null);
  useEffect(() => {
    if (seen) setBy(null);
  }, [seen]);
  return { settling: !!by && by === staker && !seen, sent: () => setBy(staker) };
}
