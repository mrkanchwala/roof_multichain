import { describe, expect, it } from "vitest";
import type { Kept } from "../../keys/protocol";
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import { makesNewWallet, noteFor } from "./link";

describe("the way into quick stake", () => {
  it("only a wallet that covers nothing yet makes a new staking wallet", () => {
    expect(makesNewWallet("Phantom", 0, false)).toBe(true);
    expect(makesNewWallet("Phantom", 1, false)).toBe(false);
    expect(makesNewWallet(LOCAL_NAME, 0, false)).toBe(false);
  });
  it("a payout wallet that took everything out stakes again itself, also when it never covered a wallet", () => {
    expect(makesNewWallet("Phantom", 0, true)).toBe(false);
  });
});

it("the home page speaks up only while something is left for the user to do", () => {
  const say = (stage: Kept["stage"], more: Partial<Kept> = {}) => noteFor({ address: "A", stage, backedUp: false, ...more } as Kept)?.say ?? null;
  expect(say("made")).toBe("quiet");
  expect(say("staked")).toBe("unsaved"); // from before the check of the address
  expect([say("funding", { imported: true }), say("funded", { imported: true })]).toEqual(["unfinished", "unfinished"]);
  expect([say("staked", { imported: true }), say("added", { imported: true })]).toEqual(["quiet", "quiet"]);
  expect(say("added", { backedUp: true })).toBeNull();
});
