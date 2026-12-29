import { useState } from "react";
import { forgetHome, useHomeWatch, useWaitingHome } from "../lib/pendingHome";

/** Money on its way home that still needs the wallet's last signature (B66 review F9). Nothing when there is none. */
export function UnfinishedHome({ pool, address, api, arrived, finish, say }: {
  pool: string; address: string | null; api: string; arrived: (tx: string) => Promise<boolean | null>;
  finish: (tx: string, onStep: (m: string) => void) => Promise<unknown>; say: (e: unknown) => string;
}) {
  useHomeWatch({ pool, address: address ?? "", api }, arrived);
  const tx = useWaitingHome(pool, address);
  const [step, setStep] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (!address || (!tx && step === null)) return null;
  const go = async () => {
    if (!tx) return;
    setProblem(null);
    setStep("Receiving...");
    await finish(tx, setStep).catch((e: unknown) => setProblem(say(e)));
    setStep(null);
  };
  return (
    <div className="step-warn-box">
      USDC you took out is waiting at Circle's bridge. It's safe. Receive it in your wallet with one signature.
      <button className="secondary-action cover-main" disabled={step !== null} onClick={() => void go()}>{step ?? "Receive my USDC"}</button>
      {problem ? <div>{problem}</div> : null}
      {tx && step === null ? (
        <button className="step-link inline" onClick={() => forgetHome(pool, address, tx)}>Already in your wallet? Hide this</button>
      ) : null}
    </div>
  );
}
