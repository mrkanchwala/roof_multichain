// What a wallet holds, on any of the three chains. No key code behind it: the Stake box reads it too (walletUsdc.ts).
import type { LocalKind } from "../../../chains/shared/local-wallet";
import { ethereumBalances } from "./ethereum";
import { solanaBalances } from "./solana";
import { stellarBalances } from "./stellar";
import type { FundNet } from "./types";

export function balances(net: FundNet, kind: LocalKind, address: string): Promise<{ coin: bigint; usdc6: bigint }> {
  if (kind === "evm") return ethereumBalances(net.evm, address);
  return kind === "solana" ? solanaBalances(net.solana, address) : stellarBalances(net.stellar, address);
}
