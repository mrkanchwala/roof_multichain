import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";
import type { xdr } from "@stellar/stellar-sdk";

import { soroban } from "../../shared/soroban";
import { NETWORK_PASSPHRASE, POOL_CONTRACT_ID, SOROBAN_RPC_URLS } from "./network";

// Stage 6 wiring.
//
// Everything here is dormant until POOL_CONTRACT_ID in network.ts is filled in
// after deployment. `isLive()` is the single switch: while it returns false the
// panels keep running on the Stage 1 stubs, and no code path in this file is
// reachable. That keeps one build that works before and after the deploy rather
// than a branch that has to be merged under time pressure on the night.
//
// ONE contract now, not two -- the pivot's forked protection-pool replaces the
// old vault+backstop pair (2026-09-18).
//
// The reads/sends themselves are chains/shared/soroban.ts (B52 step 3, A2), on THIS pool file's network.

const net = soroban({ passphrase: NETWORK_PASSPHRASE, rpcs: SOROBAN_RPC_URLS });

export { addr, bool, bytesn32, hexFromBytes, i128, u32, u64 } from "../../shared/soroban";

export function isLive(): boolean {
  return POOL_CONTRACT_ID !== "";
}

export const poolId = () => POOL_CONTRACT_ID;

/** Reads a contract without signing or submitting anything (a simulation against real ledger state). */
export const readContract = net.readContract;
export const latestLedger = net.latestLedger;

const kitSign = async (txXdr: string, address: string): Promise<string> =>
  (await StellarWalletsKit.signTransaction(txXdr, { networkPassphrase: NETWORK_PASSPHRASE, address })).signedTxXdr;

/** Builds, simulates, signs (connected Stellar wallet) and submits a state-changing call, then waits for it. */
export function invokeContract(contractId: string, method: string, args: xdr.ScVal[], signerAddress: string): Promise<string> {
  return net.invokeContract(contractId, method, args, signerAddress, kitSign);
}
