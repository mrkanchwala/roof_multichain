import { describe, expect, it } from "vitest";
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import { makesNewWallet } from "./link";

describe("the way into quick stake", () => {
  it("only a wallet that covers nothing yet makes a new staking wallet", () => {
    expect(makesNewWallet("Phantom", 0)).toBe(true);
    expect(makesNewWallet("Phantom", 1)).toBe(false);
    expect(makesNewWallet(LOCAL_NAME, 0)).toBe(false);
  });
});
