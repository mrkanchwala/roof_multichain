// B63 (2026-12-25): the Collect tab must find the claim in every state the pool can hold it in.
import { beforeEach, expect, test, vi } from "vitest";

const CLAIM = new Uint8Array(32).fill(0xab);
const HEX = "ab".repeat(32);
const chain = vi.hoisted(() => ({ stake: null as object | null, status: 0, movable: false, calls: [] as string[], collect: 0n as bigint | string }));

vi.mock("./soroban", async (original) => ({
  ...(await original<object>()),
  isLive: () => true,
  poolId: () => "POOL",
  addr: (a: string) => a,
  latestLedger: async () => 1_000,
  readContract: async (_pool: string, method: string) => {
    chain.calls.push(method);
    if (method === "get_stake") return chain.stake;
    if (method === "get_claim") return { status: chain.status, entitlement: 500n, streamed: 0n, stake: 100n, cooldown_ends_ledger: 1_000 + 17_280, approve_deadline_ledger: 1_000 + 2 * 17_280 };
    if (method === "claim_stream") {
      if (typeof chain.collect === "bigint") return chain.collect;
      throw new Error(chain.collect);
    }
    if (method === "unlock_pending_claim" || method === "try_release_queued_claim") {
      if (chain.movable) return null;
      throw new Error(`${method}: Error(Contract, #55)`);
    }
    if (method === "get_pending_yield") return [0n, 0n];
    return 100n;
  },
}));

import { ClaimStatus, readActiveClaim, readCollectable, readMoveOn, readMyStake, readStakeUsed } from "./reads";

const stake = (o: object) => ({ amount: 100n, withdrawn: false, active_claim_id: null, reserved_claim_id: null, ...o });
beforeEach(() => Object.assign(chain, { stake: null, status: 0, movable: false, calls: [] }));

test("an approved claim is still found, though its stake is used up", async () => {
  Object.assign(chain, { stake: stake({ withdrawn: true, active_claim_id: CLAIM }), status: ClaimStatus.Active });
  expect(await readActiveClaim(null, "G")).toMatchObject({ claimIdHex: HEX, data: { status: ClaimStatus.Active, entitlement: 500n, streamed: 0n } });
  expect(await readMyStake(null, "G")).toBeNull();
});

test("a claim before approval and one in line are found", async () => {
  chain.stake = stake({ active_claim_id: CLAIM });
  expect((await readActiveClaim(null, "G"))?.claimIdHex).toBe(HEX);
  chain.stake = stake({ reserved_claim_id: CLAIM });
  expect((await readActiveClaim(null, "G"))?.claimIdHex).toBe(HEX);
});

test("no stake, a plain stake and a withdrawn stake have no claim", async () => {
  for (const s of [null, stake({}), stake({ amount: 0n, withdrawn: true })]) {
    chain.stake = s;
    expect(await readActiveClaim(null, "G")).toBeNull();
  }
});

test("a waiting claim can be moved on only when the pool accepts the call", async () => {
  expect(await readMoveOn(HEX, ClaimStatus.PendingTime)).toBeNull();
  chain.movable = true;
  expect(await readMoveOn(HEX, ClaimStatus.PendingTime)).toBe("unlock_pending_claim");
  expect(await readMoveOn(HEX, ClaimStatus.Reserved)).toBe("try_release_queued_claim");
});

test("no other state asks the pool to move a claim", async () => {
  chain.movable = true;
  for (const s of [ClaimStatus.AwaitingApproval, ClaimStatus.Active, ClaimStatus.Completed, ClaimStatus.Expired, ClaimStatus.Cancelled]) {
    expect(await readMoveOn(HEX, s)).toBeNull();
  }
  expect(chain.calls).toEqual([]);
});

const inDays = (d: Date | null | undefined) => (d ? (d.getTime() - Date.now()) / 86_400_000 : null);

test("dates come from the claim: payout start once approved, last day to approve before that", async () => {
  Object.assign(chain, { stake: stake({ active_claim_id: CLAIM }), status: ClaimStatus.Active });
  let c = (await readActiveClaim(null, "G"))!.data;
  expect(inDays(c.startsAt)).toBeCloseTo(1, 2);
  expect(c.approveBy).toBeNull();
  chain.status = ClaimStatus.AwaitingApproval;
  c = (await readActiveClaim(null, "G"))!.data;
  expect(inDays(c.approveBy)).toBeCloseTo(2, 2);
  expect(c.startsAt).toBeNull();
});

test("the pool says what can be collected; an unknown error never blocks the button", async () => {
  chain.collect = 42n;
  expect(await readCollectable(HEX, "G")).toEqual({ amount: 42n, dailyLimit: false });
  for (const [code, amount, dailyLimit] of [[62, 0n, false], [63, 0n, false], [64, 0n, true], [93, null, false]] as const) {
    chain.collect = `claim_stream: HostError: Error(Contract, #${code})`;
    expect(await readCollectable(HEX, "G")).toEqual({ amount, dailyLimit });
  }
});

test("a stake shows an open claim and a lock; a stake used for a claim is known", async () => {
  chain.stake = stake({ reserved_claim_id: CLAIM, penalty_locked_until_ledger: 1_000 + 17_280 });
  const s = await readMyStake(null, "G");
  expect(s?.claimOpen).toBe(true);
  expect(inDays(s?.lockedUntil)).toBeCloseTo(1, 2);
  expect(await readStakeUsed("G")).toBe(false);
  chain.stake = stake({ withdrawn: true, claim_approved: true });
  expect(await readStakeUsed("G")).toBe(true);
});
