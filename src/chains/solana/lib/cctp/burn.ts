// B52 step 3 (A3): an Ethereum or Stellar wallet stakes / backs the Solana pool by burning USDC at home to
// the pool's inbox (mintRecipient = inbox(mode), destinationCaller = the pool's CCTP authority, so only
// this pool can finish it). The relayer then receives and deploys it (relay.ts waitDeposit).
// Every network value is THIS pool's (A1): Sepolia + Stellar testnet for the devnet pool.
import { getAddressEncoder, address } from "@solana/kit";
import { POOL } from "../pool";
import { evmBurn, evmUsdcBalance } from "../../../shared/evm-cctp";
import type { EvmNet, EvmSender } from "../../../shared/evm-cctp";
import { FINALITY_FAST, FINALITY_STANDARD, maxFeeFor } from "../../../shared/cctp-amount";
import { addr, bytes, i128, soroban, u32 } from "../../../shared/soroban";
import type { SorobanSign } from "../../../shared/soroban";
import { stepText } from "../../../shared/local-wallet";
import { fromHex, toHexString } from "../../../shared/poll";
import { authorityAddress, DOMAIN, inboxAddress } from "./addresses";
import type { Mode } from "./addresses";

export const EVM_NET: EvmNet = {
  chainId: POOL.evm.chain_id, rpcs: [POOL.evm.public_rpc, ...POOL.evm.public_rpc_fallbacks], usdc: POOL.evm.usdc,
  tokenMessenger: POOL.evm.token_messenger_v2, messageTransmitter: POOL.evm.message_transmitter_v2,
};
export const STELLAR_NET = soroban({ passphrase: POOL.stellar.passphrase, rpcs: [POOL.stellar.soroban_rpc, ...POOL.stellar.soroban_rpc_fallbacks] });

/** Stellar USDC is a classic asset: 7 decimals. CCTP moves 6, so a Stellar burn is a multiple of 10. */
export const STELLAR_PER_CCTP_UNIT = 10n;
/** How long the Stellar approval stays usable, in ledgers (~80 minutes), same as the proven e2e burn. */
const APPROVAL_LEDGERS = 1_000;

const word = (a: string) => new Uint8Array(getAddressEncoder().encode(address(a)));

/** The inbox (recipient) and authority (caller) as CCTP bytes32. */
async function target(mode: Mode): Promise<{ recipient: Uint8Array; caller: Uint8Array }> {
  const [inbox, authority] = await Promise.all([inboxAddress(mode), authorityAddress()]);
  return { recipient: word(inbox), caller: word(authority) };
}

export const ethereumUsdc = (owner: string): Promise<bigint> => evmUsdcBalance(EVM_NET, owner);

/** approve + depositForBurn on Ethereum, Fast Transfer. `amount6`: 6-decimal USDC. Returns the burn tx. */
export async function burnFromEthereum(sender: EvmSender, amount6: bigint, mode: Mode, onStep?: (m: string) => void): Promise<string> {
  const { recipient, caller } = await target(mode);
  return evmBurn(EVM_NET, sender, {
    amount6, destDomain: DOMAIN.solana, recipient32: `0x${toHexString(recipient)}`, caller32: `0x${toHexString(caller)}`,
    maxFee: maxFeeFor(amount6), finality: FINALITY_FAST,
  }, onStep);
}

/** The connected Stellar wallet, as a burn needs it. */
export type StellarSender = { address: string; sign: SorobanSign };

export async function stellarUsdc(owner: string): Promise<bigint> {
  return BigInt(await STELLAR_NET.readContract<bigint>(POOL.stellar.usdc_sac, "balance", [addr(owner)]));
}

/** approve (skipped when an allowance covers it) + deposit_for_burn on Stellar, as scripts/e2e/
 *  cctp_bridge.py proved it live. `amount6` is 6-decimal USDC; Stellar's own amount is ten times that.
 *  Circle's fee is its minimum for the amount (get_min_fee_amount). Returns the burn tx hash. */
export async function burnFromStellar(sender: StellarSender, amount6: bigint, mode: Mode, onStep?: (m: string) => void): Promise<string> {
  const { recipient, caller } = await target(mode);
  const amount = amount6 * STELLAR_PER_CCTP_UNIT;
  const tmm = POOL.stellarTokenMessenger;
  const sac = POOL.stellar.usdc_sac;
  const maxFee = BigInt(await STELLAR_NET.readContract<bigint>(tmm, "get_min_fee_amount", [addr(sac), i128(amount)], sender.address));
  const allowance = BigInt(await STELLAR_NET.readContract<bigint>(sac, "allowance", [addr(sender.address), addr(tmm)], sender.address));
  const twoSteps = allowance < amount;
  if (twoSteps) {
    onStep?.(stepText(sender.address, "Step 1 of 2: approve USDC in your Stellar wallet."));
    const expiry = (await STELLAR_NET.latestLedger()) + APPROVAL_LEDGERS;
    await STELLAR_NET.invokeContract(sac, "approve", [addr(sender.address), addr(tmm), i128(amount), u32(expiry)], sender.address, sender.sign);
  }
  onStep?.(stepText(sender.address, `Step ${twoSteps ? "2 of 2" : "1 of 1"}: confirm the transfer in your Stellar wallet.`));
  return STELLAR_NET.invokeContract(tmm, "deposit_for_burn", [
    addr(sender.address), i128(amount), u32(DOMAIN.solana), bytes(recipient), addr(sac), bytes(caller), i128(maxFee), u32(FINALITY_STANDARD),
  ], sender.address, sender.sign);
}

/** The last step of a transfer home to Stellar: Circle's forwarder mints the USDC and passes it to the G-address
 *  named in the burn. Anyone may send it, but nobody does it for us (B63: 15 USDC waited a week). */
export const receiveOnStellar = (sender: StellarSender, message: string, attestation: string): Promise<string> =>
  STELLAR_NET.invokeContract(POOL.stellarForwarder, "mint_and_forward", [bytes(fromHex(message)), bytes(fromHex(attestation))],
    sender.address, sender.sign);

/** Whether a transfer home already reached Stellar. */
export async function receivedOnStellar(nonce: string): Promise<boolean> {
  const transmitter = await STELLAR_NET.readContract<string>(POOL.stellarForwarder, "get_message_transmitter", []);
  return STELLAR_NET.readContract<boolean>(String(transmitter), "is_nonce_used", [bytes(fromHex(nonce))]);
}

/** Circle's minimum fee on a Stellar burn, in 6-decimal USDC (rounded up). */
async function stellarFee6(burn6: bigint, from: string): Promise<bigint> {
  const fee = BigInt(await STELLAR_NET.readContract<bigint>(POOL.stellarTokenMessenger, "get_min_fee_amount",
    [addr(POOL.stellar.usdc_sac), i128(burn6 * STELLAR_PER_CCTP_UNIT)], from));
  return (fee + STELLAR_PER_CCTP_UNIT - 1n) / STELLAR_PER_CCTP_UNIT;
}

/** The Stellar burn that lands at least `want6` on Solana after Circle's minimum fee (D4). */
export async function stellarBurnFor(want6: bigint, from: string): Promise<bigint> {
  let burn = want6;
  for (let i = 0; i < 3; i++) {
    const next = want6 + (await stellarFee6(burn, from));
    if (next === burn) break;
    burn = next;
  }
  return burn;
}
