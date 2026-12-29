// Each chain's own coin, and the line that says a wallet has too little of it.
import type { LocalKind } from "../../chains/shared/local-wallet";
import { feeText, heldText } from "./amounts";
import type { Purse } from "./fund/types";
import { fill, T } from "./hq";

export const COIN: Record<LocalKind, { name: string; decimals: number }> = {
  solana: { name: "SOL", decimals: 9 }, stellar: { name: "XLM", decimals: 7 }, evm: { name: "ETH", decimals: 18 },
};

/** The coin's numbers for the "you need" lines. */
export const coinWords = (kind: LocalKind, p: Purse) => ({
  coin: COIN[kind].name, fee: feeText(p.coinNeeded, COIN[kind].decimals), has: heldText(p.coin, COIN[kind].decimals),
});

/** Said before Stake is pressed. Null = enough for the fees. */
export const lowFee = (kind: LocalKind | null, p: Purse | null): string | null =>
  kind && p && p.coin < p.coinNeeded ? fill(T.start.low_fee, coinWords(kind, p)) : null;
