// Circle CCTP v2 on Ethereum, ONE copy for every pool (B52 step 3, A2). Moved from the Stellar page's
// crosschain.ts: same calls, same messages. The network is an ARGUMENT, never imported (A1): the Stellar
// pool passes its pool file's Ethereum (mainnet in production), the Solana devnet pool passes Sepolia.
// A pool that imported another pool's network could burn real mainnet USDC towards a test pool.

import { createPublicClient, encodeFunctionData, fallback, http, parseAbi } from "viem";
import type { PublicClient } from "viem";
import { mainnet, sepolia } from "viem/chains";
import { nextPoll } from "./poll";
import { SITE } from "../../shell/lib/site";
import { feeText } from "../../shell/quickstake/amounts";
import { stepText } from "./local-wallet";

type Hex = `0x${string}`;

/** One pool's Ethereum side: chain, RPCs (primary first) and Circle's contracts there. */
export type EvmNet = { chainId: number; rpcs: string[]; usdc: Hex; tokenMessenger: Hex; messageTransmitter: Hex };

/** The connected wallet, as far as sending goes: its address and a raw EIP-1193 request. */
export type EvmSender = { address: string; request: (method: string, params?: unknown[]) => Promise<unknown> };

/** What a burn sends: amount (6 decimals), where to, who receives, who may finish it, fee cap, finality. */
export type EvmBurn = {
  amount6: bigint; destDomain: number; recipient32: Hex; caller32: Hex; maxFee: bigint; finality: number;
};

const ERC20 = parseAbi(["function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)"]);
const MESSENGER = parseAbi([
  "function depositForBurn(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold)",
]);
const TRANSMITTER = parseAbi([
  "function receiveMessage(bytes message, bytes attestation) returns (bool)",
  "function usedNonces(bytes32 nonce) view returns (uint256)",
]);

const KNOWN_CHAINS = [mainnet, sepolia];
const clients = new Map<number, PublicClient>();

/** One read client per chain id. Only Ethereum mainnet and Sepolia are known: anything else is refused. */
export function evmClientFor(net: EvmNet): PublicClient {
  const hit = clients.get(net.chainId);
  if (hit) return hit;
  const chain = KNOWN_CHAINS.find((c) => c.id === net.chainId);
  if (!chain) throw new Error(`Unknown Ethereum chain ${net.chainId}.`);
  const c = createPublicClient({ chain, transport: fallback(net.rpcs.map((u) => http(u))) }) as PublicClient;
  clients.set(net.chainId, c);
  return c;
}

export async function evmUsdcBalance(net: EvmNet, owner: string): Promise<bigint> {
  return evmClientFor(net).readContract({ address: net.usdc, abi: ERC20, functionName: "balanceOf", args: [owner as Hex] });
}

async function waitReceipt(net: EvmNet, hash: Hex) {
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    const r = await evmClientFor(net).getTransactionReceipt({ hash }).catch(() => null);
    if (r) return r;
    await nextPoll(4000);
  }
  throw new Error("Your Ethereum transaction is taking too long. Check your wallet, then try again.");
}

export async function evmSend(net: EvmNet, sender: EvmSender, to: string, data: Hex, value?: bigint): Promise<Hex> {
  const tx = { from: sender.address, to, data, ...(value === undefined ? {} : { value: `0x${value.toString(16)}` }) };
  const hash = (await sender.request("eth_sendTransaction", [tx])) as Hex;
  const receipt = await waitReceipt(net, hash);
  if (receipt.status !== "success") throw new Error("Your Ethereum transaction failed. Check you have enough ETH for the fee, then try again.");
  return hash;
}

const WALLET_HINT = "then come back to this page. Connected by QR code? Open the wallet app on your phone.";

/** approve (skipped when an allowance already covers it, e.g. a retry) + depositForBurn. */
export async function evmBurn(net: EvmNet, sender: EvmSender, b: EvmBurn, onStep: (msg: string) => void = () => {}): Promise<Hex> {
  const allowance = await evmClientFor(net).readContract({ address: net.usdc, abi: ERC20,
    functionName: "allowance", args: [sender.address as Hex, net.tokenMessenger] });
  if (allowance < b.amount6) {
    onStep(stepText(sender.address, `Step 1 of 2: approve USDC in your wallet, ${WALLET_HINT}`));
    await evmSend(net, sender, net.usdc, encodeFunctionData({
      abi: ERC20, functionName: "approve", args: [net.tokenMessenger, b.amount6] }));
  }
  onStep(stepText(sender.address, `Step ${allowance < b.amount6 ? "2 of 2" : "1 of 1"}: confirm the transfer in your wallet, ${WALLET_HINT}`));
  return evmSend(net, sender, net.tokenMessenger, encodeFunctionData({
    abi: MESSENGER, functionName: "depositForBurn",
    args: [b.amount6, b.destDomain, b.recipient32, net.usdc, b.caller32, b.maxFee, b.finality],
  }));
}

const ETH_DECIMALS = 18;

/** The most ETH receiving one transfer may cost right now, and what the wallet has; null when it can't be read. */
export async function ethToReceive(net: EvmNet, owner: string): Promise<{ need: bigint; has: bigint } | null> {
  const c = evmClientFor(net);
  const read = await Promise.all([c.getBalance({ address: owner as Hex }), c.estimateFeesPerGas()]).catch(() => null);
  return read && { has: read[0], need: read[1].maxFeePerGas * BigInt(SITE.ethereum.receive_gas) };
}

/** Stops a transfer home BEFORE the money leaves the pool when the wallet can't pay to receive it (B66, 28 Dec: a
 *  wallet ran out of ETH and its payouts left the pool without arriving). A failed read never blocks: the wallet
 *  still checks its own fee. */
export async function needEthToReceive(net: EvmNet, owner: string): Promise<void> {
  const eth = await ethToReceive(net, owner);
  if (!eth || eth.has >= eth.need) return;
  throw new Error(`Your wallet needs about ${feeText(eth.need, ETH_DECIMALS)} ETH for the network fee to receive this. Nothing was sent. Add ETH to ${owner} on Ethereum, then try again.`);
}

/** Circle's id of one transfer, from its v2 message header: each can be received once. */
export const messageNonce = (message: string): Hex => `0x${message.replace(/^0x/, "").slice(12 * 2, 44 * 2)}`;

const WORD = 32;
/** Circle's burn message: the v2 header, then version, token, recipient, amount, sender, fee cap, fee taken. */
const BODY_AT = 148;
const AMOUNT_AT = BODY_AT + 4 + 2 * WORD;
const FEE_AT = AMOUNT_AT + 3 * WORD;

/** USDC (6 decimals on every chain) that arrives from one transfer: the amount less Circle's fee; null = not readable. */
export function messageUsdc(message: string): bigint | null {
  const hex = message.replace(/^0x/, "");
  const word = (at: number) => hex.slice(at * 2, (at + WORD) * 2);
  if (!/^[0-9a-f]+$/i.test(hex) || word(FEE_AT).length < WORD * 2) return null;
  const arrives = BigInt(`0x${word(AMOUNT_AT)}`) - BigInt(`0x${word(FEE_AT)}`);
  return arrives > 0n ? arrives : null;
}

/** Whether a transfer home already reached Ethereum. */
export const evmReceived = async (net: EvmNet, message: string): Promise<boolean> =>
  (await evmClientFor(net).readContract({
    address: net.messageTransmitter, abi: TRANSMITTER, functionName: "usedNonces", args: [messageNonce(message)] })) !== 0n;

/** Finish a transfer home on Ethereum in the connected wallet (it pays the gas). */
export async function evmReceive(net: EvmNet, sender: EvmSender, message: string, attestation: string): Promise<string> {
  if (await evmReceived(net, message)) return "Done. Your USDC was already delivered to your wallet.";
  return evmSend(net, sender, net.messageTransmitter, encodeFunctionData({
    abi: TRANSMITTER, functionName: "receiveMessage", args: [message as Hex, attestation as Hex] }));
}
