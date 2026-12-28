// B63: what step 2 says in each state. Green only with a live stake and the pool's own count.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("../proof/ProofBox", () => ({ ProofBox: () => null }));
import { CoverFlow } from "./CoverFlow";

const show = (o: object) => renderToStaticMarkup(<CoverFlow {...({
  pool: "stellar", staker: "G", staked: true, stakeRead: true, stakeStep: null, walletName: "W", stakingWallets: [], evm: "eth", max: 3,
  coveredCount: 3, net: {}, poolParam: null, adapters: {}, onCovered: () => {}, error: String, ...o,
} as unknown as Parameters<typeof CoverFlow>[0])} />);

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
