// B52 (founder 16 Dec, decision A): the chain is read from the address format, so there is no chain
// picker. 0x… = Ethereum (this pool's Ethereum network: eth on mainnet, sepolia on testnet),
// G…/C…/M… = Stellar, base58 32 bytes = Solana. The backend reads it the same way (covered_add.py).
import { isAddress } from "@solana/kit";
import { StrKey } from "@stellar/stellar-sdk";

export type CoverChain = "eth" | "sepolia" | "solana" | "stellar";
export type EvmKey = "eth" | "sepolia";

/** The chain this address is shaped for, or null. */
export function detectChain(wallet: string, evm: EvmKey): CoverChain | null {
  const w = wallet.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(w)) return evm;
  if (StrKey.isValidEd25519PublicKey(w) || StrKey.isValidContract(w) || StrKey.isValidMed25519PublicKey(w)) return "stellar";
  if (isAddress(w)) return "solana";
  return null;
}

export const CHAIN_NAME: Record<CoverChain, string> = { eth: "Ethereum", sepolia: "Ethereum", solana: "Solana", stellar: "Stellar" };

/** Addresses pasted into the box: one per line (or comma / space separated), trimmed, empty dropped. */
export function splitPasted(text: string): string[] {
  return text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
}
