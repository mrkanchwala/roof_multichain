// What the paying wallet holds and what it must hold. No key code behind it: the Stake box reads it too (walletUsdc.ts).
import type { LocalKind } from "../../../chains/shared/local-wallet";
import { units } from "../amounts";
import { Q } from "../hq";
import { balances } from "./balances";
import { ethereumFees } from "./ethereum";
import type { FundNet, Purse } from "./types";

const COIN_DECIMALS = { solana: 9, stellar: 7 } as const;

/** The fee money sent along, and what the paying wallet must keep for its own fee. */
export async function fees(net: FundNet, kind: LocalKind): Promise<{ fee: bigint; keep: bigint }> {
  if (kind === "evm") return ethereumFees(net.evm);
  const [fee, keep] = kind === "solana" ? [Q.fees.solana_sol, Q.fees.keep_solana_sol] : [Q.fees.stellar_xlm, Q.fees.keep_stellar_xlm];
  return { fee: units(fee, COIN_DECIMALS[kind]), keep: units(keep, COIN_DECIMALS[kind]) };
}

export async function purse(net: FundNet, kind: LocalKind, address: string): Promise<Purse> {
  const [has, f] = await Promise.all([balances(net, kind, address), fees(net, kind)]);
  return { ...has, fee: f.fee, coinNeeded: f.fee + f.keep };
}
