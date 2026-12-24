import { describe, expect, it } from "vitest";
import { reloadWhenStale } from "./stalePage";

function setup(store?: Pick<Storage, "getItem" | "setItem">) {
  const target = new EventTarget();
  const kept = new Map<string, string>();
  const state = { reloads: 0, at: 1_000_000 };
  reloadWhenStale(
    target,
    store ?? { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
    () => void state.reloads++,
    () => state.at,
  );
  return { state, fail: () => target.dispatchEvent(new Event("vite:preloadError")) };
}

describe("a tab older than the live release", () => {
  it("reloads once, not in a loop, and again for a later release", () => {
    const { state, fail } = setup();
    fail();
    fail();
    expect(state.reloads).toBe(1);
    state.at += 60_000;
    fail();
    expect(state.reloads).toBe(2);
  });

  it("does not reload without storage", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => undefined };
    const { state, fail } = setup(blocked);
    fail();
    expect(state.reloads).toBe(0);
  });
});
