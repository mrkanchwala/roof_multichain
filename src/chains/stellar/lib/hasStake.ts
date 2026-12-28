import type { LocalKind } from "../../shared/local-wallet";
import { roofAccountFor } from "./crosschain";
import { readMyStake } from "./reads";

/** Does this wallet have a live stake in the Stellar pool? */
export async function hasStake(kind: LocalKind, address: string): Promise<boolean> {
  const staker = kind === "stellar" ? address : await roofAccountFor(kind, address, "stake");
  return (await readMyStake(null, staker)) !== null;
}
