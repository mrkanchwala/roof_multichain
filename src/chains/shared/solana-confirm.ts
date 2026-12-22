// Waiting for a Solana transaction the wallet already sent, ONE copy for every pool (B42).
import { look, sleep } from "./poll";

type Status = { confirmationStatus: string | null; err: unknown } | null;
/** The part of a Solana RPC this needs; the signature type is the caller's own. */
type StatusRpc<S> = { getSignatureStatuses(sigs: readonly S[]): { send(): Promise<{ value: readonly Status[] }> } };

const TRIES = 60;
const CONFIRMED = new Set(["confirmed", "finalized"]);

/** Returns the signature once the cluster confirms it. Throws `failed` if it failed on chain, `slow` if it
 *  isn't seen in time. */
export async function confirmSolana<S>(rpc: StatusRpc<S>, sig: S, say: { failed: string; slow: string }, everyMs = 2000): Promise<S> {
  for (let i = 0; i < TRIES; i++) {
    const s = (await look(() => rpc.getSignatureStatuses([sig]).send()))?.value[0];
    if (s && CONFIRMED.has(s.confirmationStatus ?? "")) {
      if (s.err) throw new Error(say.failed);
      return sig;
    }
    await sleep(everyMs);
  }
  throw new Error(say.slow);
}
