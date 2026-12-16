import { afterEach, describe, expect, it, vi } from "vitest";

const postJson = vi.fn();
vi.mock("./http", async (orig) => ({ ...(await orig<typeof import("./http")>()), postJson: (...a: unknown[]) => postJson(...a) }));

const { clearConnectSignIn, holdConnectSignIn, usableUntil } = await import("./connectSignIn");
const { passFromConnect } = await import("./signInMessage");

const SOL = "So1aNaWa11et";
const hold = () => holdConnectSignIn({ apiBase: "/api/solana", kind: "solana", address: SOL, message: "wallet text",
  signature: "ab", usableUntil: usableUntil() });

describe("passFromConnect (B52 one-prompt connect)", () => {
  afterEach(() => {
    clearConnectSignIn();
    postJson.mockReset();
  });

  it("trades what the wallet signed at connect for a pass, with no new prompt", async () => {
    hold();
    postJson.mockResolvedValueOnce({ session: "p", expires_at: 9 });
    expect(await passFromConnect("/api/solana", "solana", SOL, "CSTAKER")).toEqual({ session: "p", expiresAt: 9 });
    expect(postJson).toHaveBeenCalledWith("/api/solana/covered-wallets/signin",
      { staker: "CSTAKER", message: "wallet text", signature: "ab", owner_chain: "solana", owner: SOL });
  });

  it("returns null (the page then asks as before) when refused or when nothing is held", async () => {
    hold();
    postJson.mockRejectedValueOnce(new Error("401"));
    expect(await passFromConnect("/api/solana", "solana", SOL, "CSTAKER")).toBeNull();
    expect(await passFromConnect("/api/solana", "solana", SOL, "CSTAKER")).toBeNull();
    expect(postJson).toHaveBeenCalledTimes(1);
  });
});
