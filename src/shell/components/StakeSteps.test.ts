import { describe, expect, it } from "vitest";
import { coverRows, coverStatus, shortAddr, withdrawBlock } from "./StakeSteps";

const row = (k: string) => ({ key: k, label: "Solana", addr: k });

describe("coverStatus", () => {
  it("never shows green without a stake or without the pool's own count", () => {
    expect(coverStatus(false, 2, 3)).toEqual({ text: "Not covered: no active stake", cls: "" });
    expect(coverStatus(false, 0, 3)).toEqual({ text: "0/3", cls: "" });
    expect(coverStatus(false, null, 3)).toEqual({ text: "0/3", cls: "" });
    expect(coverStatus(true, null, 3)).toEqual({ text: "Checking…", cls: "" });
  });
  it("is amber at 0 and green from 1 (MM 16 Dec: N/M covered)", () => {
    expect(coverStatus(true, 0, 2)).toEqual({ text: "0/2 covered", cls: "warn" });
    expect(coverStatus(true, 1, 2)).toEqual({ text: "1/2 covered", cls: "ok" });
  });
});

describe("coverRows", () => {
  it("cuts a stale browser list to the pool's count", () => {
    expect(coverRows([row("a"), row("b")], 1).rows.map((r) => r.key)).toEqual(["a"]);
  });
  it("adds unnamed rows for wallets this browser can't name", () => {
    const { rows, unnamed } = coverRows([row("a")], 3);
    expect(unnamed).toBe(2);
    expect(rows.map((r) => r.label)).toEqual(["Solana", "Wallet 2", "Wallet 3"]);
  });
  it("keeps the browser list while the count is unknown", () => {
    expect(coverRows([row("a")], null)).toEqual({ rows: [row("a")], unnamed: 0 });
  });
});

it("a withdrawal says why it's blocked before the click", () => {
  expect(withdrawBlock(false, null)).toBeNull();
  expect(withdrawBlock(true, null)).toBe("You can't withdraw while a claim is open.");
  expect(withdrawBlock(false, new Date(2027, 11, 25))).toMatch(/locked until .*2027.* because its claim was cancelled/);
});

it("shortAddr keeps first and last 4", () => {
  expect(shortAddr("7ggVh5ENabcdefgh2czd")).toBe("7ggV…2czd");
  expect(shortAddr("short")).toBe("short");
});
