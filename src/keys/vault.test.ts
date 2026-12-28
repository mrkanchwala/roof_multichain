// The kept wallet against a real browser database (fake-indexeddb), with two tabs at once.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import * as vault from "./vault";

const wallet = (address: string) => ({ pool: "solana", kind: "solana" as const, address, covered: "PAYER", amount6: "1" });

beforeEach(async () => {
  await new Promise((ok) => (indexedDB.deleteDatabase("roof-quickstake").onsuccess = ok));
});

describe("vault", () => {
  it("gives the words back only for the wallet they open", async () => {
    await vault.keep(wallet("A"), "words of A");
    await vault.keep(wallet("B"), "words of B");
    expect(await vault.readWords("solana", "B")).toBe("words of B");
    for (const go of [() => vault.readWords("solana", "A"), () => vault.current("solana", "A"),
      () => vault.update("solana", "A", { stage: "funding" }), () => vault.forgetWords("solana", "A")]) {
      await expect(go()).rejects.toThrow("STAKING_WALLET_CHANGED");
    }
    expect((await vault.kept("solana"))?.stage).toBe("made");
  });
  it("never replaces a wallet a send was started for, even at the same moment", async () => {
    for (let i = 0; i < 20; i++) {
      await new Promise((ok) => (indexedDB.deleteDatabase("roof-quickstake").onsuccess = ok));
      await vault.keep(wallet("A"), "words of A");
      const [sent, replaced] = await Promise.allSettled([vault.update("solana", "A", { stage: "funding" }), vault.keep(wallet("B"), "words of B")]);
      expect([sent.status, replaced.status].filter((s) => s === "fulfilled")).toHaveLength(1);
      const now = (await vault.kept("solana"))!;
      expect(now.address).toBe(sent.status === "fulfilled" ? "A" : "B");
      expect(await vault.readWords("solana", now.address)).toBe(`words of ${now.address}`);
    }
  });
  it("never lets progress go back, so a paid wallet can't be replaced, and never takes 'saved' from outside", async () => {
    await vault.keep(wallet("A"), "words of A");
    await vault.update("solana", "A", { stage: "staked" });
    expect((await vault.update("solana", "A", { stage: "made", backedUp: true } as never)).stage).toBe("staked");
    expect((await vault.kept("solana"))?.backedUp).toBe(false);
    await expect(vault.keep(wallet("B"), "words of B")).rejects.toThrow("STAKING_WALLET_EXISTS");
    expect(await vault.readWords("solana", "A")).toBe("words of A");
  });
  it("deletes the words for good, and keeps the public facts", async () => {
    await vault.keep(wallet("A"), "words of A");
    expect((await vault.forgetWords("solana", "A")).backedUp).toBe(true);
    expect(await vault.readWords("solana", "A")).toBeNull();
    expect((await vault.kept("solana"))?.address).toBe("A");
  });
});
