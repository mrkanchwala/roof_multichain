import { parseUnits } from "viem";
import type { ProofChain } from "./types";

/** Decimals of each chain's native asset (the backend's amounts are in these). */
const DECIMALS: Record<ProofChain, number> = { solana: 9, eth: 18, sepolia: 18, stellar: 7 };

/** The shown amount ("0.004821") in base units (lamports / wei / stroops). Exact, no float. */
export function baseUnits(chain: ProofChain, amount: string): bigint {
  return parseUnits(amount, DECIMALS[chain]);
}
