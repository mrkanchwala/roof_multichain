import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./http";
import { clearStakerPasses, withStakerPass } from "./stakerSession";

const inS = (s: number) => Math.floor(Date.now() / 1000) + s;

describe("withStakerPass (B52: one signature per visit)", () => {
  afterEach(() => clearStakerPasses());

  it("signs once, then reuses the pass for later calls", async () => {
    const getPass = vi.fn(async () => ({ session: "p1", expiresAt: inS(900) }));
    const call = vi.fn(async (s: string) => s);
    expect(await withStakerPass("k", getPass, call)).toBe("p1");
    expect(await withStakerPass("k", getPass, call)).toBe("p1");
    expect(getPass).toHaveBeenCalledTimes(1);
  });

  it("asks again when the pass is about to run out", async () => {
    const getPass = vi.fn()
      .mockResolvedValueOnce({ session: "old", expiresAt: inS(10) })
      .mockResolvedValueOnce({ session: "new", expiresAt: inS(900) });
    await withStakerPass("k", getPass, async (s) => s);
    expect(await withStakerPass("k", getPass, async (s) => s)).toBe("new");
  });

  it("a cached pass the server refuses (restart) gets one fresh signature and one retry", async () => {
    const getPass = vi.fn()
      .mockResolvedValueOnce({ session: "stale", expiresAt: inS(900) })
      .mockResolvedValueOnce({ session: "fresh", expiresAt: inS(900) });
    await withStakerPass("k", getPass, async (s) => s);
    const call = vi.fn(async (s: string) => {
      if (s === "stale") throw new ApiError(401, "SESSION_INVALID");
      return s;
    });
    expect(await withStakerPass("k", getPass, call)).toBe("fresh");
    expect(getPass).toHaveBeenCalledTimes(2);
  });

  it("never loops: a 401 on a fresh pass, or any other error, is thrown", async () => {
    const getPass = vi.fn(async () => ({ session: "p", expiresAt: inS(900) }));
    await expect(withStakerPass("k", getPass, async () => { throw new ApiError(401, "x"); })).rejects.toThrow("x");
    expect(getPass).toHaveBeenCalledTimes(1);
    await expect(withStakerPass("k", getPass, async () => { throw new ApiError(409, "taken"); })).rejects.toThrow("taken");
  });

  it("keeps passes apart per pool and staker", async () => {
    const getPass = vi.fn(async () => ({ session: "p", expiresAt: inS(900) }));
    await withStakerPass("a", getPass, async (s) => s);
    await withStakerPass("b", getPass, async (s) => s);
    expect(getPass).toHaveBeenCalledTimes(2);
  });
});
