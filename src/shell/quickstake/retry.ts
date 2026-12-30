// A network is many machines, and one of them can be a few seconds behind: money that just arrived, or an approval that
// was just mined, isn't there yet when the next step asks (B66 final run: two Ethereum stakes stopped half way).
import { sleep } from "../../chains/shared/poll";
import { Q } from "./hq";

/** Runs `fn` again after a short wait while it fails for a reason `behind` accepts. Only for work that sent nothing. */
export async function whileBehind<T>(fn: () => Promise<T>, behind: (e: unknown) => boolean): Promise<T> {
  for (let left = Q.lag.tries - 1; ; left--) {
    try {
      return await fn();
    } catch (e) {
      if (left <= 0 || !behind(e)) throw e;
      await sleep(Q.lag.poll_secs * 1000);
    }
  }
}
