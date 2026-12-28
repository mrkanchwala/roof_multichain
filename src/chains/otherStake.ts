// Is this wallet's stake in the OTHER pool? Asked only when it has none here. Read-only, in its own chunk; neither file
// behind it touches the page's wallet setup or network.
import { SITE } from "../shell/lib/site";
import type { LocalKind } from "./shared/local-wallet";

declare const __CHAIN_SOLANA__: boolean;

const HAS: Record<string, () => Promise<(kind: LocalKind, address: string) => Promise<boolean>>> = {
  stellar: () => import("./stellar/lib/hasStake").then((m) => m.hasStake),
  ...(__CHAIN_SOLANA__ ? { solana: () => import("./solana/lib/hasStake").then((m) => m.hasStake) } : {}),
};

/** The id of another pool that holds this wallet's stake, or null. */
export async function otherPoolWithStake(here: string, kind: LocalKind, address: string): Promise<string | null> {
  for (const id of SITE.chains.enabled) {
    if (id !== here && HAS[id] && (await (await HAS[id]())(kind, address))) return id;
  }
  return null;
}
