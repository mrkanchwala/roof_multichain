// Founder 18 Dec: after two signatures it was unclear whether more were due. The trip home says so.
import { describe, expect, it, vi } from "vitest";

vi.mock("./relay", () => ({ relayAction: async () => ({ tx_signature: "t", home_tx: "H" }) }));
vi.mock("../../../../shell/lib/http", () => ({
  pollJson: async () => ({ status: "ready", message: "0x01", attestation: "0x02", destination_domain: dest.domain }),
}));
vi.mock("../../../shared/evm-cctp", () => ({ evmReceive: async () => "0xreceive" }));
const sent = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock("../../../shared/soroban", async (o) => ({
  ...(await o<object>()),
  soroban: () => ({ invokeContract: async (...a: unknown[]) => (sent.calls.push(a), "stellarTx") }),
}));
const dest = vi.hoisted(() => ({ domain: 27 }));

const { sendHome } = await import("./home");
const { DOMAIN } = await import("./addresses");
const { POOL } = await import("../pool");
const evmSender = { evm: { address: "0xabc", request: async () => null } } as never;

describe("send home", () => {
  it("Stellar: the wallet sends the last step itself, to Circle's forwarder (B63: 15 USDC waited a week)", async () => {
    dest.domain = DOMAIN.stellar;
    const steps: string[] = [];
    const out = await sendHome({ kind: "stellar", address: "G", signMessage: async () => "" },
      { stellar: { address: "G", sign: async (x) => x } }, "stake", (m) => steps.push(m), 2);
    expect(out).toBe("stellarTx");
    expect(steps.at(-1)).toMatch(/^Signature 3 of 3: approve receiving the USDC on Stellar/);
    expect(sent.calls).toHaveLength(1);
    const [contract, method, args, signer] = sent.calls[0] as [string, string, unknown[], string];
    expect([contract, method, args.length, signer]).toEqual([POOL.stellarForwarder, "mint_and_forward", 2, "G"]);
  });

  it("Ethereum: the receive is the last numbered signature", async () => {
    dest.domain = DOMAIN.evm;
    const steps: string[] = [];
    expect(await sendHome({ kind: "evm", address: "0xabc", signMessage: async () => "" }, evmSender, "stake",
      (m) => steps.push(m), 2)).toBe("0xreceive");
    expect(steps.at(-1)).toMatch(/^Signature 3 of 3: approve receiving/);
  });

  it("resumed on its own: Ethereum send home is 1 of 2", async () => {
    dest.domain = DOMAIN.evm;
    const steps: string[] = [];
    await sendHome({ kind: "evm", address: "0xabc", signMessage: async () => "" }, evmSender, "stake", (m) => steps.push(m), 1);
    expect(steps[0]).toMatch(/^Signature 1 of 2/);
    expect(steps.at(-1)).toMatch(/^Signature 2 of 2/);
  });
});
