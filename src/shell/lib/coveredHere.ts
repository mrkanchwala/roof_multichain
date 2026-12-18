import { shortAddr } from "../components/StakeSteps";

// Covered wallets this browser has added, on either pool (each pool keeps its own list per staker in
// localStorage). Used to stop a covered wallet becoming the staking wallet by accident: a wallet extension
// remembers ONE account per site, and the covered wallet's proof send can leave it as that account
// (Rainbow, B52 step 4, 18 Dec). Then a plain "Connect" would sign the user in as the covered wallet.

/** Storage key prefixes, one per pool: `<prefix><staker>`. */
export const COVERED_STORE = { solana: "safu_solana_covered_wallets:", stellar: "safu_covered_wallets:" } as const;

/** True when `address` is a covered wallet some staker added in this browser. */
export function isCoveredHere(address: string, given?: Storage): boolean {
  const want = address.toLowerCase();
  try {
    const store = given ?? globalThis.localStorage;
    if (!store) return false;
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key || !Object.values(COVERED_STORE).some((p) => key.startsWith(p))) continue;
      const rows = JSON.parse(store.getItem(key) ?? "[]") as { wallet?: string }[];
      if (rows.some((r) => r.wallet?.toLowerCase() === want)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/** The refusal shown in the Connect picker (starts "This wallet": both pools pass it through as written). */
export function coveredWalletError(short: string, walletName: string): Error {
  return new Error(`This wallet (${short}) is one of your covered wallets, not your staking wallet. In ${walletName}, pick your staking account, then connect again.`);
}

/** The address, unless it is a covered wallet added in this browser: then the Connect picker says to pick
 *  the staking account in the wallet. Every connect path on both pools goes through this. */
export function notCovered(address: string, wallet: string): string {
  if (isCoveredHere(address)) throw coveredWalletError(shortAddr(address), wallet);
  return address;
}
