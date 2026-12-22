import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmSolana } from "./solana-confirm";

const say = { failed: "failed", slow: "slow" };
const landed = { confirmationStatus: "confirmed", err: null };
/** Answers in order, the last one forever; an Error is a check that couldn't be made. */
function rpcWith(...answers: (Error | typeof landed | { confirmationStatus: string; err: unknown } | null)[]) {
  let n = 0;
  return { getSignatureStatuses: () => ({ send: async () => {
    const a = answers[Math.min(n++, answers.length - 1)];
    if (a instanceof Error) throw a;
    return { value: [a] };
  } }) };
}
/** The outcome, with the waits skipped. */
async function outcome(p: Promise<unknown>) {
  const done = p.catch((e: Error) => `threw ${e.message}`);
  await vi.runAllTimersAsync();
  return done;
}

describe("confirmSolana", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("a failed status check is not a failed transaction (B42)", async () => {
    expect(await outcome(confirmSolana(rpcWith(new Error("429"), null, landed), "sig", say))).toBe("sig");
  });
  it("a transaction that failed on chain says so", async () => {
    expect(await outcome(confirmSolana(rpcWith({ confirmationStatus: "confirmed", err: {} }), "sig", say))).toBe("threw failed");
  });
  it("checks that never succeed end in 'not confirmed in time', not 'failed'", async () => {
    expect(await outcome(confirmSolana(rpcWith(new Error("503")), "sig", say))).toBe("threw slow");
  });
});
