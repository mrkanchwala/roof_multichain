import { afterEach, describe, expect, it, vi } from "vitest";

import { READ_TTL_MS, forgetReads, refreshSoon, shared } from "./reads";

// B52 18 Dec: two panels re-read the same stake on every pool tick and one open page went over
// Cloudflare's 30 requests per 10 s. Each wallet read is now made once and shared.
describe("shared wallet reads", () => {
  afterEach(() => {
    forgetReads();
    vi.useRealTimers();
  });

  it("makes one request for every caller until it is READ_TTL_MS old", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => 1);
    await Promise.all([shared("stake:A", load), shared("stake:A", load)]);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(READ_TTL_MS + 1);
    await shared("stake:A", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not keep a failed read", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("429")).mockResolvedValue(2);
    await expect(shared("stake:B", load)).rejects.toThrow("429");
    expect(await shared("stake:B", load)).toBe(2);
  });

  it("re-reads after a send (refreshSoon), never shows the pre-send stake", async () => {
    vi.useFakeTimers();
    let n = 0;
    const load = vi.fn(async () => ++n);
    expect(await shared("stake:C", load)).toBe(1);
    refreshSoon(() => undefined);
    expect(await shared("stake:C", load)).toBe(2);
  });
});
