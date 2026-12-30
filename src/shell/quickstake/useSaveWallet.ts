// "Connect your payout wallet": the user's own wallet app takes over the wallet made here, the same way for every
// wallet, chain and pool. One press: connect, then the one signature is asked by itself. One ask at a time; a newer one wins, and an ask that got no answer can always be repeated.
import { useCallback, useEffect, useRef, useState } from "react";
import { openWalletList } from "../wallet/openList";
import { sayError } from "./errors";
import { Q, T } from "./hq";
import type { QuickPool } from "./pool";
import { sameWallet } from "./same";
import type { Kept } from "./keys";

export type SaveState = { at: "idle" | "waiting" | "silent" | "refused" } | { at: "wrong"; got: string } | { at: "failed"; message: string };

const IDLE: SaveState = { at: "idle" };

/** `sign`: asks the connected wallet to sign and finishes when the signature is right; throws otherwise. */
export function useSaveWallet(pool: QuickPool, kept: Kept | null, unproven: boolean, sign: () => Promise<void>) {
  const [state, setState] = useState<SaveState>(IDLE);
  const turn = useRef(0);
  /** The right wallet just connected: ask for the signature without another press. */
  const goOn = useRef(false);
  const latest = useRef<() => Promise<void>>(async () => undefined);
  const address = kept?.address;

  /** A new ask; what an older one still says is dropped. */
  const begin = useCallback(() => {
    const mine = ++turn.current;
    return (s: SaveState) => { if (mine === turn.current) setState(s); };
  }, []);

  // Another step (or another wallet) starts clean.
  useEffect(() => {
    turn.current++;
    setState(IDLE);
    if (!unproven || !goOn.current) return;
    goOn.current = false;
    void latest.current();
  }, [unproven, address]);

  const at = state.at;
  useEffect(() => {
    if (at !== "waiting") return;
    const t = window.setTimeout(() => setState({ at: "silent" }), Q.save.answer_secs * 1000);
    return () => window.clearTimeout(t);
  }, [at]);

  const connect = () => {
    if (!kept) return;
    const say = begin();
    goOn.current = false;
    setState(IDLE);
    openWalletList({
      kind: kept.kind, only: kept.address,
      heard: (h) => {
        if (h.type === "asked") say({ at: "waiting" });
        else if (h.type === "got" && sameWallet(h.address, kept.address)) goOn.current = true; // `unproven` turns true next
        else if (h.type === "got") say({ at: "wrong", got: h.address });
        else say(h.type === "refused" ? { at: "refused" } : { at: "failed", message: h.message });
      },
    });
  };

  const prove = async () => {
    const say = begin();
    setState({ at: "waiting" });
    try {
      await sign();
      say(IDLE);
    } catch (e) {
      const message = sayError(pool, e);
      say(message === null || message === T.errors.LINK_REFUSED ? { at: "refused" } : { at: "failed", message });
    }
  };

  latest.current = prove;

  return { state, connect, prove };
}
