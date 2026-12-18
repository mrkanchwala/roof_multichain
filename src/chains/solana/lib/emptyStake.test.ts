// Founder 18 Dec: after withdrawing everything the page still showed "Staked 0.00" and a withdraw box,
// and no way to stake again. An emptied stake is no stake; one that paid a claim stays shown.
import { afterEach, describe, expect, it, vi } from "vitest";

const record = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./program", async (orig) => ({
  ...(await orig<object>()),
  stakeAddress: async () => "Stake1",
  readAccount: async () => record.value,
  refreshReserveIx: async () => null,
  view: async () => ({ yield_owed: 0n }),
}));

const { forgetReads, readMyStake } = await import("./reads");
const POOL = { yield_venue: "11111111111111111111111111111111", settings: [] } as never;

describe("readMyStake after a full withdrawal", () => {
  afterEach(() => forgetReads());

  it("an emptied stake reads as none, so the stake form shows again", async () => {
    record.value = { amount: 0n, forfeited: false, yield_owed: 0n };
    expect(await readMyStake(POOL, "A")).toBeNull();
  });

  it("a stake that paid a claim stays shown", async () => {
    record.value = { amount: 0n, forfeited: true, yield_owed: 0n };
    expect(await readMyStake(POOL, "B")).toMatchObject({ forfeited: true });
  });

  it("a live stake is shown", async () => {
    record.value = { amount: 5_000_000n, forfeited: false, yield_owed: 0n };
    expect(await readMyStake(POOL, "C")).toMatchObject({ amount: 5_000_000n });
  });
});
