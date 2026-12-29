// Whether the user's wallet is asking right now. The page says "approve" only then: while a send confirms, or before
// the first question, there is nothing to approve (Ethereum test, 29 Dec).
import type { Payer } from "./pool";

/** `n`: which approval this is, from 1. `open`: the wallet hasn't answered it yet. */
export type Ask = { n: number; open: boolean };

/** The same wallet, telling `on` about every approval it asks for. `done`: approvals given in an earlier try. */
export function tellAsks(payer: Payer, done: number, on: (a: Ask) => void): Payer {
  let n = done;
  const during = async <V,>(job: () => Promise<V>): Promise<V> => {
    n += 1;
    on({ n, open: true });
    try {
      return await job();
    } finally {
      on({ n, open: false });
    }
  };
  return {
    ...payer,
    evmRequest: (method, params) => (method === "eth_sendTransaction" ? during(() => payer.evmRequest(method, params)) : payer.evmRequest(method, params)),
    solanaSignTransaction: (tx) => during(() => payer.solanaSignTransaction(tx)),
    stellarSign: (xdr, address) => during(() => payer.stellarSign(xdr, address)),
  };
}
