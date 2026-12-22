// Founder 18 Dec: after two signatures it was unclear whether more were due. The trip home says so.
import { describe, expect, it, vi } from "vitest";

vi.mock("./relay", () => ({ relayAction: async () => ({ tx_signature: "t", home_tx: "H" }) }));
vi.mock("../../../../shell/lib/http", () => ({
  pollJson: async () => ({ status: "ready", message: "0x01", attestation: "0x02", destination_domain: dest.domain }),
}));
vi.mock("../../../shared/evm-cctp", () => ({ evmReceive: async () => "0xreceive" }));
const dest = vi.hoisted(() => ({ domain: 27 }));

const { sendHome } = await import("./home");
const { DOMAIN } = await import("./addresses");

describe("send home", () => {
  it("Stellar: nothing more to sign after send home", async () => {
    dest.domain = DOMAIN.stellar;
    const steps: string[] = [];
    const out = await sendHome({ kind: "stellar", address: "G", signMessage: async () => "" }, null, "stake",
      (m) => steps.push(m), 2);
    expect(out).toContain("nothing more to sign");
    expect(steps.join(" ")).not.toContain("Signature 3");
  });

  it("Ethereum: the receive is the last numbered signature", async () => {
    dest.domain = DOMAIN.evm;
    const steps: string[] = [];
    const evm = { address: "0xabc", request: async () => null } as never;
    expect(await sendHome({ kind: "evm", address: "0xabc", signMessage: async () => "" }, evm, "stake",
      (m) => steps.push(m), 2)).toBe("0xreceive");
    expect(steps.at(-1)).toMatch(/^Signature 3 of 3: approve receiving/);
  });

  it("resumed on its own: Ethereum send home is 1 of 2", async () => {
    dest.domain = DOMAIN.evm;
    const steps: string[] = [];
    const evm = { address: "0xabc", request: async () => null } as never;
    await sendHome({ kind: "evm", address: "0xabc", signMessage: async () => "" }, evm, "stake", (m) => steps.push(m), 1);
    expect(steps[0]).toMatch(/^Signature 1 of 2/);
    expect(steps.at(-1)).toMatch(/^Signature 2 of 2/);
  });
});
