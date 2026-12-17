// Circle's fee on deposits, ONE copy for every pool (B52 step 3, A2 + D4). Moved from the Stellar page's
// crosschain.ts unchanged.

/** Circle's fast-transfer fee on the deposit routes (iris fees API, 2026-10-29: 1 bp for Ethereum ->
 *  Stellar and Solana -> Stellar). It comes out of the burned amount, so a 1 USDC burn lands 0.9999
 *  and misses the 1 USDC minimum stake (live, 2026-10-29). */
export const CCTP_FAST_FEE_BPS = 1n;

/** The burn that lands `stake6` after Circle's fee, kept inside [min6, max6] whichever way Circle
 *  rounds the fee. All amounts in 6-decimal USDC units. */
export function burnForStake(stake6: bigint, min6: bigint, max6: bigint, feeBps = CCTP_FAST_FEE_BPS): bigint {
  const landed = (b: bigint) => [b - (b * feeBps + 9_999n) / 10_000n, b - (b * feeBps) / 10_000n] as const;
  let burn = (stake6 * 10_000n + 10_000n - feeBps - 1n) / (10_000n - feeBps);
  while (landed(burn)[1] > max6) burn -= 1n;
  while (landed(burn)[0] < min6) burn += 1n;
  return burn;
}

/** The fee every burn allows Circle to take: 10 bp of the amount (Circle charges 1 bp on fast routes). */
export const maxFeeFor = (amount6: bigint): bigint => amount6 / 1000n;

/** Circle's finality thresholds: Fast Transfer (seconds, 1 bp fee) and standard (waits for finality). */
export const FINALITY_FAST = 1000;
export const FINALITY_STANDARD = 2000;
