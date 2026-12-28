// The Solana pool's file (config/solana.<cluster>.json) and the deployed program's IDL
// (config/solana.idl.json, pinned; the claim API reads the same file), both baked in at build time by vite.config.ts, only when
// hq/site.toml enables Solana. Read network values and rule numbers from here, never hard-code them.
declare const __SOL_POOL__: PoolConfig;
declare const __SOL_IDL__: Idl;

export interface PoolConfig {
  cluster: "localnet" | "devnet";
  rpcUrl: string;
  /** Same-origin chain-read path on the deployed site (the claim API relays it); unset = rpcUrl. */
  siteRpcPath?: string;
  /** Same-origin prefix of this pool's claim API on the one site: hq/site.toml [chains.solana] api_base,
   *  added at build time by vite.config.ts (nginx routes it to the Solana pool's backend). */
  apiBase: string;
  /** Explorer origin for transaction links: hq/site.toml [chains.solana] explorer (vite.config.ts). */
  explorer: string;
  /** The pool's USDC (unset on localnet). */
  usdcMint: string;
  computeUnitLimit: number;
  /** Highest priority fee a transaction pays, micro-lamports per compute unit. */
  maxComputeUnitPrice: number;
  /** SPL Memo v2: the stake carries the page's sign-in memo (B52 stake pass, lib/stakePass.ts). */
  memoProgram: string;
  /** Stellar wallets on this pool (covered-wallet proof sends, and B52 step 3 stakes from a Stellar wallet):
   *  the Stellar pool file of the same kind of network (testnet for devnet), added by vite.config.ts. */
  stellar: { label: string; short: string; horizon: string; passphrase: string; soroban_rpc: string; soroban_rpc_fallbacks: string[];
    usdc_sac: string; usdc_issuer: string; explorer_tx: string };
  /** Circle's TokenMessengerMinterV2 on Stellar for this cluster: where a Stellar wallet burns to stake here. */
  stellarTokenMessenger: string;
  /** Circle's CctpForwarder on Stellar: delivers a Solana -> Stellar transfer home to the G-address. */
  stellarForwarder: string;
  /** Ethereum wallets on this pool (B52 step 3): same source as `stellar` (Sepolia for devnet). */
  evm: { chain_key: string; label: string; short: string; chain_id: number; public_rpc: string;
    public_rpc_fallbacks: string[]; usdc: `0x${string}`; token_messenger_v2: `0x${string}`;
    message_transmitter_v2: `0x${string}`; explorer_tx: string };
  /** Circle's CCTP domain numbers (same source). */
  cctpDomains: { evm: number; solana: number; stellar: number };
}

export type IdlType =
  | string
  | { array: [IdlType, number] }
  | { option: IdlType }
  | { vec: IdlType }
  | { defined: { name: string } };
export type IdlField = { name: string; type: IdlType };
export type IdlSeed = { kind: "const"; value: number[] } | { kind: "account" | "arg"; path: string };
export type IdlAccountItem = {
  name: string;
  writable?: boolean;
  signer?: boolean;
  address?: string;
  optional?: boolean;
  pda?: { seeds: IdlSeed[]; program?: unknown };
  accounts?: IdlAccountItem[];
};
export interface Idl {
  address: string;
  constants: { name: string; type: string; value: string }[];
  instructions: { name: string; discriminator: number[]; args: IdlField[]; accounts: IdlAccountItem[]; returns?: IdlType }[];
  accounts: { name: string; discriminator: number[] }[];
  types: { name: string; type: { kind: "struct"; fields: IdlField[] } | { kind: "enum"; variants: { name: string }[] } }[];
  errors?: { code: number; name: string; msg?: string }[];
}

export const POOL: PoolConfig = __SOL_POOL__;
export const IDL: Idl = __SOL_IDL__;
export const PROGRAM_ID = IDL.address;

/** The wallet-standard chain the wallet signs for. */
export const WALLET_CHAIN = `solana:${POOL.cluster}` as const;

function rawConstant(name: string): { type: string; value: string } {
  const c = IDL.constants.find((x) => x.name === name);
  if (!c) throw new Error(`IDL has no constant ${name}`);
  return c;
}

/** An integer rule number from the IDL (u8..u128, i64). */
export function num(name: string): bigint {
  return BigInt(rawConstant(name).value.replace(/_/g, ""));
}

/** A live pool setting (cooldown, stake bounds, pool cap, ...): `name` is the IDL constant without
 *  its `SETTING_` prefix. Settings change through the program's timelock, so never use a constant. */
export function setting(pool: { settings: bigint[] }, name: string): bigint {
  return pool.settings[Number(num(`SETTING_${name}`))];
}

/** A pubkey constant from the IDL (Kamino's program id and null key). */
export function pubkey(name: string): string {
  return rawConstant(name).value;
}

/** A byte-string constant from the IDL (PDA seeds, the approval domain). */
export function bytes(name: string): Uint8Array {
  return new Uint8Array(JSON.parse(rawConstant(name).value) as number[]);
}

export function explorerTx(sig: string): string {
  const q = POOL.cluster === "localnet" ? `cluster=custom&customUrl=${encodeURIComponent(POOL.rpcUrl)}` : `cluster=${POOL.cluster}`;
  return `${POOL.explorer}/tx/${sig}?${q}`;
}
