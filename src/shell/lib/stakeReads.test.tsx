// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { useCoveredCount, useJustStaked } from "./stakeReads";

/** Draws the hook and gives back what it says; `draw` again = new props. */
function hook<P, V>(use: (p: P) => V) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const seen: { now?: V } = {};
  const Probe = ({ p }: { p: P }) => { seen.now = use(p); return null; };
  const root = createRoot(document.createElement("div"));
  return { seen, draw: (p: P) => act(async () => root.render(<Probe p={p} />)) };
}

it("a second read keeps the last count until the new one is in; another wallet starts unread", async () => {
  const answers: ((n: number) => void)[] = [];
  const read = () => new Promise<number>((ok) => answers.push(ok));
  const { seen, draw } = hook((p: { staker: string; key: number }) => useCoveredCount(p.staker, p.key, read));
  await draw({ staker: "A", key: 0 });
  expect(seen.now!.count).toBeNull();
  await act(async () => answers[0](1));
  await draw({ staker: "A", key: 1 });
  expect(seen.now!.count).toBe(1);
  await draw({ staker: "B", key: 1 });
  expect(seen.now!.count).toBeNull();
  await act(async () => answers[1](3)); // A's answer, late
  expect(seen.now!.count).toBeNull();
});
it("a read that fails is said, and cleared by the next good one", async () => {
  let ok = false;
  const read = async () => { if (!ok) throw new Error("down"); return 2; };
  const { seen, draw } = hook((key: number) => useCoveredCount("A", key, read));
  await draw(0);
  expect(seen.now).toEqual({ count: null, failed: true });
  ok = true;
  await draw(1);
  expect(seen.now).toEqual({ count: 2, failed: false });
});
it("just staked: settling until the pool shows it, only for that wallet, and not again after a withdrawal", async () => {
  const { seen, draw } = hook((p: { staker: string; seen: boolean }) => useJustStaked(p.staker, p.seen));
  await draw({ staker: "A", seen: false });
  expect(seen.now!.settling).toBe(false);
  await act(async () => seen.now!.sent());
  expect(seen.now!.settling).toBe(true);
  await draw({ staker: "B", seen: false });
  expect(seen.now!.settling).toBe(false);
  await draw({ staker: "A", seen: true });
  await draw({ staker: "A", seen: false });
  expect(seen.now!.settling).toBe(false);
});
