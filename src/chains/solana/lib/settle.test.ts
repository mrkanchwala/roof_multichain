import { describe, expect, it } from "vitest";

import { settle } from "./reads";

describe("settle", () => {
  it("tells a failed read apart from an empty one", async () => {
    expect(await settle(Promise.resolve(null))).toEqual({ ok: true, value: null });
    expect(await settle(Promise.reject(new Error("dropped")))).toEqual({ ok: false });
  });
});
