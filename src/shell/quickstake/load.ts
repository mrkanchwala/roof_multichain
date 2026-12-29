// Loads the key code (S3) and the pool's part of quick stake, only when a stake starts. The main page may import this:
// everything behind it is its own chunk (isolation.test.ts).
import type { ComponentType } from "react";
import type { QuickStakeProps } from "./QuickStake";

declare const __CHAIN_SOLANA__: boolean;

export const POOLS: Record<string, () => Promise<{ quick: QuickStakeProps["pool"] }>> = {
  stellar: () => import("../../chains/stellar/lib/quick"),
  ...(__CHAIN_SOLANA__ ? { solana: () => import("../../chains/solana/lib/quick") } : {}),
};

export interface Loaded {
  View: ComponentType<QuickStakeProps>;
  pool: QuickStakeProps["pool"];
  back: QuickStakeProps["back"];
}

export async function loadQuick(id: string): Promise<Loaded> {
  const [{ QuickStake }, { quick }, { readReturn }] = await Promise.all([import("./QuickStake"), POOLS[id](), import("./phoneLink")]);
  const { search, pathname } = window.location;
  const back = readReturn(search);
  if (back) {
    // The wallet's answer leaves the address bar at once: it has been read.
    const old = new URLSearchParams(search);
    history.replaceState(null, "", `${pathname}?${new URLSearchParams({ chain: old.get("chain") ?? "", amount: old.get("amount") ?? "" })}`);
  }
  return { View: QuickStake, pool: quick, back };
}
