import { describe, expect, it } from "vitest";
import { baseUnits } from "./units";

describe("baseUnits", () => {
  it("matches the backend's challenge amounts exactly", () => {
    expect(baseUnits("solana", "0.004821")).toBe(4_821_000n);
    expect(baseUnits("sepolia", "0.00004821")).toBe(4821n * 10n ** 10n);
    expect(baseUnits("stellar", "0.0004821")).toBe(4821n);
  });
});
