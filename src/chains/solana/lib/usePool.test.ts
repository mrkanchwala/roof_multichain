import { describe, expect, it } from "vitest";

import { afterFailedRead, FAILS_BEFORE_NOTICE, type Snapshot } from "./usePool";

describe("afterFailedRead", () => {
  const good: Snapshot = { pool: null, error: false, now: 1 };
  it("keeps quiet for a blip and shows the notice from the Nth failure in a row", () => {
    for (let n = 1; n < FAILS_BEFORE_NOTICE; n++) expect(afterFailedRead(good, n).error).toBe(false);
    expect(afterFailedRead(good, FAILS_BEFORE_NOTICE).error).toBe(true);
  });
  it("keeps the last good numbers", () => {
    expect(afterFailedRead(good, 1).now).toBe(1);
  });
});
