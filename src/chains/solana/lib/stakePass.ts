// B52 (founder 15 Dec): the stake itself unlocks 30 minutes of adding covered wallets, with no extra
// prompt. A stake tx is public, so the pass is bound to a secret only this page holds: the stake carries
// hex(sha256(secret)) in a Memo instruction, then the page sends the secret (claimApi.passFromStake).
// Kept in memory only (decision 3). Lockstep with the claim API's stake_pass.py `memo_for`.
import { address } from "@solana/kit";
import type { Instruction } from "@solana/kit";
import { POOL } from "./pool";

const SECRET_BYTES = 32;

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** A fresh secret (hex) and the memo text that commits to it. */
export async function newStakeSecret(): Promise<{ secret: string; memo: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
  return { secret: hex(raw), memo: hex(digest) };
}

/** The Memo instruction carrying `memo` (no accounts: nothing else to sign). */
export function memoInstruction(memo: string): Instruction {
  return { programAddress: address(POOL.memoProgram), accounts: [], data: new TextEncoder().encode(memo) };
}
