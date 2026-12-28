import { shortAddr } from "../components/StakeSteps";
import { Q, T } from "./hq";
import { unsavedWallet } from "./link";

/** Home page: a wallet made here still isn't in the user's own app (B66). Gone once it is. */
export function UnsavedLine({ pool }: { pool: string }) {
  const address = unsavedWallet(pool);
  if (!address) return null;
  return (
    <div className="step-warn-box">
      {T.done.wallet} {shortAddr(address)} · {T.done.not_backed}{" "}
      <a href={`${Q.page.path}?chain=${pool}`}>{T.done.backup}</a>
    </div>
  );
}
