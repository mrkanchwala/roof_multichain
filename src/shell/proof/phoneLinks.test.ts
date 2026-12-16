import { describe, expect, it } from "vitest";
import type { Wallet } from "../lib/site";
import { byRegistry, codeFromPath, isPhone, payUri, sendLink, walletsFor } from "./phoneLinks";
import type { ProofNet, ProofTarget } from "./types";

const WALLETS: Wallet[] = [
  { id: "metamask", name: "MetaMask", chains: ["eth", "sepolia"], phone: "send_link", link: "https://metamask.app.link/send/{to}@{chain_id}?value={value}", desktop: "MetaMask" },
  { id: "trust", name: "Trust", chains: ["eth"], phone: "walletconnect", link: "trust://", desktop: "Trust" },
  { id: "phantom", name: "Phantom", chains: ["solana"], phone: "deeplink", link: "https://phantom.app/ul/v1", desktop: "Phantom" },
];
const NET: ProofNet = {
  solana: { rpc: "", walletChain: "solana:devnet" },
  evmChainId: { eth: 1, sepolia: 11155111 },
  stellar: { horizon: "", passphrase: "Test SDF Network ; September 2015" },
};
const eth: ProofTarget = { chain: "sepolia", wallet: "0x" + "a".repeat(40), amount: "0.000001", asset: "ETH" };

describe("covered-wallet send options (B52 registry)", () => {
  it("lists the chain's wallets in registry order, no in-app browser links", () => {
    expect(walletsFor("eth", WALLETS).map((w) => w.id)).toEqual(["metamask", "trust"]);
    expect(walletsFor("solana", WALLETS).map((w) => w.id)).toEqual(["phantom"]);
  });

  it("fills MetaMask's send link with the address, chain id and value in wei", () => {
    expect(sendLink(WALLETS[0], eth, NET)).toBe(`https://metamask.app.link/send/${eth.wallet}@11155111?value=1000000000000`);
    expect(sendLink(WALLETS[1], eth, NET)).toBeNull();
  });

  it("gives each chain its standard payment link for the QR code", () => {
    expect(payUri(eth, NET)).toBe(`ethereum:${eth.wallet}@11155111?value=1000000000000`);
    expect(payUri({ ...eth, chain: "solana", wallet: "So1", amount: "0.000123", asset: "SOL" }, NET)).toBe("solana:So1?amount=0.000123");
    expect(payUri({ ...eth, chain: "stellar", wallet: "GABC", amount: "0.0000123", asset: "XLM" }, NET))
      .toBe("web+stellar:pay?destination=GABC&amount=0.0000123&network_passphrase=Test+SDF+Network+%3B+September+2015");
  });

  it("puts listed extensions first, in registry order", () => {
    const found = [{ name: "Some Wallet" }, { name: "Trust Wallet" }, { name: "MetaMask" }];
    expect(byRegistry(found, "eth", WALLETS).map((w) => w.name)).toEqual(["MetaMask", "Trust Wallet", "Some Wallet"]);
  });

  it("reads the code from the proof page address only", () => {
    expect(codeFromPath("/prove/" + "b".repeat(32))).toBe("b".repeat(32));
    expect(codeFromPath("/prove/xyz")).toBeNull();
    expect(codeFromPath("/faq")).toBeNull();
  });

  it("tells a phone from a computer", () => {
    expect(isPhone("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(true);
    expect(isPhone("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")).toBe(false);
  });
});
