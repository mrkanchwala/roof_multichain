// What quick stake (B66) needs from one pool. Each pool's lib/quick.ts answers it with the code its own panels
// already use, so a quick stake and a normal stake run the same calls.
import type { LocalKind, LocalWallet } from "../../chains/shared/local-wallet";
import type { FundNet } from "./fund/types";

/** The connected wallet to cover: it only pays. */
export type Payer = {
  kind: LocalKind | null;
  address: string | null;
  name: string;
  evmRequest: (method: string, params?: unknown[]) => Promise<unknown>;
  solanaSignTransaction: (tx: Uint8Array) => Promise<Uint8Array>;
  stellarSign: (xdr: string, address: string) => Promise<string>;
  /** Hex, no 0x (Solana signMessage / Ethereum personal_sign). */
  signMessage: (message: string) => Promise<string>;
  /** Signing opens a wallet app and leaves this page (phoneLink.ts). */
  leavesPage?: boolean;
  adopt: (w: LocalWallet) => void;
};

export type StakeRun = {
  amount6: bigint;
  /** A burn that already went out: followed, never repeated. */
  burnTx?: string;
  onBurn: (tx: string) => Promise<unknown>;
  onStep: (m: string) => void;
};

export type QuickPool = {
  id: string;
  /** Where this pool's claim API answers ("" = the site itself). */
  apiBase: string;
  /** The pool's own chain, in words. */
  chain: string;
  /** The staking chain that needs no bridge. */
  native: LocalKind;
  net: FundNet;
  max: number;
  usePayer: () => Payer;
  bounds: () => Promise<{ min6: bigint; max6: bigint; gateDays: number }>;
  /** USDC the new wallet needs so that `amount6` gets staked: Circle's fee on top when it crosses a bridge. */
  toSend: (from: { kind: LocalKind; address: string }, amount6: bigint) => Promise<bigint>;
  isStaked: (kind: LocalKind, address: string) => Promise<boolean>;
  canAdd: (wallet: string) => Promise<boolean>;
  stake: (w: LocalWallet, run: StakeRun) => Promise<void>;
  /** Adds the wallet that funded the stake; true once it is covered. */
  addCovered: (w: LocalWallet, wallet: string) => Promise<boolean>;
  friendly: (e: unknown) => { message: string; cancelled?: boolean };
};
