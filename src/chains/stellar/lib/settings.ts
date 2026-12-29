// The pool's live settings (settings.rs `get_setting`), so the site never shows or checks a number the pool
// does not use. A settings change (admin + co-signer + 7-day timelock) shows up here by itself.
// Built for the multichain USDC pool (audit freeze 2026-11-18); the older r3 pool numbers its keys differently.
import { CLAIM_WINDOW_DAYS, LEDGERS_PER_DAY, TIME_GATE_DAYS, TOP_MULTIPLE } from "./network";
import { poolId, readContract, u32 } from "./soroban";

/** settings.rs `SettingKey`, in order: a key's number is its position (settings.test.ts checks the source). */
export const SETTING_KEYS = [
  "MinStakeBps", "MaxStakeBps", "StakerYieldBps", "CooldownLedgers", "VestingLedgers",
  "AdmitLowBps", "AdmitMidBps", "AdmitHighBps", "PayoutLowBps", "PayoutMidBps", "PayoutHighBps",
  "BackerNoticeSeconds", "PoolCap", "BackerYieldBps", "PauseMaxSecs", "PauseGapSecs",
  "TierARatio", "TierBRatio", "TierCRatio", "TimeGateLedgers", "ClaimWindowSecs",
  "ApproveWindowSecs", "InactivitySecs", "BackerMaturitySecs", "DripMinSecs", "DripMaxSecs",
  "PointsRateStaker", "PointsRateBacker",
] as const;
export type SettingName = (typeof SETTING_KEYS)[number];

export const readSetting = async (name: SettingName): Promise<bigint> =>
  BigInt(await readContract<bigint>(poolId(), "get_setting", [u32(SETTING_KEYS.indexOf(name))]));

/** The rules the live r3 pool was built with and refuses to answer for. */
const COMPILED_IN: Partial<Record<SettingName, bigint>> = {
  TierARatio: BigInt(TOP_MULTIPLE),
  TimeGateLedgers: BigInt(TIME_GATE_DAYS * LEDGERS_PER_DAY),
  ClaimWindowSecs: BigInt(CLAIM_WINDOW_DAYS * 86_400),
};

/** A rule from the pool; the compiled-in value only when the contract itself refuses the key. A network failure still throws. */
async function readRule(name: SettingName): Promise<bigint> {
  try {
    return await readSetting(name);
  } catch (e) {
    const compiled = COMPILED_IN[name];
    if (compiled !== undefined && e instanceof Error && e.message.includes("HostError")) return compiled;
    throw e;
  }
}

const ledgersToSecs = (ledgers: bigint) => Number((ledgers * 86_400n) / BigInt(LEDGERS_PER_DAY));

/** The rules a partner page states. Per stake: what a NEW stake gets. */
export type PoolRules = {
  maxMultiple: number;
  timeGateSecs: number;
  claimWindowSecs: number;
  cooldownSecs: number;
  vestingSecs: number;
};

export async function readPoolRules(): Promise<PoolRules> {
  const [tierA, timeGate, claimWindow, cooldown, vesting] = await Promise.all(
    (["TierARatio", "TimeGateLedgers", "ClaimWindowSecs", "CooldownLedgers", "VestingLedgers"] as const).map(readRule),
  );
  return {
    maxMultiple: Number(tierA),
    timeGateSecs: ledgersToSecs(timeGate),
    claimWindowSecs: Number(claimWindow),
    cooldownSecs: ledgersToSecs(cooldown),
    vestingSecs: ledgersToSecs(vesting),
  };
}

/** Pool cap and min/max stake bps (stake.rs: min/max stake = pool cap x bps / BPS_DENOMINATOR). */
export async function readStakeSettings(): Promise<{ cap: bigint; minBps: bigint; maxBps: bigint }> {
  const [cap, minBps, maxBps] = await Promise.all((["PoolCap", "MinStakeBps", "MaxStakeBps"] as const).map(readSetting));
  return { cap, minBps, maxBps };
}
