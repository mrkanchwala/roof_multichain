// The connected wallet's USDC and fee money, for the Stake box before quick stake opens: the same numbers quick stake shows.
import { useEffect, useState } from "react";
import type { LocalKind } from "../../chains/shared/local-wallet";
import type { Purse } from "./fund/types";
import { POOLS } from "./load";

/** null = not known (not connected, or the read failed): nothing is shown, never a guess. */
export function useWalletPurse(pool: string, kind: LocalKind | null, address: string | null, refresh: unknown): Purse | null {
  const [has, setHas] = useState<{ of: string; purse: Purse } | null>(null);
  useEffect(() => {
    if (!kind || !address) return;
    let live = true;
    Promise.all([POOLS[pool](), import("./fund/purse")])
      .then(([{ quick }, { purse }]) => purse(quick.net, kind, address))
      .then((p) => live && setHas({ of: address, purse: p }))
      .catch(() => undefined); // the last number for this wallet stays
    return () => {
      live = false;
    };
  }, [pool, kind, address, refresh]);
  return has && has.of === address ? has.purse : null;
}
