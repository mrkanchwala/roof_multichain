import { useEffect, useState } from "react";
import type { HomeDetail } from "../lib/homeDetail";
import { useHomeWatch, useWaitingHome } from "../lib/pendingHome";
import { useTick } from "../lib/useTick";
import { feeText, fromUnits, heldText, USDC_DECIMALS } from "../quickstake/amounts";
import { COIN } from "../quickstake/coin";
import { fill, T } from "../quickstake/hq";

/** The relay allows 30 questions a minute per visitor, and the watch for transfers asks too. */
const REREAD_MS = 60_000;

/** What `read` says about transfer `tx`, read again now and then (the user may add ETH). null = not known. */
function useDetail(tx: string | null, address: string | null, read: (tx: string) => Promise<HomeDetail>): HomeDetail | null {
  const [seen, setSeen] = useState<{ of: string; is: HomeDetail } | null>(null);
  const tick = useTick(REREAD_MS);
  const of = tx && address ? `${address}:${tx}` : null;
  useEffect(() => {
    if (!of || !tx) return;
    let live = true;
    read(tx).then((is) => live && setSeen({ of, is })).catch(() => undefined); // the box works without it
    return () => {
      live = false;
    };
    // `read` is new on every render; the wallet and the transfer decide.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [of, tx, tick]);
  return seen && seen.of === of ? seen.is : null;
}

const usdc = (d: HomeDetail | null) => (d?.usdc6 ? fromUnits(d.usdc6, USDC_DECIMALS) : null);

/** The network fee, and a warning when the wallet can't pay it. Never a block: the wallet has the last word. */
function Cost({ of: d }: { of: HomeDetail | null }) {
  if (!d) return null;
  const { decimals, name } = COIN[d.kind];
  if (d.kind !== "evm") return <div>{fill(T.home.cost_small, { coin: name })}</div>;
  if (!d.eth) return null;
  const fee = feeText(d.eth.need, decimals);
  return d.eth.has < d.eth.need
    ? <div role="alert">{fill(T.home.low, { fee, has: heldText(d.eth.has, decimals) })}</div>
    : <div>{fill(T.home.cost, { fee })}</div>;
}

/** Money on its way home that still needs the wallet's last signature (B66 review F9). Nothing when there is none. It
 *  goes away by itself once the money has arrived (useHomeWatch), and can't be hidden before. */
export function UnfinishedHome({ pool, address, api, arrived, finish, detail, say }: {
  pool: string; address: string | null; api: string; arrived: (tx: string) => Promise<boolean | null>;
  finish: (tx: string, onStep: (m: string) => void) => Promise<unknown>; detail: (tx: string) => Promise<HomeDetail>; say: (e: unknown) => string;
}) {
  useHomeWatch({ pool, address: address ?? "", api }, arrived);
  const tx = useWaitingHome(pool, address);
  const about = useDetail(tx, address, detail);
  const [step, setStep] = useState<string | null>(null);
  const [running, setRunning] = useState<HomeDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => { setDone(null); setProblem(null); }, [address]);
  if (!address || (!tx && step === null && !done)) return null;

  const go = async () => {
    if (!tx) return;
    setProblem(null);
    setDone(null);
    setRunning(about);
    setStep(T.home.running);
    try {
      await finish(tx, setStep);
      const amount = usdc(about);
      setDone(amount ? fill(T.home.done, { amount }) : T.home.done_plain);
    } catch (e) {
      setProblem(say(e));
    }
    setStep(null);
  };
  const shown = step === null ? about : running;
  const amount = usdc(shown);
  return (
    <>
      {done ? <div className="tx-status" role="status">{done}</div> : null}
      {tx || step !== null ? (
        <div className="step-warn-box">
          {amount ? fill(T.home.waiting, { amount }) : T.home.waiting_plain}
          <Cost of={shown} />
          <button className="secondary-action cover-main" disabled={step !== null} onClick={() => void go()}>{step ?? T.home.button}</button>
          {problem ? <div role="alert">{problem}</div> : null}
        </div>
      ) : null}
    </>
  );
}
