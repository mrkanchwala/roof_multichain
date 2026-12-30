// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
const inits = vi.hoisted(() => [] as { modules: { productId: string }[] }[]);
vi.mock("@creit.tech/stellar-wallets-kit", async (real) => ({ ...(await real<object>()), StellarWalletsKit: { init: (o: never) => inits.push(o) } }));
// These pull in CommonJS packages the test runner can't load by name.
vi.mock("@creit.tech/stellar-wallets-kit/modules/varial", () => ({ VARIAL_ID: "varial", VarialModule: class { productId = "varial"; } }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/hotwallet", () => ({ HotWalletModule: class { productId = "hot-wallet"; } }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/lobstr", () => ({ LobstrModule: class { productId = "lobstr"; } }));
import { stellarExtensionModules, useKit } from "./stellar-wallet";

const listed = () => inits.at(-1)?.modules.map((m) => m.productId) ?? [];

it("MetaMask is listed on mainnet for both kinds of pool, and never on testnet, where it can't sign", () => {
  for (const signMessageOnly of [true, false]) {
    useKit({ network: "public", signMessageOnly });
    expect(listed()).toContain("metamask");
    useKit({ network: "testnet", signMessageOnly });
    expect(listed()).not.toContain("metamask");
    expect(listed()).toContain("lobstr");
  }
  expect(stellarExtensionModules("public").map((m) => m.productId)).toContain("metamask");
  expect(stellarExtensionModules("testnet").map((m) => m.productId)).not.toContain("metamask");
});
