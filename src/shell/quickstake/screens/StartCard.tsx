import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { LOCAL_NAME } from "../../../chains/shared/local-wallet";
import type { LocalKind } from "../../../chains/shared/local-wallet";
import { Guide } from "../../components/Guide";
import { ElsewhereLine, useStakeElsewhere } from "../../components/StakeElsewhere";
import { feeText, fromUnits, toUnits, USDC_DECIMALS } from "../amounts";
import { purse } from "../flow";
import type { Purse } from "../fund/types";
import { fill, Q, stakeHint, T } from "../hq";
import type { Payer, QuickPool } from "../pool";
import { useUntilRead } from "../useUntilRead";
import { OpenCard } from "./OpenCard";
import { StepOne } from "./StepOne";

const COIN: Record<LocalKind, { name: string; decimals: number }> = {
  solana: { name: "SOL", decimals: 9 }, stellar: { name: "XLM", decimals: 7 }, evm: { name: "ETH", decimals: 18 },
};
const usd = (n: bigint) => fromUnits(n, USDC_DECIMALS);

/** Screen 1: the amount. Everything that could stop the stake is checked here, before a wallet is made. */
export function StartCard({ pool, payer, phone, amount, setAmount, onStart, busy, problem, auto }: {
  pool: QuickPool; payer: Payer; phone: ReactNode; amount: string; setAmount: (v: string) => void;
  onStart: (amount6: bigint) => void; busy: boolean; problem: string | null;
  /** Stake was already pressed: start by itself, once, when the checks pass. */
  auto: boolean;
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
  // What really leaves this wallet: Circle's bridge fee on top when it stakes from another chain.
  const { value: send6, failed: noFee } = useUntilRead(useCallback(
    async () => (kind && address && inRange && amount6 !== null ? pool.toSend({ kind, address }, amount6) : null), [pool, kind, address, inRange, amount6]));
  const need6 = send6 ?? amount6 ?? 0n;
  const low = !!has && inRange && (has.usdc6 < need6 || has.coin < has.coinNeeded);
  const elsewhere = useStakeElsewhere(pool.id, pool.apiBase, kind && address && payer.name !== LOCAL_NAME ? { kind, address } : null);
  const ok = !!address && inRange && !low && send6 !== null && !!has && !busy && !(elsewhere && "covered" in elsewhere);
  const pressed = useRef(auto && !!address);
  useEffect(() => {
    if (!pressed.current || !ok) return;
    pressed.current = false;
    onStart(amount6 ?? 0n);
  });
  // Stake was pressed already and nothing is in the way: say so, never flash the form again.
  const blocked = noPool || noFee || unread || low || !!problem || !!elsewhere || (!!bounds && !inRange);
  if (pressed.current && !blocked) return <OpenCard pool={pool} problem={null} onRetry={() => undefined} />;
  return (
    <div className="step active">
      <StepOne title={fill(T.start.title, { pool: pool.chain })}><span className="step-r">{bounds ? `${usd(bounds.min6)}–${usd(bounds.max6)} USDC` : " "}</span></StepOne>
      <Guide text={!address ? T.guide.connect : elsewhere || low || busy ? null : T.guide.stake} />
      <ElsewhereLine is={elsewhere} />
      <div className="field-input quick-gap">
        <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => { pressed.current = false; setAmount(e.target.value); }} aria-label="Amount to stake in USDC" />
        <span className="unit">USDC</span>
      </div>
      {has ? <div className="step-hint">{fill(T.start.of, { balance: usd(has.usdc6) })}</div> : null}
      {noPool ? <div className="step-warn-box">{T.start.no_pool}</div> : null}
      {address && !has && unread ? <div className="step-warn-box">{T.start.unread}</div> : null}
      {noFee ? <div className="step-warn-box">{T.fund.no_fee}</div> : null}
      {low && has && coin ? (
        <div className="step-warn-box">{fill(need6 > (amount6 ?? 0n) ? T.start.low_bridge : T.start.low, { usdc: usd(need6), fee: feeText(has.coinNeeded, coin.decimals), coin: coin.name })}</div>
      ) : null}
      {address ? (
        <button className="primary-action" disabled={!ok} onClick={() => onStart(amount6 ?? 0n)}>{T.start.stake}</button>
      ) : phone ?? <button className="primary-action" disabled>{T.start.stake}</button>}
      {problem ? <div className="step-warn-box">{problem}</div> : null}
      {kind ? <div className="step-hint">{stakeHint(true, kind)}</div> : null}
    </div>
  );
}
