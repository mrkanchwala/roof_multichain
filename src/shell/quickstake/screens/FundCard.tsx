import { useCallback } from "react";
import type { ReactNode } from "react";
import { Guide } from "../../components/Guide";
import { shortAddr } from "../../components/StakeSteps";
import type { Ask } from "../asking";
import { fromUnits, USDC_DECIMALS } from "../amounts";
import { approvals, fill, T } from "../hq";
import type { Payer, QuickPool } from "../pool";
import { sameWallet } from "../same";
import { useUntilRead } from "../useUntilRead";
import type { Kept } from "../keys";
import { StepOne } from "./StepOne";

/** Screen 2: what leaves the covered wallet, and the one button that asks it to approve. */
export function FundCard({ pool, payer, phone, kept, onSend, onBack, busy, ask, problem }: {
  pool: QuickPool; payer: Payer; phone: ReactNode; kept: Kept; onSend: () => void; onBack: () => void; busy: boolean; ask: Ask | null; problem: string | null;
}) {
  const amount6 = BigInt(kept.amount6);
  const { kind, covered } = kept;
  const { value: send6, failed: noFee } = useUntilRead(
    useCallback(() => pool.toSend({ kind, address: covered }, amount6), [pool, kind, covered, amount6]));
  const right = sameWallet(payer.address, kept.covered);
  const bridge = send6 === null ? 0n : send6 - amount6;
  const label = kept.kind !== "evm" ? T.fund.send : kept.feeTx ? T.fund.send_usdc : T.fund.send_eth;
  const count = approvals(kind);
  const doing = !ask ? T.fund.checking : !ask.open ? T.fund.sending : count > 1 ? T.fund.busy_of : T.fund.busy;
  return (
    <div className="step active">
      <StepOne title={T.fund.title}>{kept.stage === "made" ? <button className="step-link" onClick={onBack} disabled={busy}>{T.close}</button> : null}</StepOne>
      {/* On another account, the send itself says which one to switch back to (chains/shared/other-account.ts). */}
      <Guide text={!busy || !ask ? null : ask.open ? T.guide.approve : T.guide.wait} />
      <div className="step-rows">
        <div className="step-row"><span className="k">{T.fund.stake}</span><span className="v">{fromUnits(amount6, USDC_DECIMALS)} USDC</span></div>
        {bridge > 0n ? <div className="step-row"><span className="k">{T.fund.bridge}</span><span className="v">{fromUnits(bridge, USDC_DECIMALS)} USDC</span></div> : null}
      </div>
      <div className="step-hint">{T.fund.trust}</div>
      {right ? (
        <button className="primary-action" disabled={busy || send6 === null} onClick={onSend}>
          {fill(busy ? doing : label, { wallet: payer.name, n: ask?.n ?? 1, count, address: shortAddr(kept.covered) })}
        </button>
      ) : <><div className="step-hint">{fill(T.fund.reconnect, { address: shortAddr(kept.covered) })}</div>{phone}</>}
      {noFee ? <div className="step-warn-box">{T.fund.no_fee}</div> : null}
      {problem ? <div className="step-warn-box">{problem}</div> : null}
    </div>
  );
}
