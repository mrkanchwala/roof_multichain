import { afterEach, describe, expect, it, vi } from "vitest";
import { clearConnectSignIn, holdConnectSignIn, takeConnectSignIn, usableUntil } from "./connectSignIn";
import type { ConnectSignIn } from "./connectSignIn";

const EVM = "0xAbC0000000000000000000000000000000000001";
const held = (over: Partial<ConnectSignIn> = {}): ConnectSignIn => ({
  apiBase: "", kind: "evm", address: EVM, message: "m", signature: "ab", usableUntil: usableUntil(), ...over,
});

describe("connect sign-in hold (B52 one-prompt connect)", () => {
  afterEach(() => {
    clearConnectSignIn();
    vi.useRealTimers();
  });

  it("gives the sign-in once, to the same wallet (EVM address case ignored)", () => {
    holdConnectSignIn(held());
    expect(takeConnectSignIn("", "evm", EVM.toLowerCase())?.message).toBe("m");
    expect(takeConnectSignIn("", "evm", EVM)).toBeNull();
  });

  it("never gives it to another wallet, kind or claim API, and drops it", () => {
    for (const [api, kind, addr] of [["", "evm", "0x1"], ["", "solana", EVM], ["/api/solana", "evm", EVM]] as const) {
      holdConnectSignIn(held());
      expect(takeConnectSignIn(api, kind, addr)).toBeNull();
      expect(takeConnectSignIn("", "evm", EVM)).toBeNull();
    }
  });

  it("Solana addresses must match exactly", () => {
    holdConnectSignIn(held({ kind: "solana", address: "AbCd" }));
    expect(takeConnectSignIn("", "solana", "abcd")).toBeNull();
  });

  it("is dropped once its one-time code is about to run out", () => {
    vi.useFakeTimers();
    holdConnectSignIn(held());
    vi.advanceTimersByTime(300_000);
    expect(takeConnectSignIn("", "evm", EVM)).toBeNull();
  });
});
