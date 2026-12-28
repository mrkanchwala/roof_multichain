import { useEffect, useRef, useState } from "react";
import type { LocalKind } from "../../../chains/shared/local-wallet";
import { Guide, useHoldGuide } from "../../components/Guide";
import { shortAddr } from "../../components/StakeSteps";
import { fill, Q, T } from "../hq";
import type { Kept } from "../vault";
import { maskedWords } from "../words";

/** The wallet apps that open these words at the same address. */
const APPS: Record<LocalKind, string> = { solana: "Phantom or Solflare", evm: "MetaMask", stellar: "Varial or LOBSTR" };

/** The new wallet, shown once after staking. `readWords` is asked only on Copy, and only the dots and last letters
 *  are ever drawn (S8). The reminder line stays until the user's own app has connected with this address. */
export function WalletCard({ kept, readWords, onConnect }: { kept: Kept; readWords: () => Promise<string | null>; onConnect: () => void }) {
  const [open, setOpen] = useState(true);
  useHoldGuide(open);
  const [mask, setMask] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => void readWords().then((w) => setMask(w ? maskedWords(w, Q.page.mask_chars) : "")).catch(() => setMask("")), [readWords]);

  const copy = async () => {
    const words = await readWords();
    if (!words) return;
    await navigator.clipboard.writeText(words);
    setCopied(true);
    window.clearTimeout(timer.current);
    // S5: other apps can read the clipboard, so it doesn't stay there. Fails quietly when the page lost focus.
    timer.current = window.setTimeout(() => void navigator.clipboard.writeText("").catch(() => undefined), Q.page.clipboard_clear_secs * 1000);
  };
  const app = { wallet: APPS[kept.kind] };
  if (!open) {
    return (
      <div className="step-warn-box quick-reminder">
        <span>{T.done.wallet} {shortAddr(kept.address)} · {T.done.not_backed}</span>
        <button className="step-link" onClick={() => setOpen(true)}>{T.done.backup}</button>
      </div>
    );
  }
  return (
    <div className="step active">
      <div className="step-h">{T.backup.title}<span className="step-r">{T.backup.not_yet}</span></div>
      <Guide text={T.guide.save} />
      <div className="step-rows">
        <div className="step-row"><span className="k">{shortAddr(kept.address)}</span><span className="v" aria-hidden="true">{mask}</span></div>
      </div>
      <button className="primary-action" onClick={() => void copy()}>{copied ? T.backup.copied : T.backup.copy}</button>
      <div className="step-hint">{T.backup.trust} {fill(T.backup.import, app)}</div>
      <button className="secondary-action cover-main" onClick={onConnect}>{T.backup.connect}</button>
      <button className="step-link inline" onClick={() => setOpen(false)}>{T.backup.later}</button>
    </div>
  );
}
