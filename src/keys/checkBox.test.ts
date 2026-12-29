// @vitest-environment happy-dom
// The box itself, on a real browser database: only the right address marks the wallet, and a pasted secret is cleared.
import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import { Q, T } from "../shell/quickstake/hq";
import { showCheck } from "./checkBox";
import { IMPORTED } from "./protocol";
import * as vault from "./vault";

const ADDRESS = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const said = vi.fn();
const box = () => document.querySelector("input")!;
const press = async (typed: string) => {
  box().value = typed;
  box().dispatchEvent(new Event("input"));
  document.querySelector("button")!.click();
  await new Promise((r) => setTimeout(r, 20));
};
const imported = async () => (await vault.kept("solana"))?.imported;

beforeEach(async () => {
  await new Promise((ok) => (indexedDB.deleteDatabase("roof-quickstake").onsuccess = ok));
  document.body.innerHTML = "";
  said.mockClear();
  vi.spyOn(window.parent, "postMessage").mockImplementation(said);
  await vault.keep({ pool: "solana", kind: "solana", address: ADDRESS, covered: "P", amount6: "1" }, "w");
  showCheck("solana", ADDRESS, "https://roof.money");
});

it("says what is wrong and marks nothing, then takes the right one and tells roof.money only", async () => {
  await press("a".repeat(Q.import.min_chars - 1));
  expect([document.querySelector("button")!.disabled, said.mock.calls.length]).toEqual([true, 0]);
  await press("zzzzz");
  expect(document.body.textContent).toContain(T.import.wrong);
  expect([await imported(), said.mock.calls.length]).toEqual([undefined, 0]);
  await press("sgAsU");
  expect(await imported()).toBe(true);
  expect(said.mock.calls).toEqual([[IMPORTED, "https://roof.money"]]);
});
it("clears a pasted secret at once, and never shows the address itself", async () => {
  await press("one two three four five six seven eight nine ten eleven twelve");
  expect(box().value).toBe("");
  expect(document.body.textContent).toContain(T.import.secret);
  expect(document.body.outerHTML).not.toContain(ADDRESS.slice(-4));
  expect(await imported()).toBeUndefined();
});
it("the browser may not remember, correct or spell-check what is typed", () => {
  expect(["autocomplete", "spellcheck", "autocorrect", "autocapitalize"].map((a) => box().getAttribute(a))).toEqual(["off", "false", "off", "off"]);
});
it("another tab made another wallet: says so, marks nothing", async () => {
  await vault.keep({ pool: "solana", kind: "solana", address: "OTHER", covered: "P", amount6: "1" }, "w2");
  await press("sgAsU");
  expect(document.body.textContent).toContain(T.errors.STAKING_WALLET_CHANGED);
  expect(await imported()).toBeUndefined();
});
