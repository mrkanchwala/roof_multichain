// After staking: the new payout wallet moves into the user's own wallet app. One box: copy the 12 words, connect, sign.
// It stays until that app has signed; a wrong wallet, a refusal or silence keeps the user right here.
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Guide, useHoldGuide } from "../../components/Guide";
import { shortAddr } from "../../components/StakeSteps";
import { approvalsText, fill, T } from "../hq";
import type { SaveState } from "../useSaveWallet";
import type { Kept } from "../keys";

/** Connect + sign; once connected, only the signature is left. */
const APPROVALS = { connect: 2, sign: 1 } as const;

function Answer({ state, address }: { state: SaveState; address: string }) {
  if (state.at === "waiting") return <div className="step-hint" role="status">{T.save.waiting}</div>;
  if (state.at === "idle") return null;
  const line = { wrong: fill(T.save.wrong, { address: shortAddr(address) }), silent: T.save.silent, refused: T.save.refused, failed: state.at === "failed" ? state.message : "" }[state.at];
  return (
    <div className="step-warn-box" role="alert">
      {line}
      {state.at === "wrong" ? <div>{T.save.got} {shortAddr(state.got)}</div> : null}
    </div>
  );
}

type Props = {
  kept: Kept;
  /** The user's own app is connected with this wallet: only its signature is missing. */
  unproven: boolean;
  /** The 12 words were copied in this visit: Connect is what's next. */
  copied: boolean;
  state: SaveState;
  /** The Copy button. */
  words: ReactNode;
  onConnect: () => void;
  onSign: () => void;
};

export function SaveCard({ kept, unproven, copied, state, words, onConnect, onSign }: Props) {
  useHoldGuide(true);
  const card = useRef<HTMLDivElement>(null);
  // The wallet list opens at the top of the page: come back here once there is something to read.
  useEffect(() => {
    if (state.at !== "idle") card.current?.scrollIntoView({ block: "center" });
  }, [state.at]);

  const waiting = state.at === "waiting";
  const connecting = copied || unproven || state.at !== "idle";
  const left = fill(T.save.left, { approvals: approvalsText(unproven ? APPROVALS.sign : APPROVALS.connect) });
  const label = state.at !== "idle" && !waiting ? T.save.again : unproven ? T.save.sign_button : T.save.button;
  return (
    <div className="step active" ref={card}>
      <div className="step-h">{T.backup.title}<span className="step-r">{connecting ? left : T.backup.not_yet}</span></div>
      <Guide text={state.at === "wrong" || (waiting && !unproven) ? null : unproven ? T.save.sign : connecting ? T.save.switch : T.guide.save} />
      <div className="step-rows"><div className="step-row"><span className="k">{T.done.wallet}</span><span className="v">{shortAddr(kept.address)}</span></div></div>
      {unproven ? null : words}
      <Answer state={state} address={kept.address} />
      <button className={connecting ? "primary-action" : "secondary-action cover-main"} disabled={waiting} onClick={unproven ? onSign : onConnect}>{label}</button>
      <div className="step-hint">{unproven ? T.save.after : T.backup.trust}</div>
    </div>
  );
}
