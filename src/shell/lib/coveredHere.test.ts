import { describe, expect, it } from "vitest";

import { COVERED_STORE, isCoveredHere, notCovered } from "./coveredHere";

function store(entries: Record<string, unknown>): Storage {
  const keys = Object.keys(entries);
  return {
    length: keys.length,
    key: (i: number) => keys[i] ?? null,
    getItem: (k: string) => (k in entries ? JSON.stringify(entries[k]) : null),
  } as unknown as Storage;
}

describe("isCoveredHere", () => {
  const s = store({
    [`${COVERED_STORE.solana}0xstaker`]: [{ chain: "sepolia", wallet: "0x98AbC" }],
    [`${COVERED_STORE.stellar}GSTAKER`]: [{ wallet: "GCOVERED" }],
    other: [{ wallet: "0xNOT" }],
  });
  it("finds a covered wallet from either pool, any case", () => {
    expect(isCoveredHere("0x98abc", s)).toBe(true);
    expect(isCoveredHere("GCOVERED", s)).toBe(true);
  });
  it("ignores unrelated keys and unknown wallets", () => {
    expect(isCoveredHere("0xnot", s)).toBe(false);
    expect(isCoveredHere("0xstaker", s)).toBe(false);
  });
});

describe("notCovered", () => {
  it("passes a wallet that isn't covered here", () => {
    expect(notCovered("0xFRESH", "Rainbow")).toBe("0xFRESH");
  });
});
