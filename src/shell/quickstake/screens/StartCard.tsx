import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { LocalKind } from "../../../chains/shared/local-wallet";
import { fromUnits, toUnits, USDC_DECIMALS } from "../amounts";
import { purse } from "../flow";
import type { Purse } from "../fund/types";
import { approvalsText, fill, T } from "../hq";
import type { Payer, QuickPool } from "../pool";

const COIN: Record<LocalKind, { name: string; decimals: number }> = {
  solana: { name: "SOL", decimals: 9 }, stellar: { name: "XLM", decimals: 7 }, evm: { name: "ETH", decimals: 18 },
};
/** Ethereum can't batch ETH and USDC in one approval. */
export const approvals = (kind: LocalKind | null): number => (kind === "evm" ? 2 : 1);

type Bounds = { min6: bigint; max6: bigint; gateDays: number };
const usd = (n: bigint) => fromUnits(n, USDC_DECIMALS);

/** Screen 1: the amount. Everything that could stop the stake is checked here, before a wallet is made. */
export function StartCard({ pool, payer, wallet, amount, setAmount, onStart, busy, problem }: {
  pool: QuickPool; payer: Payer; wallet: ReactNode; amount: string; setAmount: (v: string) => void;
  onStart: (amount6: bigint) => void; busy: boolean; problem: string | null;
}) {
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [has, setHas] = useState<Purse | null>(null);
  const { kind, address } = payer;
  useEffect(() => void pool.bounds().then(setBounds).catch(() => setBounds(null)), [pool]);
  useEffect(() => {
    let live = true;
    setHas(null);
    if (kind && address) purse(pool.net, kind, address).then((p) => live && setHas(p)).catch(() => undefined);
    return () => void (live = false);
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
      {low && has && coin ? (
        <div className="step-warn-box">{fill(T.start.low, { usdc: amount, fee: fromUnits(has.coinNeeded, coin.decimals).slice(0, 8), coin: coin.name })}</div>
      ) : null}
      {address ? (
        <button className="primary-action" disabled={!inRange || low || !has || busy} onClick={() => onStart(amount6 ?? 0n)}>{T.start.stake}</button>
      ) : <div className="quick-gap">{wallet}</div>}
      {problem ? <div className="step-warn-box">{problem}</div> : null}
      {kind ? <div className="step-hint">{fill(T.start.under, { approvals: approvalsText(approvals(kind)) })}</div> : null}
    </div>
  );
}
