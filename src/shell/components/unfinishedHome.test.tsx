// @vitest-environment happy-dom
// The panel asks the server for transfers on connect, and only offers one the chain says hasn't arrived.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { finishing } from "../lib/pendingHome";
import type { HomeDetail } from "../lib/homeDetail";
import { UnfinishedHome } from "./UnfinishedHome";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
let root: Root;
const page = () => document.body.textContent ?? "";
const finish = vi.fn(async (tx: string) => finishing("stellar", "0x1", tx, async () => "ok"));
const ETH = 10n ** 15n;
const detail = vi.fn(async (): Promise<HomeDetail> => ({ kind: "evm", usdc6: 1_800_000n, eth: { need: ETH, has: 2n * ETH } }));
const arrived = { here: true, ready: false, early: null } as Record<string, boolean | null>;
const look = async (tx: string) => arrived[tx];

async function show(txs: string[], address = "0xA") {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ txs }))));
  await act(async () => {
    root.render(<UnfinishedHome pool="stellar" address={address} api="" arrived={look} finish={finish} detail={detail} say={String} />);
    await new Promise((r) => setTimeout(r, 30));
  });
}
beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = "<div id=r></div>";
  root = createRoot(document.getElementById("r")!);
});
afterEach(() => act(() => root.unmount()));

it("offers one that is ready, receives it, and never offers it again", async () => {
  await show(["ready"], "0x1");
  expect(page()).toContain("Receive my USDC");
  await act(async () => { document.querySelector("button")!.click(); await new Promise((r) => setTimeout(r, 10)); });
  expect(finish).toHaveBeenCalledWith("ready", expect.anything());
  expect(page()).toBe("Done. 1.8 USDC is in your wallet.");
  await show([], "0x1b");
  expect(page()).toBe("");
});
it("says nothing about one that arrived, or that Circle hasn't confirmed", async () => {
  await show(["here", "early"], "0x2");
  expect(page()).toBe("");
});
it("says how much and what it costs, and can't be hidden", async () => {
  await show(["ready"], "0x3");
  expect(page()).toContain("1.8 USDC is waiting");
  expect(page()).toContain("up to about 0.001 ETH");
  expect(document.querySelectorAll("button")).toHaveLength(1);
});
it("too little ETH: warns, and still lets the wallet decide", async () => {
  detail.mockResolvedValueOnce({ kind: "evm", usdc6: null, eth: { need: ETH, has: 5n } });
  await show(["ready"], "0x4");
  expect(page()).toContain("Add ETH first");
  expect(document.querySelector("button")!.disabled).toBe(false);
});
it("without the numbers the box still works", async () => {
  detail.mockRejectedValueOnce(new Error("down"));
  await show(["ready"], "0x5");
  expect(page()).toContain("USDC you took out is waiting");
});
