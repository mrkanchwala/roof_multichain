// What roof.money may ask of the key page (its own address, keys.roof.money), and what comes back. Types and names only:
// both sides import this file, so no key code may ever live here. There is no request that returns the words or a key.
import type { Hex } from "viem";
import type { LocalKind } from "../chains/shared/local-wallet";

/** How far the money is. `funding`: a send was started; `funded`: it arrived; `staked`; `added`: 1/3 covered. */
export const STAGES = ["made", "funding", "funded", "staked", "added"] as const;
export type Stage = (typeof STAGES)[number];

export type Kept = {
  /** One unfinished wallet per pool. */
  pool: string;
  kind: LocalKind;
  address: string;
  /** The wallet that funds it and becomes the first covered wallet. */
  covered: string;
  /** What the user typed, 6-decimal USDC (string: bigint does not survive every store). */
  amount6: string;
  stage: Stage;
  backedUp: boolean;
  /** Solana: when the signed send went out. It can still land for a while, so it is not sent again before that. */
  sentAt?: number;
  /** Ethereum: the ETH send that already landed. */
  feeTx?: string;
  /** A bridged stake whose burn went out: the bridge is followed from here, never burned twice. */
  burnTx?: string;
  updatedAt: number;
};

/** The only facts the main page may write. `backedUp` is not one: only a checked signature sets it. */
export type Progress = Partial<Pick<Kept, "stage" | "sentAt" | "feeTx" | "burnTx">>;

export type EvmCall = {
  chainId: number; nonce: number; gas: bigint; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint; to: Hex; data?: Hex; value: bigint;
};
export type ToSign =
  | { what: "message"; bytes: Uint8Array }
  | { what: "solana"; tx: Uint8Array }
  | { what: "stellar"; xdr: string; passphrase: string }
  | { what: "evm"; tx: EvmCall };

type One = { pool: string; address: string };
export type Ops = {
  make: { ask: Pick<Kept, "pool" | "kind" | "covered" | "amount6">; got: Kept };
  kept: { ask: { pool: string }; got: Kept | null };
  current: { ask: One; got: Kept };
  update: { ask: One & { to: Progress }; got: Kept };
  /** Are its words still here? */
  holds: { ask: One; got: boolean };
  /** Message: hex, no 0x. Solana: the signed bytes. Stellar: XDR. Ethereum: the raw signed transaction. */
  sign: { ask: One & { sign: ToSign }; got: string | Uint8Array };
  /** What the user's own wallet app must sign before the words are deleted. */
  challenge: { ask: One & { passphrase: string }; got: string };
  /** That signature (hex, or the signed XDR). Right: the words are deleted. */
  prove: { ask: One & { answer: string }; got: Kept };
  /** A wallet made before the key page existed moves in, once (moveOld.ts). */
  move: { ask: { kept: Kept; words: string }; got: Kept };
};
export type Op = keyof Ops;

export const HELLO = "roof-keys-hello/v1";
export const COPIED = "roof-keys-copied/v1";
export type Request = { id: number; op: Op; ask: unknown };
export type Reply = { id: number; ok: true; got: unknown } | { id: number; ok: false; code: string };
