import { expect, it } from "vitest";
import { lowFee } from "./coin";

const purse = (coin: bigint) => ({ usdc6: 0n, coin, coinNeeded: 1_234_567_000_000_000n, fee: 0n });

it("says how much ETH is needed (rounded up) and there (rounded down), only when it is too little", () => {
  expect(lowFee("evm", purse(269_900_000_000_000n))).toBe("You need 0.00124 ETH in this wallet for network fees. It has 0.000269 ETH.");
  expect(lowFee("evm", purse(0n))).toContain("It has 0 ETH");
  expect(lowFee("evm", purse(1_234_567_000_000_000n))).toBeNull();
  expect(lowFee("evm", null)).toBeNull();
});
