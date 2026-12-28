import { useEffect, useState } from "react";
import { Q } from "./hq";

/** What `read` answers, asked again every few seconds until it does. `failed`: say so meanwhile, never a dead button.
 *  `read` must be the same function until what it reads changes. */
export function useUntilRead<V>(read: () => Promise<V>): { value: V | null; failed: boolean } {
  const [state, setState] = useState<{ value: V | null; failed: boolean }>({ value: null, failed: false });
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState({ value: null, failed: false });
    const ask = () => void read().then((value) => live && setState({ value, failed: false })).catch(() => {
      if (!live) return;
      setState({ value: null, failed: true });
      timer = setTimeout(ask, Q.start.poll_secs * 1000);
    });
    ask();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [read]);
  return state;
}
