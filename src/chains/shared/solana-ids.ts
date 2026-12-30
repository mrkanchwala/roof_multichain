/** Solana's built-in programs and sysvars: one home for every pool and the covered-wallet proof. */
export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111"; // hardcode-ok: Solana built-in program id, same on every cluster
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"; // hardcode-ok: Solana built-in program id, same on every cluster
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"; // hardcode-ok: Solana built-in program id, same on every cluster
export const ATA_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"; // hardcode-ok: Solana built-in program id, same on every cluster
/** CAIP-2 ids WalletConnect names Solana clusters by (genesis-hash prefixes), keyed by wallet-standard chain. */
export const SOLANA_WC_CHAIN: Record<string, string> = {
  "solana:devnet": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", // hardcode-ok: CAIP-2 id of Solana devnet
  "solana:mainnet": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", // hardcode-ok: CAIP-2 id of Solana mainnet
};
export const SYSVAR_INSTRUCTIONS_ID = "Sysvar1nstructions1111111111111111111111111"; // hardcode-ok: Solana built-in sysvar, same on every cluster
export const COMPUTE_BUDGET_ID = "ComputeBudget111111111111111111111111111111"; // hardcode-ok: Solana built-in program id, same on every cluster
export const SYSVAR_CLOCK_ID = "SysvarC1ock11111111111111111111111111111111"; // hardcode-ok: Solana built-in sysvar, same on every cluster
