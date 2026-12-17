import { useEffect, useState } from "react";
import { useAction } from "../lib/client";
import type { AppClient } from "../lib/client";
import { fmtUsdc } from "../lib/reads";
import { heldBalance } from "../lib/cctp/home";
import { sendHeldHome } from "../lib/cctp/act";
import type { Owner } from "../lib/cctp/owner";
import type { Mode } from "../lib/cctp/addresses";
import type { PoolRecord } from "../lib/program";
import { TxStatus } from "./TxStatus";

// B52 step 3 (D2): an Ethereum/Stellar owner's payouts land in their pool account on Solana first, then a
// second signature sends them home. If they stopped in between, the money waits there, safe: this reads it
// from chain on every load (never from the browser's memory) and offers to send it home.
export function HeldHome({ client, owner, pool, mode, refreshKey, onDone }: {
  client: AppClient; owner: Owner | null; pool: PoolRecord | null; mode: Mode; refreshKey: number; onDone: () => void;
}) {
  const [held, setHeld] = useState<bigint>(0n);
  const [step, setStep] = useState("");
  const identity = owner && owner.kind !== "solana" ? owner[mode].identity : null;

  useEffect(() => {
    let live = true;
    if (!identity) return setHeld(0n);
    heldBalance(identity).then((v) => live && setHeld(v)).catch(() => live && setHeld(0n));
    return () => {
      live = false;
    };
  }, [identity, refreshKey]);

  const action = useAction(() =>
    sendHeldHome({ client, owner: owner as Owner, pool, onStep: setStep }, mode).finally(() => (setStep(""), onDone())));

  if (!identity || held <= 0n) return null;
  return (
    <div className="field-group">
      <div className="ramp-disclosure">
        {fmtUsdc(held)} USDC is waiting in your pool account. It's safe there. Send it back to your wallet:
      </div>
      <button className="secondary-action cover-main" disabled={action.isRunning} onClick={() => action.dispatch()}>
        {action.isRunning ? step || "Sending..." : `Send ${fmtUsdc(held)} USDC home`}
      </button>
      <TxStatus action={action} />
    </div>
  );
}
