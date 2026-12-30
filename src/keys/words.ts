// The new staking wallet's 12 words and the keys they open (B66). Standard paths, so the same words open the
// same address in the user's own wallet app. Keys live in memory only; vault.ts keeps an encrypted copy.
// Randomness: the browser's own secure generator (the library throws when there is none).
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { HDKey } from "micro-key-producer/slip10.js";
import { mnemonicToAccount } from "viem/accounts";
import type { HDAccount } from "viem/accounts";

/** BIP-39 entropy bits for 12 words. */
const TWELVE_WORDS_BITS = 128;

/** Phantom and Solflare's first account / Varial and LOBSTR's (SEP-5). Ethereum's is viem's default path. */
export const ED25519_PATH = { solana: "m/44'/501'/0'/0'", stellar: "m/44'/148'/0'" } as const;

export const newWords = (): string => generateMnemonic(wordlist, TWELVE_WORDS_BITS);

function checked(words: string): string {
  if (!validateMnemonic(words, wordlist)) throw new Error("STAKING_WALLET_UNREADABLE");
  return words;
}

/** The 32-byte Ed25519 secret for Solana or Stellar. */
export function ed25519Secret(kind: keyof typeof ED25519_PATH, words: string): Uint8Array {
  return HDKey.fromMasterSeed(mnemonicToSeedSync(checked(words))).derive(ED25519_PATH[kind]).privateKey;
}

export const evmAccount = (words: string): HDAccount => mnemonicToAccount(checked(words));

/** What the page shows instead of the words: dots and the last 3 letters. */
export const maskedWords = (words: string, shown = 3): string => `•••••• ${words.slice(-shown)}`;
