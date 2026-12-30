// What the page says while a deposit is on its way. The server says who it waits for (relay_core.py mint_reply), so
// Circle is never named when it is our own server that is late (29 Dec).
import { T } from "../quickstake/hq";

export type MintReply = { status: string; attested?: boolean; delayed?: boolean };

/** `null`: the server didn't answer this time. */
export function depositWait(r: MintReply | null): string {
  if (!r) return T.bridge.unknown;
  if (r.delayed) return T.bridge.delayed;
  return r.attested ? T.bridge.crossed : T.bridge.circle;
}

/** After the page stops waiting. Both start with words the error tables pass on as written. */
export const LATE = { circle: T.bridge.late_circle, pool: T.bridge.late_pool };
