import { describe, expect, it } from "vitest";
import fixtures from "./signInMessage.fixtures.json";
import { buildSignIn } from "./signInMessage";
import type { SignInKind } from "./site";

describe("sign-in text (B52, 15 Dec)", () => {
  for (const c of fixtures.cases) {
    it(`matches the claim API byte for byte: ${c.name}`, () => {
      expect(buildSignIn(c.kind as SignInKind, c.address, c.nonce, c.issued_at, c.chain_id ?? undefined)).toBe(c.text);
    });
  }

  it("says what it does in plain words", () => {
    const text = fixtures.cases[0].text;
    expect(text).toContain("does not move funds");
    expect(text).not.toContain("SAFU_");
  });
});
