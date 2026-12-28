import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { LocalKind } from "../../../chains/shared/local-wallet";
import { feeText, fromUnits, toUnits, USDC_DECIMALS } from "../amounts";
import { purse } from "../flow";
import type { Purse } from "../fund/types";
import { approvalsText, fill, Q, T } from "../hq";
import type { Payer, QuickPool } from "../pool";
import { useUntilRead } from "../useUntilRead";

const COIN: Record<LocalKind, { name: string; decimals: number }> = {
  solana: { name: "SOL", decimals: 9 }, stellar: { name: "XLM", decimals: 7 }, evm: { name: "ETH", decimals: 18 },
};
/** Ethereum can't batch ETH and USDC in one approval. */
export const approvals = (kind: LocalKind | null): number => (kind === "evm" ? 2 : 1);

const usd = (n: bigint) => fromUnits(n, USDC_DECIMALS);

/** Screen 1: the amount. Everything that could stop the stake is checked here, before a wallet is made. */
export function StartCard({ pool, payer, wallet, amount, setAmount, onStart, busy, problem }: {
  pool: QuickPool; payer: Payer; wallet: ReactNode; amount: string; setAmount: (v: string) => void;
  onStart: (amount6: bigint) => void; busy: boolean; problem: string | null;
}) {
  const { value: bounds, failed: noPool } = useUntilRead(pool.bounds);
  const [has, setHas] = useState<Purse | null>(null);
  const [unread, setUnread] = useState(false);
  const { kind, address } = payer;
  // Read again while the page is open: money that arrives late, or a network that was down, needs no reload.
  useEffect(() => {
    setHas(null);
    setUnread(false);
    if (!kind || !address) return;
    let live = true;
    const read = () => purse(pool.net, kind, address)
      .then((p) => { if (live) { setHas(p); setUnread(false); } })
      .catch(() => live && setUnread(true));
    void read();
    const id = setInterval(() => void read(), Q.start.poll_secs * 1000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [pool, kind, address]);

  const amount6 = toUnits(amount, USDC_DECIMALS);
  const inRange = !!bounds && amount6 !== null && amount6 >= bounds.min6 && amount6 <= bounds.max6;
  const coin = kind ? COIN[kind] : null;
  const low = !!has && inRange && (has.usdc6 < (amount6 ?? 0n) || has.coin < has.coinNeeded);
  return (
    <div className="step active">
      <div className="step-h">{T.start.title}<span className="step-r">{bounds ? `${usd(bounds.min6)}–${usd(bounds.max6)} USDC` : " "}</span></div>
      <div className="field-input quick-gap">
        <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount to stake in USDC" />
        <span className="unit">USDC</span>
      </div>
      {has ? <div className="step-hint">{fill(T.start.of, { balance: usd(has.usdc6) })}</div> : null}
      {noPool ? <div className="step-warn-box">{T.start.no_pool}</div> : null}
      {address && !has && unread ? <div className="step-warn-box">{T.start.unread}</div> : null}
      {low && has && coin ? (
        <div className="step-warn-box">{fill(T.start.low, { usdc: amount, fee: feeText(has.coinNeeded, coin.decimals), coin: coin.name })}</div>
      ) : null}
      {address ? (
        <button className="primary-action" disabled={!inRange || low || !has || busy} onClick={() => onStart(amount6 ?? 0n)}>{T.start.stake}</button>
      ) : <div className="quick-gap">{wallet}</div>}
      {problem ? <div className="step-warn-box">{problem}</div> : null}
      {kind ? <div className="step-hint">{fill(T.start.under, { approvals: approvalsText(approvals(kind)) })}</div> : null}
    </div>
  );
}
