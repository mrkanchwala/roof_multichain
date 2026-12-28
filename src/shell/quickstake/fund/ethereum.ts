// Ethereum has no batch every wallet supports, so funding is two sends: ETH first (it must be the new wallet's
// first funding: ownership proof), then USDC.
import { encodeFunctionData, parseAbi } from "viem";
import type { Hex } from "viem";
import { evmClientFor, evmSend, evmUsdcBalance } from "../../../chains/shared/evm-cctp";
import type { EvmNet, EvmSender } from "../../../chains/shared/evm-cctp";
import { Q } from "../hq";
import type { FundOrder } from "./types";

const ERC20 = parseAbi(["function transfer(address to, uint256 amount) returns (bool)"]);

export async function ethereumBalances(net: EvmNet, owner: string): Promise<{ coin: bigint; usdc6: bigint }> {
  const [coin, usdc6] = await Promise.all([evmClientFor(net).getBalance({ address: owner as Hex }), evmUsdcBalance(net, owner)]);
  return { coin, usdc6 };
}

/** A send of this wallet is still on its way: sending again now could pay twice. */
export async function hasPending(net: EvmNet, owner: string): Promise<boolean> {
  const count = (blockTag: "pending" | "latest") => evmClientFor(net).getTransactionCount({ address: owner as Hex, blockTag });
  const [pending, mined] = await Promise.all([count("pending"), count("latest")]);
  return pending > mined;
}

/** ETH for the new wallet's own transactions, and for the two funding sends, at the live gas price. */
export async function ethereumFees(net: EvmNet): Promise<{ fee: bigint; keep: bigint }> {
  const { maxFeePerGas } = await evmClientFor(net).estimateFeesPerGas();
  return {
    fee: (maxFeePerGas * BigInt(Q.fees.evm_gas) * BigInt(Q.fees.evm_margin_pct)) / 100n,
    keep: maxFeePerGas * BigInt(Q.fees.evm_send_gas),
  };
}

export async function sendEth(net: EvmNet, sender: EvmSender, o: FundOrder): Promise<Hex> {
  return evmSend(net, sender, o.to, "0x", o.fee);
}

export async function sendEthUsdc(net: EvmNet, sender: EvmSender, o: FundOrder): Promise<Hex> {
  return evmSend(net, sender, net.usdc, encodeFunctionData({ abi: ERC20, functionName: "transfer", args: [o.to as Hex, o.usdc6] }));
}
