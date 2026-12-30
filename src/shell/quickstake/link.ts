// The main page's way into quick stake (B66). No key code here: the home page may import this (isolation.test.ts).
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import { inUsersApp } from "../../keys/protocol";
import type { Kept } from "../../keys/protocol";
import { Q } from "./hq";

/** Does a stake from here make a new staking wallet? Not for a wallet that covers others or has staked in this pool
 *  before (it is a staking wallet coming back, also when its cover was never finished), and not for the new wallet itself. */
export const makesNewWallet = (walletName: string | null, coveredCount: number | null, stakedBefore: boolean): boolean =>
  walletName !== LOCAL_NAME && !coveredCount && !stakedBefore;

/** /stake (partner links, and the way back from a phone's wallet app) shows the main page with quick stake open. A
 *  wallet made here that isn't finished with opens it too. */
export const opensOnLoad = (pool: string): boolean => window.location.pathname.replace(/\/$/, "") === Q.page.path || !!walletNote(pool);

/** Which wallet made here isn't finished with, for the home page. The public address only: this file never reads the
 *  words (S3). Blocked storage just means no reminder there. */
const NOTE = "roof-unsaved-wallet:";

/** `unsaved`: only this browser holds it. `unfinished`: the user's app has it, the stake isn't in. `quiet`: nothing to
 *  say, but quick stake has work left (the check of the address, adding the covered wallet, deleting our copy). */
export type Note = { address: string; say: "unsaved" | "unfinished" | "quiet" };

/** What the home page is told about `k`; null once nothing is left to do. */
export function noteFor(k: Kept): Note | null {
  if (k.backedUp) return null;
  const { address, stage } = k;
  if (stage === "made") return { address, say: "quiet" };
  if (!k.imported) return { address, say: "unsaved" };
  return { address, say: inUsersApp(k) ? "quiet" : "unfinished" };
}

export function noteWallet(pool: string, note: Note | null): void {
  try {
    if (note) localStorage.setItem(NOTE + pool, `${note.address}|${note.say}`);
    else localStorage.removeItem(NOTE + pool);
  } catch {
    // no storage: quick stake still shows its own reminder while it is open
  }
}

export function walletNote(pool: string): Note | null {
  try {
    const [address, say = "unsaved"] = (localStorage.getItem(NOTE + pool) ?? "").split("|"); // the older site wrote the address alone
    return address ? { address, say: say as Note["say"] } : null;
  } catch {
    return null;
  }
}
