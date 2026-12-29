// The wallet app answers for another account than the one this page is connected with, e.g. after the user opened the
// new payout wallet there to read its address (29 Dec 2026). ONE sentence for every chain. It starts with "Your ", so
// both pools' error tables show it as it is.
import { shortAddr } from "../../shell/lib/shortAddr";

export const otherAccount = (address: string): Error =>
  new Error(`Your wallet app is on another wallet. Switch it back to ${shortAddr(address)}, then try again.`);
