// @vitest-environment happy-dom
// After a reload: the same wallet comes back without a popup, or nothing does.
import { beforeEach, expect, it, vi } from "vitest";

const stillThere = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./stellar-wallet", () => ({ STELLAR_NAME: "Stellar wallet", stellarStillThere: stillThere }));

import type { Reconnected } from "./reconnect";
import { lastWallet, reconnect, rememberWallet } from "./reconnect";

const ME = "0x52908400098527886E0F7030069857D2E4169EE7";
const nets = { evm: { chainId: 1, label: "Ethereum" }, stellar: { network: "public", signMessageOnly: false } } as const;
const asked: string[] = [];
let accounts = [ME.toLowerCase()];
let chain = "0x1";
const back = (kind: "evm" | "stellar", id: string) => new Promise<Reconnected | null>((ok) => reconnect({ kind, id, address: ME }, nets, ok));

beforeEach(() => {
  localStorage.clear();
  asked.length = 0;
  accounts = [ME.toLowerCase()];
  chain = "0x1";
  (window as unknown as { ethereum: unknown }).ethereum = { request: async ({ method }: { method: string }) => {
    asked.push(method);
    return method === "eth_accounts" ? accounts : chain;
  } };
});

it("an Ethereum wallet comes back, asking it nothing that opens a popup", async () => {
  expect((await back("evm", "Browser wallet"))?.address).toBe(ME);
  expect(asked).toEqual(["eth_accounts", "eth_chainId"]);
});
it("not when the wallet no longer shares that address, or is on another network", async () => {
  accounts = [];
  expect(await back("evm", "Browser wallet")).toBeNull();
  accounts = [ME];
  chain = "0xaa36a7";
  expect(await back("evm", "Browser wallet")).toBeNull();
});
it("a Stellar wallet comes back only while its extension is there", async () => {
  expect((await back("stellar", "freighter"))?.kind).toBe("stellar");
  stillThere.mockResolvedValueOnce(false);
  expect(await back("stellar", "freighter")).toBeNull();
});
it("each pool remembers its own, and junk in storage is nothing", () => {
  rememberWallet("solana", { kind: "evm", id: "X", address: ME });
  expect(lastWallet("solana")?.id).toBe("X");
  expect(lastWallet("stellar")).toBeNull();
  localStorage.setItem("roof-last-wallet:stellar", "Phantom");
  expect(lastWallet("stellar")).toBeNull();
});
