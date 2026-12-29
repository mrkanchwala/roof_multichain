// The live r3 pool refuses three rule keys: the page shows the values that pool was built with, never dots.
import { beforeEach, expect, it, vi } from "vitest";

const readContract = vi.hoisted(() => vi.fn());
vi.mock("./soroban", () => ({ poolId: () => "POOL", readContract, u32: (n: number) => n }));

import { readPoolRules, SETTING_KEYS } from "./settings";

const answer = (values: Record<string, bigint>, otherwise: string) =>
  readContract.mockImplementation(async (_id: string, _method: string, [key]: [number]) => {
    const name = SETTING_KEYS[key];
    if (name in values) return values[name];
    throw new Error(otherwise);
  });
const DAY = 17_280n;
const READABLE = { CooldownLedgers: 7n * DAY, VestingLedgers: 45n * DAY };

beforeEach(() => { readContract.mockReset(); });

it("fills in the rules the live pool refuses to answer for", async () => {
  answer(READABLE, "get_setting: HostError: Error(WasmVm, InvalidAction)");
  expect(await readPoolRules()).toEqual({
    maxMultiple: 15, timeGateSecs: 90 * 86_400, claimWindowSecs: 30 * 86_400, cooldownSecs: 7 * 86_400, vestingSecs: 45 * 86_400,
  });
});

it("uses the pool's own answer when it gives one", async () => {
  answer({ ...READABLE, TierARatio: 12n, TimeGateLedgers: 60n * DAY, ClaimWindowSecs: 86_400n * 21n }, "unused");
  expect(await readPoolRules()).toMatchObject({ maxMultiple: 12, timeGateSecs: 60 * 86_400, claimWindowSecs: 21 * 86_400 });
});

it("claims nothing when the network fails", async () => {
  answer(READABLE, "fetch failed");
  await expect(readPoolRules()).rejects.toThrow("fetch failed");
});
