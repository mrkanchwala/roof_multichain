// Back the pool: the parts and words both pools share. Each pool's BackPanel owns its data and actions.
import type { ReactNode } from "react";
import { heldText, toUnits, USDC_DECIMALS } from "../quickstake/amounts";
import { fill, T } from "../quickstake/hq";
import { Guide } from "./Guide";

export type BackingRead = "loading" | "ok" | "failed";

export function BackForm({ connected, amount, setAmount, ready, running, busyLabel, onBack, status, bridged, has }: {
  connected: boolean; amount: string; setAmount: (v: string) => void; ready: boolean; running: boolean; busyLabel: string;
  onBack: () => void; status: ReactNode;
  /** This wallet's USDC comes from another chain. */
  bridged: boolean;
  /** The wallet's USDC (6 decimals); null = not known, which never blocks. */
  has: bigint | null;
}) {
  const wants = toUnits(amount, USDC_DECIMALS);
  const short = has !== null && wants !== null && wants > has;
  return (
    <>
      <div className="field-group">
        <div className="field-label"><span>{T.backing.title}</span><span>&nbsp;</span></div>
        <Guide text={connected ? null : T.backing.connect} />
        <div className="field-input">
          <input placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="Backing amount in USDC" />
          <span className="unit">USDC</span>
        </div>
      </div>
      <button className="primary-action" disabled={!ready || short || running} onClick={onBack}>{running ? busyLabel : T.backing.title}</button>
      {short && !running ? <div className="step-warn-box" role="status">{fill(T.backing.short, { has: heldText(has, USDC_DECIMALS) })}</div> : null}
      {status}
      <div className="step-hint">{T.backing.wait}{bridged ? ` ${T.backing.bridge}` : ""}</div>
    </>
  );
}

/** What stands in place of the numbers while there are none to show. */
export function BackingStatus({ connected, read }: { connected: boolean; read: BackingRead }) {
  const text = !connected ? "--" : read === "loading" ? T.backing.reading : read === "failed" ? T.backing.failed : T.backing.none;
  return (
    <div className="side-stat">
      <div className="k">Status</div>
      <div className="v" role="status">{text}</div>
    </div>
  );
}

export function BackSide() {
  return (
    <div className="side-stat">
      <div className="k">What backing does</div>
      <div className="v good" style={{ fontFamily: "var(--font-body)", fontSize: 14 }}>{T.backing.what}</div>
    </div>
  );
}
