// The covered wallet's send-to-yourself (B52, 14 Dec). One click in the covered wallet's own confirm, on
// desktop (its extension) and on a phone (the proof page opened inside the wallet's own browser). This is a
// connection of its own: the staking wallet's connection is never touched, so the staker never switches back.

/** Chains a covered wallet can be on (the backend's names). */
export type ProofChain = "solana" | "eth" | "sepolia" | "stellar";

/** What to send: exactly `amount` `asset` from `wallet` to itself, before `expiresAt`. */
export type ProofTarget = {
  chain: ProofChain;
  wallet: string;
  amount: string;
  asset: string;
  /** The check's link code (the proof page, /prove/<code>). */
  code?: string | null;
  expiresAt?: number | null;
};

/** Where each chain's send goes. Each pool page passes its own (mainnet site, devnet Solana pool). */
export type ProofNet = {
  solana: { rpc: string; walletChain: string };
  evmChainId: Record<"eth" | "sepolia", number>;
  /** Absent on a pool page that covers no Stellar wallets (the Solana pool). */
  stellar?: { horizon: string; passphrase: string };
};

/** A wallet this browser has for the covered wallet's chain. */
export type ProofWallet = { id: string; name: string; icon?: string };

/** The wallet is on another account than the covered one: the user switches in the wallet, then clicks again. */
export class WrongAccount extends Error {
  readonly want: string;
  constructor(want: string) {
    super("wrong account");
    this.want = want;
  }
}

export const isEvm = (chain: ProofChain): chain is "eth" | "sepolia" => chain === "eth" || chain === "sepolia";
