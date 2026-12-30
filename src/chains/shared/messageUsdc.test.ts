import { expect, it } from "vitest";
import { messageUsdc } from "./evm-cctp";

const word = (n: bigint) => n.toString(16).padStart(64, "0");
/** Header (148 bytes), then version, token, recipient, amount, sender, fee cap, fee taken, expiry. */
const message = (amount: bigint, fee: bigint) =>
  `0x${"00".repeat(148)}00000001${word(9n)}${word(8n)}${word(amount)}${word(7n)}${word(500_000n)}${word(fee)}${word(0n)}`;

it("reads what arrives: the amount less the fee Circle took", () => {
  expect(messageUsdc(message(3_000_000n, 0n))).toBe(3_000_000n);
  expect(messageUsdc(message(3_000_000n, 1_200n))).toBe(2_998_800n);
});
it("says nothing about a message it can't read", () => {
  for (const m of ["", "0x01", "0xzz", message(3n, 0n).slice(0, 600), message(1n, 2n)]) expect(messageUsdc(m)).toBeNull();
});
