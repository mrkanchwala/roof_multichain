// The money steps against a fake chain: nothing is paid twice, whatever step was cut off.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Payer, QuickPool } from "./pool";
import type { Kept } from "./keys";

const db = vi.hoisted(() => ({ row: null as Kept | null, words: false }));
const sentTo = vi.hoisted(() => [] as string[]);
const chain = vi.hoisted(() => ({ usdc: 0n, sends: 0, land: true, payerUsdc: 1_000_000_000n }));

vi.mock("./keys", () => { // the same refusals as the real one (src/keys/vault.test.ts)
  const mine = (address: string) => {
    if (db.row?.address !== address) throw new Error("STAKING_WALLET_CHANGED");
    return db.row;
  };
  let n = 0;
  return {
    make: async (k: Kept) => ((db.row = { ...k, address: `NEW${++n}`, stage: "made", backedUp: false, imported: true, updatedAt: 0 }), (db.words = true), db.row),
    current: async (_: string, a: string) => mine(a),
    holds: async (_: string, a: string) => (mine(a), db.words),
    update: async (_: string, a: string, c: Partial<Kept>) => (db.row = { ...mine(a), ...c }),
  };
});
vi.mock("./fund/solana", () => ({
  solanaBalances: async (_: unknown, a: string) => (a === "PAYER" ? { coin: 10n ** 10n, usdc6: chain.payerUsdc } : { coin: 0n, usdc6: chain.usdc }),
  buildSolanaFunding: async (_: unknown, o: { to: string }) => (sentTo.push(o.to), new Uint8Array(1)),
  submitSolanaFunding: async () => {
    chain.sends++;
    if (!chain.land) throw new Error("FUNDING_SLOW");
    chain.usdc = 100_000_000n;
  },
}));

type Send = { request: (m: string, p: unknown[]) => Promise<string>; address: string };
const evmSend = vi.hoisted(() => async (_: unknown, s: Send) => s.request("eth_sendTransaction", [{ from: s.address }]));
vi.mock("./fund/ethereum", () => ({
  ethereumFees: async () => ({ fee: 1n, keep: 1n }), hasPending: async () => false, sendEth: evmSend, sendEthUsdc: evmSend,
  ethereumBalances: async (_: unknown, a: string) => ({ coin: 10n ** 18n, usdc6: a === "PAYER" ? chain.payerUsdc : chain.usdc }),
}));

import { coverPayer, fund, makeWallet, openKept, stakeKept } from "./flow";
import { Q } from "./hq";

const stake = vi.fn<(...a: unknown[]) => Promise<void>>(async () => undefined);
const pool = {
  id: "solana", net: { evm: {}, solana: {}, stellar: {} }, toSend: async (_: unknown, n: bigint) => n,
  isStaked: vi.fn(async () => false), stake, addCovered: vi.fn(async () => true),
} as unknown as QuickPool;
const payer = { address: "PAYER", solanaSignTransaction: async (t: Uint8Array) => t } as unknown as Payer;
const made = () => makeWallet(pool, "solana", "PAYER", 100_000_000n);

beforeEach(() => {
  Object.assign(db, { row: null, words: false });
  sentTo.length = 0;
  Object.assign(chain, { usdc: 0n, sends: 0, land: true, payerUsdc: 1_000_000_000n });
  Q.cover.poll_secs = Q.funding.poll_secs = Q.lag.poll_secs = 0;
  vi.clearAllMocks();
});

describe("quick stake flow", () => {
  it("runs start to finish", async () => {
    const k = await fund(pool, payer, await made());
    expect(k.stage).toBe("funded");
    const w = (await openKept(pool, k))!;
    const s = await stakeKept(pool, w, k, () => undefined);
    expect((await coverPayer(pool, w, s)).kept.stage).toBe("added");
    expect([chain.sends, stake.mock.calls.length]).toEqual([1, 1]);
  });
  it("never pays twice when a slow send lands later", async () => {
    chain.land = false;
    await expect(fund(pool, payer, await made())).rejects.toThrow("FUNDING_SLOW");
    chain.usdc = 100_000_000n;
    expect((await fund(pool, payer, db.row!)).stage).toBe("funded");
    expect(chain.sends).toBe(1);
  });
  it("waits for a send that is still on its way after a reload, instead of sending again", async () => {
    const k = await made();
    db.row = { ...k, stage: "funding", sentAt: Date.now() };
    setTimeout(() => (chain.usdc = 100_000_000n), 20);
    Q.funding.poll_secs = 0.01;
    expect((await fund(pool, payer, db.row)).stage).toBe("funded");
    expect(chain.sends).toBe(0);
  });
  it("refuses another payer or too little money, before any send", async () => {
    const k = await made();
    await expect(fund(pool, { ...payer, address: "OTHER" }, k)).rejects.toThrow("WRONG_PAYER");
    chain.payerUsdc = 1n;
    await expect(fund(pool, payer, k)).rejects.toThrow("NOT_ENOUGH");
    expect([chain.sends, db.row!.stage]).toEqual([0, "made"]);
  });
  it("an approval that fails sends nothing and leaves the way back open", async () => {
    const no = { ...payer, solanaSignTransaction: async () => { throw new Error("invalid account"); } } as unknown as Payer;
    await expect(fund(pool, no, await made())).rejects.toThrow("invalid account");
    expect([chain.sends, db.row!.stage]).toEqual([0, "made"]);
    expect((await fund(pool, payer, db.row!)).stage).toBe("funded");
    expect(chain.sends).toBe(1);
  });
  describe("Ethereum: the wallet app sends by itself", () => {
    const evmPayer = (accounts: string[], send: () => string) => ({ address: "PAYER", evmRequest: async (m: string) => (m === "eth_accounts" ? accounts : send()) }) as unknown as Payer;
    const evmMade = () => makeWallet(pool, "evm", "PAYER", 100_000_000n);
    it("is noted as sent before the wallet is asked: its answer may never come", async () => {
      const stages: string[] = [];
      const p = evmPayer(["PAYER"], () => { stages.push(db.row!.stage); chain.usdc = 100_000_000n; return "0x1"; });
      expect((await fund(pool, p, await evmMade())).stage).toBe("funded");
      expect(stages).toEqual(["funding", "funding"]);
    });
    it("on another account: nothing is asked, and the way back stays open", async () => {
      const send = vi.fn(() => "0x1");
      await expect(fund(pool, evmPayer(["OTHER"], send), await evmMade())).rejects.toThrow("on another wallet");
      expect([send.mock.calls.length, db.row!.stage]).toEqual([0, "made"]);
    });
  });
  it("another tab changed the amount during the approval: the old amount is never sent", async () => {
    const late = { ...payer, solanaSignTransaction: async (t: Uint8Array) => { db.row = { ...db.row!, amount6: "5" }; return t; } } as unknown as Payer;
    await expect(fund(pool, late, await made())).rejects.toThrow("STAKING_WALLET_CHANGED");
    expect(chain.sends).toBe(0);
  });
  it("asks again when the network doesn't show the landed money yet, and only then", async () => {
    const k = await fund(pool, payer, await made());
    const wallet = (await openKept(pool, k))!;
    stake.mockRejectedValueOnce(new Error("insufficient USDC in this wallet for this amount (Circle's fee included)"));
    expect((await stakeKept(pool, wallet, k, () => undefined)).stage).toBe("staked");
    expect(stake).toHaveBeenCalledTimes(2);
    stake.mockClear();
    stake.mockRejectedValueOnce(new Error("Your Ethereum transaction failed."));
    await expect(stakeKept(pool, wallet, k, () => undefined)).rejects.toThrow("transaction failed");
    expect(stake).toHaveBeenCalledTimes(1);
  });
  it("two tabs: never sends to a wallet whose words were replaced (review F1)", async () => {
    const first = await made();
    const second = await made();
    await expect(fund(pool, payer, first)).rejects.toThrow("STAKING_WALLET_CHANGED");
    expect(sentTo).toEqual([]);
    await fund(pool, payer, second);
    expect(sentTo).toEqual([second.address]);
    expect((await openKept(pool, second))!.address).toBe(second.address);
  });
  it("two tabs: the one with old progress never sends, or stakes, again (review F2)", async () => {
    const k = await made();
    await fund(pool, payer, k);
    expect((await fund(pool, payer, k)).stage).toBe("funded"); // k still says "made"
    expect(chain.sends).toBe(1);
    db.row = { ...db.row!, burnTx: "0xburn" };
    await stakeKept(pool, (await openKept(pool, k))!, k, () => undefined);
    expect(stake.mock.calls[0]).toMatchObject([{}, { burnTx: "0xburn" }]);
  });
  it("sends nothing before the new wallet is in the user's own app", async () => {
    const k = await made();
    db.row = { ...k, imported: undefined };
    await expect(fund(pool, payer, db.row)).rejects.toThrow("NOT_IMPORTED");
    expect([chain.sends, db.row.stage]).toEqual([0, "made"]);
  });
  it("two tabs: never sends an amount, or for a payer, other than the one on screen", async () => {
    const k = await made();
    for (const other of [{ amount6: "7" }, { covered: "OTHER" }]) {
      db.row = { ...k, ...other };
      await expect(fund(pool, payer, k)).rejects.toThrow("STAKING_WALLET_CHANGED");
    }
    expect([chain.sends, db.row!.stage]).toEqual([0, "made"]);
  });
  it("gives up when the money never shows", async () => {
    const k = await fund(pool, payer, await made());
    const gone = new Error("insufficient USDC in this wallet for this amount (Circle's fee included)");
    for (let i = 0; i < Q.lag.tries; i++) stake.mockRejectedValueOnce(gone);
    await expect(stakeKept(pool, (await openKept(pool, k))!, k, () => undefined)).rejects.toThrow("insufficient USDC");
    expect(stake).toHaveBeenCalledTimes(Q.lag.tries);
  });
  it("does not stake again after a reload", async () => {
    vi.mocked(pool.isStaked).mockResolvedValueOnce(true);
    const k = await made();
    expect((await stakeKept(pool, (await openKept(pool, k))!, k, () => undefined)).stage).toBe("staked");
    expect(stake).not.toHaveBeenCalled();
  });
  it("leaves the stake alone when the wallet can't be added yet", async () => {
    vi.mocked(pool.addCovered).mockResolvedValue(false);
    const k = await made();
    expect((await coverPayer(pool, (await openKept(pool, k))!, k)).covered).toBe(false);
  });
});
