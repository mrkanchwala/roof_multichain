import { shortAddr } from "../components/StakeSteps";
import { T } from "./hq";
import { useLeaveWarning } from "./leaveWarning";
import { walletNote } from "./link";

/** Home page: a wallet made here still isn't in the user's own app, or its stake isn't finished (B66). Gone once it is. */
export function UnsavedLine({ pool, onOpen }: { pool: string; onOpen: () => void }) {
  const note = walletNote(pool);
  const on = !!note && note.say !== "quiet";
  useLeaveWarning(on);
  if (!on) return null;
  const unsaved = note.say === "unsaved";
  return (
    <div className="step-warn-box">
      {T.done.wallet} {shortAddr(note.address)} · {unsaved ? <>{T.done.not_backed}{" "}</> : null}
      <button type="button" className="step-link" onClick={onOpen}>{unsaved ? T.done.backup : T.work.finish_title}</button>
    </div>
  );
}
