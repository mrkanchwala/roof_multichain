import { expect, it, vi } from "vitest";

vi.mock("../../proof/phoneLinks", () => ({ isPhone: () => true }));
vi.mock("../../../chains/shared/solana-wallet", () => ({ solanaWallets: () => [] }));
const { phoneWalletsShown } = await import("./PhoneWallets");

it("Phantom and Solflare are offered on the Solana pool only", () => {
  expect([phoneWalletsShown({ native: "solana" }), phoneWalletsShown({ native: "stellar" })]).toEqual([true, false]);
});
