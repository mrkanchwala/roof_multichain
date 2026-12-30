// The Stake tab: the pool's own panel, with quick stake inside its step 1 (B66, founder 28 Dec: same box, one page).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChainAdapter } from "../../chains/types";
import { opensOnLoad } from "./link";
import { loadQuick } from "./load";
import type { Loaded } from "./load";
import { QuickStepContext } from "./open";
import type { QuickStep } from "./open";

/** Once quick stake runs, the panel stays mounted on the other tabs, so a stake in progress goes on. */
export function QuickSlot({ adapter, shown }: { adapter: ChainAdapter; shown: boolean }) {
  const { id } = adapter;
  const Panel = adapter.panels.stake;
  const [amount, setAmount] = useState(() => new URLSearchParams(window.location.search).get("amount") ?? "");
  const [presses, setPresses] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);

  const load = useCallback(() => {
    if (asked.current) return;
    asked.current = true;
    setFailed(false);
    loadQuick(id).then(setLoaded).catch(() => { asked.current = false; setFailed(true); });
  }, [id]);
  useEffect(() => { if (opensOnLoad(id)) load(); }, [id, load]);

  const open = useCallback((typed: string) => {
    setAmount(typed);
    setPresses((n) => n + 1);
    load();
  }, [load]);

  const value = useMemo<QuickStep>(() => ({
    open,
    step: (own, stake, covered, onCovered) => (loaded ? (
      <loaded.View key={presses} pool={loaded.pool} back={presses ? null : loaded.back} first={amount} pressed={presses > 0}
        own={own} stake={stake} covered={covered} onCovered={onCovered} />
    ) : (
      <>
        {own}
        {failed ? <div className="step-warn-box">That didn't load. Check your connection and press Stake again.</div> : null}
      </>
    )),
  }), [open, loaded, failed, presses, amount]);

  if (!shown && !loaded) return null;
  return <div hidden={!shown}><QuickStepContext.Provider value={value}><Panel /></QuickStepContext.Provider></div>;
}
