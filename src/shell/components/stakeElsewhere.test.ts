// @vitest-environment happy-dom
// "Is this wallet covered?" on connecting must not use up the visitor's daily checks (staking needs one).
import { beforeEach, expect, it, vi } from "vitest";

const canAdd = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../quickstake/localClient", () => ({ askCanAdd: canAdd }));
vi.mock("../../chains/otherStake", () => ({ otherPoolWithStake: async () => null }));
import { askFree, forgetFree } from "./StakeElsewhere";

beforeEach(() => {
  sessionStorage.clear();
  canAdd.mockClear();
});

it("asks once for a free wallet, and again after ten minutes", async () => {
  const t = 1_900_000_000_000;
  for (const at of [t, t + 1_000, t + 599_000]) expect(await askFree("", "W", at)).toBe(true);
  expect(canAdd).toHaveBeenCalledTimes(1);
  await askFree("", "W", t + 601_000);
  expect(canAdd).toHaveBeenCalledTimes(2);
});
it("a covered wallet is told so, and a failed check is no answer", async () => {
  canAdd.mockResolvedValueOnce(false);
  expect(await askFree("", "W")).toBe(false);
  canAdd.mockRejectedValueOnce(new Error("down"));
  expect(await askFree("", "W")).toBe(true);
  expect(await askFree("", "W")).toBe(true);
  expect(canAdd).toHaveBeenCalledTimes(3); // the failed one wasn't kept
});
it("a wallet that just paid for a stake is asked about again at once, however its address is written", async () => {
  await askFree("", "0xAbC");
  forgetFree("", "0xabc");
  canAdd.mockResolvedValueOnce(false);
  expect(await askFree("", "0xAbC")).toBe(false);
});
