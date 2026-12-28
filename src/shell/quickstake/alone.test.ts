import { afterEach, describe, expect, it, vi } from "vitest";
import { alone } from "./alone";

/** The part of the browser's lock manager this uses. */
function locks() {
  const held = new Set<string>();
  return { request: async (name: string, _o: unknown, job: (l: object | null) => Promise<unknown>) => {
    if (held.has(name)) return job(null);
    held.add(name);
    try { return await job({}); } finally { held.delete(name); }
  } };
}
afterEach(() => vi.unstubAllGlobals());

describe("alone", () => {
  it("refuses a second tab while the first works, then lets it in", async () => {
    vi.stubGlobal("navigator", { locks: locks() });
    let done = () => {};
    const first = alone("solana", () => new Promise<void>((ok) => (done = ok)));
    const second = vi.fn(async () => 1);
    await expect(alone("solana", second)).rejects.toThrow("OTHER_TAB");
    expect(second).not.toHaveBeenCalled();
    expect(await alone("stellar", second)).toBe(1);
    done();
    await first;
    expect(await alone("solana", second)).toBe(1);
  });
  it("lets the next one in after a failure, and works in a browser without locks", async () => {
    vi.stubGlobal("navigator", { locks: locks() });
    await expect(alone("solana", async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(await alone("solana", async () => 2)).toBe(2);
    vi.stubGlobal("navigator", {});
    expect(await alone("solana", async () => 3)).toBe(3);
  });
});
