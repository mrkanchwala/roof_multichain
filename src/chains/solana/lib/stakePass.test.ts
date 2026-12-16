import { describe, expect, it } from "vitest";
import { memoInstruction, newStakeSecret } from "./stakePass";

describe("stake pass memo (B52, 15 Dec)", () => {
  it("commits to the secret with sha256, like the claim API's memo_for", async () => {
    const { secret, memo } = await newStakeSecret();
    const bytes = new Uint8Array(secret.match(/../g)!.map((h) => parseInt(h, 16)));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    expect(memo).toBe(Array.from(digest, (x) => x.toString(16).padStart(2, "0")).join(""));
    expect(secret).toHaveLength(64);
  });

  it("is a fresh secret each stake", async () => {
    expect((await newStakeSecret()).secret).not.toBe((await newStakeSecret()).secret);
  });

  it("puts the memo text in a Memo instruction with no accounts", () => {
    const ix = memoInstruction("ab");
    expect(new TextDecoder().decode(ix.data)).toBe("ab");
    expect(ix.accounts).toEqual([]);
  });
});
