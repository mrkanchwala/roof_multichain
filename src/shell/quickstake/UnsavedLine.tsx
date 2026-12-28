import { shortAddr } from "../components/StakeSteps";
import { T } from "./hq";
import { useLeaveWarning } from "./leaveWarning";
import { unsavedWallet } from "./link";

/** Home page: a wallet made here still isn't in the user's own app (B66). Gone once it is. */
export function UnsavedLine({ pool, onOpen }: { pool: string; onOpen: () => void }) {
  const address = unsavedWallet(pool);
  useLeaveWarning(!!address);
  if (!address) return null;
  return (
    <div className="step-warn-box">
      {T.done.wallet} {shortAddr(address)} · {T.done.not_backed}{" "}
      <button type="button" className="step-link" onClick={onOpen}>{T.done.backup}</button>
    </div>
  );
}
