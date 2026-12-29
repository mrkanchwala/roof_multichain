// @vitest-environment happy-dom
// B63: what step 2 says in each state. Green only with a live stake and the pool's own count.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("../proof/ProofBox", () => ({ ProofBox: () => null }));
import { T } from "../quickstake/hq";
import { useSetSaveMark } from "../components/Guide";
import type { SaveMark } from "../components/Guide";
import { CoverFlow } from "./CoverFlow";

const flow = (o: object) => <CoverFlow {...({
  pool: "stellar", staker: "G", staked: true, stakeRead: true, stakeStep: null, walletName: "W", stakingWallets: [], evm: "eth", max: 3,
  coveredCount: 3, net: {}, poolParam: null, adapters: {}, onCovered: () => {}, error: String, ...o,
} as unknown as Parameters<typeof CoverFlow>[0])} />;
const show = (o: object) => renderToStaticMarkup(flow(o));

it("after a full withdrawal: not covered, and why", () => {
  const html = show({ staked: false });
  expect(html).toContain("Not covered: no active stake");
  expect(html).toContain("Cover ended when you withdrew.");
  expect(html).not.toContain("3/3 added");
});
it("a stake used for a claim gives its own reason", () => {
  expect(show({ staked: false, lockedHint: "went to a claim" })).not.toContain("when you withdrew");
});
it("says Checking while the stake or the count is unread", () => {
  expect(show({ coveredCount: null })).toContain("Checking…");
  const html = show({ staked: false, stakeRead: false });
  expect(html).toContain("Checking…");
  expect(html).not.toContain("Not covered");
});
it("live stake with its count", () => expect(show({})).toContain("3/3 added"));
it("before a first stake, the paying wallet is listed as added with it", () => {
  const html = show({ staked: false, coveredCount: 0, payer: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU" });
  expect(html).toContain("7xKX…gAsU");
  expect(html).toContain("Added when you stake");
});
it("one covered wallet is enough for the tick, and more are optional", () => {
  const html = show({ coveredCount: 1 });
  expect(html).toContain("1/3 added");
  expect(html).toMatch(/cover-step done" aria-label="Step 2/);
  expect(html).toContain(T.cover.another);
  expect(html).not.toContain(T.guide.another); // a returning staker isn't asked again
});
it("says what to paste while nothing is covered, and nothing about proving yet", () => {
  const html = show({ coveredCount: 0 });
  expect(html).toContain(T.guide.first);
  expect(html).not.toContain(T.guide.prove);
});
it("a new wallet that isn't saved: a 4th step is open, ticked once saved", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const Card = ({ mark }: { mark: SaveMark }) => { useSetSaveMark(mark); return null; };
  const box = document.createElement("div");
  const root = createRoot(box);
  const draw = (mark: SaveMark) => act(async () => root.render(flow({ coveredCount: 1, stakeStep: <Card mark={mark} /> })));
  const marks = () => [...box.querySelectorAll(".cover-marker")].map((m) => `${m.className.split(" ")[1]} ${m.textContent}`);
  await draw(null);
  expect(marks()).toHaveLength(3); // nothing to save: no 4th step
  await draw("open");
  expect(marks()[3]).toBe(`now 4${T.save.step}`);
  expect(box.querySelectorAll("[aria-current]")).toHaveLength(1);
  await draw(null); // the wallet was disconnected, not saved: never a tick
  expect(marks()).toHaveLength(3);
  await draw("done");
  expect(marks()[3]).toBe(`done ✓${T.save.step}`);
  await act(async () => root.unmount());
});
