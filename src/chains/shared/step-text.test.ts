// While the wallet made here moves its own USDC, the page never asks the user to approve something in a wallet app
// (founder's Stellar test, 29 Dec 2026).
import { afterEach, expect, it, vi } from "vitest";
import { openLocalWallet, stepText } from "./local-wallet";
import type { LocalWallet } from "./local-wallet";
import { evmBurn, evmClientFor } from "./evm-cctp";
import type { EvmNet } from "./evm-cctp";

const ME = "0x00000000000000000000000000000000000000aa";
const NET = { chainId: 11155111, rpcs: ["http://localhost:1"], usdc: ME, tokenMessenger: ME, messageTransmitter: ME } as EvmNet;
const BURN = { amount6: 5n, destDomain: 5, recipient32: `0x${"0".repeat(64)}`, caller32: `0x${"0".repeat(64)}`, maxFee: 1n, finality: 1000 } as const;
const steps = async () => {
  const c = evmClientFor(NET);
  vi.spyOn(c, "readContract").mockResolvedValue(0n as never);
  vi.spyOn(c, "getTransactionReceipt").mockResolvedValue({ status: "success" } as never);
  const said: string[] = [];
  await evmBurn(NET, { address: ME, request: async () => "0xhash" }, BURN, (m) => said.push(m));
  return said;
};
afterEach(() => { openLocalWallet(null); vi.restoreAllMocks(); });

it("the user's own wallet app is asked, twice", async () => {
  const said = await steps();
  expect(said).toHaveLength(2);
  expect(said[0]).toContain("Step 1 of 2: approve USDC in your wallet");
  expect(said[1]).toContain("Step 2 of 2: confirm the transfer in your wallet");
});
it("the wallet made here: nothing to approve, on every step", async () => {
  openLocalWallet({ kind: "evm", address: ME } as LocalWallet);
  expect(new Set(await steps())).toEqual(new Set(["Moving your USDC. Nothing to approve."]));
});
it("another wallet being open here changes nothing for the user's own", () => {
  openLocalWallet({ kind: "evm", address: "0xother" } as LocalWallet);
  expect(stepText(ME, "ask")).toBe("ask");
});
