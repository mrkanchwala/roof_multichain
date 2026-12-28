import { beforeEach, describe, expect, it, vi } from "vitest";
import { finishing, forgetHome, waitingHome } from "./pendingHome";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
});
const no = async () => Promise.reject(new Error("User rejected"));
beforeEach(() => store.clear());

describe("transfers waiting for their last signature", () => {
  it("remembers one that was refused, for that wallet and pool only, until it is through", async () => {
    await expect(finishing("stellar", "A", "tx1", no)).rejects.toThrow("rejected");
    expect([waitingHome("stellar", "A"), waitingHome("stellar", "B"), waitingHome("solana", "A")]).toEqual(["tx1", null, null]);
    expect(await finishing("stellar", "A", "tx1", async () => "ok")).toBe("ok");
    expect(waitingHome("stellar", "A")).toBeNull();
    expect(store.size).toBe(0);
  });
  it("is saved before the step starts, and not offered while it runs", async () => {
    await finishing("stellar", "A", "tx1", async () => {
      expect([...store.values()]).toEqual(['["tx1"]']);
      expect(waitingHome("stellar", "A")).toBeNull();
    });
  });
  it("keeps several, oldest first, and can be hidden", async () => {
    for (const tx of ["tx1", "tx2"]) await finishing("stellar", "A", tx, no).catch(() => undefined);
    expect(waitingHome("stellar", "A")).toBe("tx1");
    forgetHome("stellar", "A", "tx1");
    expect(waitingHome("stellar", "A")).toBe("tx2");
  });
});
