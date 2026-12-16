import { describe, expect, it } from "vitest";
import { codeFromPath, isPhone, phoneLinks } from "./phoneLinks";

const URL_ = "https://safustaking.com/prove/" + "a".repeat(32);
const WALLETS = [
  { id: "phantom", name: "Phantom", chains: ["solana", "eth"], link: "https://phantom.com/ul/browse/{url}?ref={ref}" },
  { id: "metamask", name: "MetaMask", chains: ["eth"], link: "https://metamask.app.link/dapp/{bare}" },
];

describe("phone proof links", () => {
  it("gives each wallet of the chain its own app link, so the tapped app opens (not the first installed)", () => {
    const sol = phoneLinks("solana", URL_, WALLETS);
    expect(sol.map((l) => l.id)).toEqual(["phantom"]);
    expect(sol[0].href.startsWith("https://phantom.com/ul/browse/https%3A%2F%2Fsafustaking.com%2Fprove%2F")).toBe(true);
    const eth = phoneLinks("eth", URL_, WALLETS);
    expect(eth.find((l) => l.id === "metamask")?.href).toBe("https://metamask.app.link/dapp/safustaking.com/prove/" + "a".repeat(32));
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
