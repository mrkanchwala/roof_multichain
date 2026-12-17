// B52 step 3 (A3 + A6): the connected wallet as the panels see it. A Solana wallet is its own staker; an
// Ethereum or Stellar wallet stakes as a PDA identity (one for staking, one for backing). Panels read with
// `stakeKey` / `backKey` and dispatch actions by `kind` (direct send vs relay), never assuming the
// connected address is the staker.
import { ownerAccounts } from "./addresses";
import type { HomeKind, OwnerAccounts } from "./addresses";

export type WalletKind = "solana" | HomeKind;

export type Owner =
  | { kind: "solana"; address: string; stakeKey: string; backKey: string }
  | { kind: HomeKind; address: string; stakeKey: string; backKey: string; stake: OwnerAccounts; back: OwnerAccounts };

export async function ownerFor(kind: WalletKind, address: string): Promise<Owner> {
  if (kind === "solana") return { kind, address, stakeKey: address, backKey: address };
  const [stake, back] = await Promise.all([ownerAccounts(kind, address, "stake"), ownerAccounts(kind, address, "back")]);
  return { kind, address, stakeKey: stake.identity, backKey: back.identity, stake, back };
}
