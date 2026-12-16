// Coverage ceilings and the claim time gate as the program applies them: a stake keeps the values
// fixed when it was made, tier ratios rise with the live setting but never fall (StakeRecord::
// tier_ratios), and someone with no stake sees the live settings.
import { describe, expect, it } from "vitest";

import { num } from "./pool";
import { type PoolRecord, type StakeRecord, tierRatios, timeGateSecs } from "./reads";

const SLOTS = Number(num("SETTING_SLOTS"));

function poolWith(values: Record<string, bigint>): PoolRecord {
  const settings = Array.from({ length: SLOTS }, () => 0n);
  for (const [name, v] of Object.entries(values)) settings[Number(num(`SETTING_${name}`))] = v;
  return { settings } as unknown as PoolRecord;
}

const LIVE = poolWith({ TIER_A_RATIO: 12n, TIER_B_RATIO: 10n, TIER_C_RATIO: 6n, TIME_GATE_SECS: 900n });

function stakeWith(a: bigint, b: bigint, c: bigint, gate: bigint): StakeRecord {
  return { tier_a_ratio: a, tier_b_ratio: b, tier_c_ratio: c, time_gate_secs: gate } as StakeRecord;
}

describe("tierRatios", () => {
  it("no stake: the live settings", () => {
    expect(tierRatios(LIVE, null)).toEqual([12n, 10n, 6n]);
  });

  it("a stake keeps a higher ratio after a cut, and gets a raise", () => {
    expect(tierRatios(LIVE, stakeWith(15n, 8n, 6n, 0n))).toEqual([15n, 10n, 6n]);
  });
});

describe("timeGateSecs", () => {
  it("no stake: the live setting", () => {
    expect(timeGateSecs(LIVE, null)).toBe(900);
  });

  it("a stake keeps its own gate, higher or lower than the live one", () => {
    expect(timeGateSecs(LIVE, stakeWith(0n, 0n, 0n, 3600n))).toBe(3600);
    expect(timeGateSecs(LIVE, stakeWith(0n, 0n, 0n, 60n))).toBe(60);
  });
});
