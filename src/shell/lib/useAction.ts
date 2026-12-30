// One button's action: running, failed, done. ONE copy for every pool; each pool's client.tsx passes its wallet.
import { useCallback, useEffect, useRef, useState } from "react";

export type ActionState<T> = {
  isRunning: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: unknown;
  data: T | null;
  dispatch: () => void;
  reset: () => void;
};

type Outcome<T> = { of: string | null; ok: true; data: T } | { of: string | null; ok: false; error: unknown };

/** `address`: the connected wallet. What an action answered belongs to the wallet it ran for: once another wallet is
 *  connected it is dropped, never shown as that wallet's own (30 Dec). A wallet that is only gone keeps its answer: a
 *  phone's browser loses the connection for a moment. */
export function useActionFor<T>(address: string | null, fn: (signal: AbortSignal) => Promise<T>): ActionState<T> {
  const [isRunning, setIsRunning] = useState(false);
  const [outcome, setOutcome] = useState<Outcome<T> | null>(null);
  const reset = useCallback(() => setOutcome(null), []);
  const now = useRef(address);
  now.current = address;

  const dispatch = useCallback(() => {
    const of = now.current;
    setIsRunning(true);
    setOutcome(null);
    fn(new AbortController().signal)
      .then((data) => setOutcome({ of, ok: true, data }))
      .catch((error: unknown) => setOutcome({ of, ok: false, error }))
      .finally(() => setIsRunning(false));
  }, [fn]);

  const others = !!outcome?.of && !!address && outcome.of !== address;
  useEffect(() => { if (others) setOutcome(null); }, [others]);
  const mine = others ? null : outcome;
  return {
    isRunning, isError: mine?.ok === false, isSuccess: mine?.ok === true,
    error: mine?.ok === false ? mine.error : null, data: mine?.ok ? mine.data : null, dispatch, reset,
  };
}
