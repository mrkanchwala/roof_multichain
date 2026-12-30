// The kept wallet against a real browser database (fake-indexeddb), with two tabs at once.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import * as vault from "./vault";

const wallet = (address: string) => ({ pool: "solana", kind: "solana" as const, address, covered: "PAYER", amount6: "1" });

/** Kept, and in the user's own app: only then may a send start. */
const imported = async (address: string, words = `words of ${address}`) => { await vault.keep(wallet(address), words); await vault.markImported("solana", address); };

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
      await imported("A");
      const [sent, replaced] = await Promise.allSettled([vault.update("solana", "A", { stage: "funding" }), vault.keep(wallet("B"), "words of B")]);
      expect([sent.status, replaced.status].filter((s) => s === "fulfilled")).toHaveLength(1);
      const now = (await vault.kept("solana"))!;
      expect(now.address).toBe(sent.status === "fulfilled" ? "A" : "B");
      expect(await vault.readWords("solana", now.address)).toBe(`words of ${now.address}`);
    }
  });
  it("never lets progress go back, so a paid wallet can't be replaced, and never takes 'saved' from outside", async () => {
    await imported("A");
    await vault.update("solana", "A", { stage: "funded" });
    expect((await vault.update("solana", "A", { stage: "made", backedUp: true } as never)).stage).toBe("funded");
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
  it("starts no send before the wallet is in the user's own app, and the main page can't say it is", async () => {
    await vault.keep(wallet("A"), "words of A");
    for (const stage of ["funding", "funded", "staked", "added"] as const) {
      await expect(vault.update("solana", "A", { stage, imported: true } as never)).rejects.toThrow("NOT_IMPORTED");
    }
    expect((await vault.kept("solana"))?.stage).toBe("made");
    await expect(vault.markImported("solana", "B")).rejects.toThrow("STAKING_WALLET_CHANGED");
    await vault.markImported("solana", "A");
    expect((await vault.update("solana", "A", { stage: "funding" })).stage).toBe("funding");
  });
  it("uses an unpaid wallet again for a new amount or payer, still imported, and never one with money", async () => {
    await imported("A");
    const again = { pool: "solana", kind: "solana" as const, covered: "OTHER", amount6: "2" };
    expect(await vault.reuse(again)).toMatchObject({ address: "A", covered: "OTHER", amount6: "2", imported: true });
    expect(await vault.readWords("solana", "A")).toBe("words of A");
    expect(await vault.reuse({ ...again, kind: "evm" })).toBeNull();
    expect(await vault.reuse({ ...again, covered: "A" })).toBeNull(); // it can't pay for itself
    await vault.update("solana", "A", { stage: "funding" });
    expect(await vault.reuse(again)).toBeNull();
  });
  it("at page load deletes the copy of an imported wallet only once it is staked and covered", async () => {
    await imported("A");
    for (const stage of ["funding", "funded", "staked"] as const) {
      await vault.update("solana", "A", { stage });
      expect(await vault.open("solana")).toMatchObject({ backedUp: false });
      expect(await vault.readWords("solana", "A")).toBe("words of A");
    }
    await vault.update("solana", "A", { stage: "added" });
    expect(await vault.open("solana")).toMatchObject({ address: "A", backedUp: true });
    expect(await vault.readWords("solana", "A")).toBeNull();
  });
  it("keeps an older wallet that was never checked, however far its stake is", async () => {
    const old = { ...wallet("A"), stage: "added" as const, backedUp: false, imported: true, updatedAt: 1 };
    await vault.moveIn(old, "words of A"); // "imported" from the main page is not believed
    expect(await vault.open("solana")).toMatchObject({ backedUp: false, imported: false });
    expect(await vault.readWords("solana", "A")).toBe("words of A");
    await expect(vault.keep(wallet("B"), "words of B")).rejects.toThrow("STAKING_WALLET_EXISTS");
  });
  it("an imported wallet whose stake is in makes room for the next one", async () => {
    await imported("A");
    await vault.update("solana", "A", { stage: "funded" });
    await expect(vault.keep(wallet("B"), "words of B")).rejects.toThrow("STAKING_WALLET_EXISTS");
    await vault.update("solana", "A", { stage: "staked" });
    expect((await vault.keep(wallet("B"), "words of B")).imported).toBeUndefined();
  });
});
