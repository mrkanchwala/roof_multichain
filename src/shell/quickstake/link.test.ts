import { describe, expect, it } from "vitest";
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import { makesNewWallet, quickHref } from "./link";

describe("home page to /stake", () => {
  it("only a wallet that covers nothing yet makes a new staking wallet", () => {
    expect(makesNewWallet("Phantom", 0)).toBe(true);
    expect(makesNewWallet("Phantom", 1)).toBe(false);
    expect(makesNewWallet(LOCAL_NAME, 0)).toBe(false);
  });
  it("carries the pool and the amount", () => {
    expect(quickHref("solana", " 100 ")).toBe("/stake?chain=solana&amount=100");
  });
});
