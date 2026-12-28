// Our copy of the words is deleted only for a wallet app that really holds the key (review F3).
import { describe, expect, it } from "vitest";
import type { EvmNet } from "../../chains/shared/evm-cctp";
import type { LocalKind, LocalWallet } from "../../chains/shared/local-wallet";
import type { Payer } from "./pool";
import { holdsKey } from "./prove";
import { walletFromWords } from "./signer";
import { newWords } from "./words";

const PASS = "Test SDF Network ; September 2015";
const make = (kind: LocalKind) => walletFromWords(kind, newWords(), {} as EvmNet);
const app = (w: LocalWallet) => ({ kind: w.kind, signMessage: (m: string) => w.signMessage(new TextEncoder().encode(m)),
  stellarSign: (x: string) => w.stellarSign(x, PASS) }) as unknown as Payer;

describe.each(["solana", "evm", "stellar"] as const)("%s", (kind) => {
  it("accepts the wallet itself, refuses another one's signature, and a refusal stays a refusal", async () => {
    const [own, other] = [await make(kind), await make(kind)];
    expect(await holdsKey(app(own), own.address, PASS)).toBe(true);
    expect(await holdsKey(app(other), own.address, PASS)).toBe(false);
    const no = async () => Promise.reject(new Error("User rejected"));
    await expect(holdsKey({ kind, signMessage: no, stellarSign: no } as unknown as Payer, own.address, PASS)).rejects.toThrow("rejected");
  });
});
