import { useEffect, useRef } from "react";
import { SITE } from "../lib/site";

/**
 * Asks `check` every few seconds until it returns true or the check expires: faster after a send the page
 * made itself (one read), slower after a copy-and-send (the backend scans). Pauses while the tab is hidden.
 */
export function usePoll(active: boolean, byTx: boolean, expiresAt: number | null | undefined, check: () => Promise<boolean>) {
  const checkRef = useRef(check);
  checkRef.current = check;
  useEffect(() => {
    if (!active) return;
    const every = (byTx ? SITE.proof.poll_secs : SITE.proof.poll_secs_manual) * 1000;
    let stopped = false;
    const tick = async () => {
      if (stopped || document.hidden) return;
      if (expiresAt && Date.now() / 1000 >= expiresAt) return void (stopped = true);
      if (await checkRef.current().catch(() => false)) stopped = true;
    };
    const id = setInterval(tick, every);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [active, byTx, expiresAt]);
}
