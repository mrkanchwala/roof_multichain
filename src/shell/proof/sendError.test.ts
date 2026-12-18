import { describe, expect, it } from "vitest";

import { SEND_FAILED, sendFailureText } from "./sendError";

describe("sendFailureText", () => {
  it("names the common reasons", () => {
    expect(sendFailureText(new Error("User rejected the request."))).toBe(SEND_FAILED.cancelled);
    expect(sendFailureText(new Error("Transaction simulation failed: insufficient lamports"))).toBe(SEND_FAILED.noFunds);
    expect(sendFailureText(new Error("Attempt to debit an account but found no record of a prior credit."))).toBe(SEND_FAILED.noFunds);
    expect(sendFailureText(new Error("x", { cause: "only SAFU pool transactions are relayed" }))).toBe(SEND_FAILED.refused);
  });
  it("falls back to the general line, never echoing the raw error", () => {
    const out = sendFailureText(new Error("fetch failed https://rpc.example/abc"));
    expect(out).toBe(SEND_FAILED.other);
    expect(out).not.toMatch(/http|example/);
  });
});
