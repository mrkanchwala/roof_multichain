import { describe, expect, it, vi } from "vitest";
import type { Wallet } from "@wallet-standard/base";

import { onSolanaAccount, type SolanaWalletOption } from "./solana-wallet";

function fakeWallet(withEvents: boolean) {
  let listener: ((p: { accounts?: { address: string }[] }) => void) | null = null;
  const off = vi.fn();
  const features: Record<string, unknown> = withEvents
    ? { "standard:events": { on: (_e: string, l: typeof listener) => { listener = l; return off; } } }
    : {};
  const opt = { id: "w", name: "W", wallet: { features } as unknown as Wallet } as SolanaWalletOption;
  return { opt, off, fire: (addresses: string[]) => listener?.({ accounts: addresses.map((address) => ({ address })) }) };
}

describe("onSolanaAccount", () => {
  it("fires only when the switched-to accounts include the covered wallet, and unsubscribes", () => {
    const w = fakeWallet(true);
    const fn = vi.fn();
    const stop = onSolanaAccount(w.opt, "WANT", fn);
    w.fire(["OTHER"]);
    w.fire(["OTHER", "WANT"]); // listed but not active: the wallet would still sign with OTHER
    expect(fn).not.toHaveBeenCalled();
    w.fire(["WANT"]);
    expect(fn).toHaveBeenCalledOnce();
    stop?.();
    expect(w.off).toHaveBeenCalledOnce();
  });
  it("is null for a wallet that does not announce switches", () => {
    expect(onSolanaAccount(fakeWallet(false).opt, "WANT", () => undefined)).toBeNull();
  });
});
