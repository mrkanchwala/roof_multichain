import type { LocalKind } from "../../shared/local-wallet";
import { ownerFor } from "./cctp/owner";
import { readMyStake, readPoolWithClock } from "./reads";

/** Does this wallet have a live stake in the Solana pool? */
export async function hasStake(kind: LocalKind, address: string): Promise<boolean> {
  const { value: pool } = await readPoolWithClock();
  if (!pool) return false;
  const stake = await readMyStake(pool, (await ownerFor(kind, address)).stakeKey);
  return !!stake && !stake.forfeited;
}
