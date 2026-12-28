import { expect, it } from "vitest";
import { feeText } from "./amounts";

it("shows a fee in 3 digits, rounded up, never as zero", () => {
  expect(feeText(12_340_000_000_001n, 18)).toBe("0.0000124");
  expect(feeText(8_123_456n, 9)).toBe("0.00813");
  expect(feeText(25_000_000n, 7)).toBe("2.5");
  expect(feeText(0n, 9)).toBe("0");
});
