// The connected wallet's USDC, for the Stake box before quick stake opens: the same number quick stake shows.
import { useEffect, useState } from "react";
import type { LocalKind } from "../../chains/shared/local-wallet";
import { POOLS } from "./load";

/** null = not known (not connected, or the read failed): nothing is shown, never a guess. */
export function useWalletUsdc(pool: string, kind: LocalKind | null, address: string | null, refresh: unknown): bigint | null {
  const [has, setHas] = useState<{ of: string; usdc6: bigint } | null>(null);
  useEffect(() => {
    if (!kind || !address) return;
    let live = true;
    Promise.all([POOLS[pool](), import("./fund/balances")])
      .then(([{ quick }, { balances }]) => balances(quick.net, kind, address))
      .then(({ usdc6 }) => live && setHas({ of: address, usdc6 }))
      .catch(() => undefined); // the last number for this wallet stays
    return () => {
      live = false;
    };
  }, [pool, kind, address, refresh]);
  return has && has.of === address ? has.usdc6 : null;
}
