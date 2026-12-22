import { describe, expect, it, vi } from "vitest";

// B52 18 Dec: "switch" was shown while Rainbow was already on the covered account. The wallet returns every
// account this site may use; the covered one may not be first.
const COVERED = "0x985674C3000000000000000000000000000000A3e4";
const STAKER = "0xc60E000000000000000000000000000000000083eB";
const sent: unknown[] = [];
let accounts: string[] = [];
const provider = {
  request: async ({ method, params }: { method: string; params?: unknown[] }) => {
    if (method === "eth_requestAccounts") return accounts;
    if (method === "eth_chainId") return "0xaa36a7";
    if (method === "eth_sendTransaction") return (sent.push(params?.[0]), "0xtx");
    return null;
  },
};
vi.mock("../../chains/shared/evm-wallet", async (orig) => ({
  ...(await orig<object>()),
  evmWallets: () => [{ id: "rainbow", name: "Rainbow", provider }],
}));

const { sendEvmProof } = await import("./evmSend");
const { WrongAccount } = await import("./types");
const target = { chain: "sepolia", wallet: COVERED, amount: "0.0000048210", asset: "ETH" } as never;
const net = { evmChainId: { eth: 1, sepolia: 11155111 } } as never;

describe("sendEvmProof account check", () => {
  it("sends when the covered account is allowed, even listed after the staking account", async () => {
    accounts = [STAKER.toLowerCase(), COVERED.toLowerCase()];
    expect(await sendEvmProof("rainbow", target, net)).toBe("0xtx");
    expect((sent.at(-1) as { from: string }).from).toBe(COVERED);
  });

  it("asks to switch when the covered account isn't among the allowed ones", async () => {
    accounts = [STAKER.toLowerCase()];
    await expect(sendEvmProof("rainbow", target, net)).rejects.toBeInstanceOf(WrongAccount);
  });
});
