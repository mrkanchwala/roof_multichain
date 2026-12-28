// The send that moves the stake, plus fee money, from the wallet being covered to the new staking wallet (B66).
// It must be the new wallet's first funding and come from the covered wallet: that is the ownership proof (B57).
import type { EvmNet } from "../../../chains/shared/evm-cctp";

/** One pool's networks for the funding send. Always the POOL's own (A1), never picked here. */
export type FundNet = {
  evm: EvmNet;
  solana: { rpc: string; usdcMint: string; walletChain: string };
  stellar: { horizon: string; passphrase: string; usdcIssuer: string };
};

export type FundOrder = {
  from: string;
  to: string;
  /** USDC to send, 6 decimals, any bridge fee included. */
  usdc6: bigint;
  /** Fee money in the chain's own coin units (lamports, stroops, wei). */
  fee: bigint;
};

/** What the paying wallet holds and what it must hold. */
export type Purse = { usdc6: bigint; coin: bigint; coinNeeded: bigint; fee: bigint };
