// The money steps against a fake chain: nothing is paid twice, whatever step was cut off.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Payer, QuickPool } from "./pool";
import type { Kept } from "./vault";

const db = vi.hoisted(() => ({ row: null as Kept | null, words: null as string | null }));
const chain = vi.hoisted(() => ({ usdc: 0n, sends: 0, land: true, payerUsdc: 1_000_000_000n }));

vi.mock("./vault", () => ({
  keep: async (k: Kept, words: string) => ((db.row = { ...k, stage: "made", backedUp: false, updatedAt: 0 }), (db.words = words), db.row),
  readWords: async () => db.words,
  update: async (_: string, c: Partial<Kept>) => (db.row = { ...(db.row as Kept), ...c }),
}));
vi.mock("./fund/solana", () => ({
  solanaBalances: async (_: unknown, a: string) => (a === "PAYER" ? { coin: 10n ** 10n, usdc6: chain.payerUsdc } : { coin: 0n, usdc6: chain.usdc }),
  buildSolanaFunding: async () => new Uint8Array(1),
  submitSolanaFunding: async () => {
    chain.sends++;
    if (!chain.land) throw new Error("FUNDING_SLOW");
    chain.usdc = 100_000_000n;
  },
}));

import { coverPayer, fund, makeWallet, openKept, stakeKept } from "./flow";
import { Q } from "./hq";

const stake = vi.fn(async () => undefined);
const pool = {
  id: "solana", net: { evm: {}, solana: {}, stellar: {} }, toSend: async (_: unknown, n: bigint) => n,
  isStaked: vi.fn(async () => false), stake, addCovered: vi.fn(async () => true),
} as unknown as QuickPool;
const payer = { address: "PAYER", solanaSignTransaction: async (t: Uint8Array) => t } as unknown as Payer;
const made = () => makeWallet(pool, "solana", "PAYER", 100_000_000n);

beforeEach(() => {
  Object.assign(db, { row: null, words: null });
  Object.assign(chain, { usdc: 0n, sends: 0, land: true, payerUsdc: 1_000_000_000n });
  Q.cover.poll_secs = Q.funding.poll_secs = 0;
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
