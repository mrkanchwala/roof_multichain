// The main page's way into quick stake (B66). No key code here: the home page may import this (isolation.test.ts).
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import { Q } from "./hq";

/** Does a stake from here make a new staking wallet? Not for a wallet that already covers others (it is a staking
 *  wallet coming back), and not for the new wallet itself. */
export const makesNewWallet = (walletName: string | null, coveredCount: number | null): boolean =>
  walletName !== LOCAL_NAME && !coveredCount;

/** /stake (partner links, and the way back from a phone's wallet app) shows the main page with quick stake open. A
 *  wallet made here and not saved yet opens it too. */
export const opensOnLoad = (pool: string): boolean => window.location.pathname.replace(/\/$/, "") === Q.page.path || !!unsavedWallet(pool);

/** Which address isn't saved yet, for the home page's reminder. The public address only: this file never reads
 *  the words (S3). Blocked storage just means no reminder there. */
const NOTE = "roof-unsaved-wallet:";

export function noteUnsaved(pool: string, address: string | null): void {
  try {
    if (address) localStorage.setItem(NOTE + pool, address);
    else localStorage.removeItem(NOTE + pool);
  } catch {
    // no storage: quick stake still shows its own reminder while it is open
  }
}

export function unsavedWallet(pool: string): string | null {
  try {
    return localStorage.getItem(NOTE + pool);
  } catch {
    return null;
  }
}
