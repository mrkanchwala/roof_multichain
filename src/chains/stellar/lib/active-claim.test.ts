// B63 (2026-12-25): the Collect tab must find the claim in every state the pool can hold it in.
import { beforeEach, expect, test, vi } from "vitest";

const CLAIM = new Uint8Array(32).fill(0xab);
const HEX = "ab".repeat(32);
const chain = vi.hoisted(() => ({ stake: null as object | null, status: 0, movable: false, calls: [] as string[] }));

vi.mock("./soroban", async (original) => ({
  ...(await original<object>()),
  isLive: () => true,
  poolId: () => "POOL",
  addr: (a: string) => a,
  readContract: async (_pool: string, method: string) => {
    chain.calls.push(method);
    if (method === "get_stake") return chain.stake;
    if (method === "get_claim") return { status: chain.status, entitlement: 500n, streamed: 0n };
    if (method === "unlock_pending_claim" || method === "try_release_queued_claim") {
      if (chain.movable) return null;
      throw new Error(`${method}: Error(Contract, #55)`);
    }
    if (method === "get_pending_yield") return [0n, 0n];
    return 100n;
  },
}));

import { ClaimStatus, readActiveClaim, readMoveOn, readMyStake } from "./reads";

const stake = (o: object) => ({ amount: 100n, withdrawn: false, active_claim_id: null, reserved_claim_id: null, ...o });
beforeEach(() => Object.assign(chain, { stake: null, status: 0, movable: false, calls: [] }));

test("an approved claim is still found, though its stake is used up", async () => {
  Object.assign(chain, { stake: stake({ withdrawn: true, active_claim_id: CLAIM }), status: ClaimStatus.Active });
  expect(await readActiveClaim(null, "G")).toEqual({ claimIdHex: HEX, data: { status: ClaimStatus.Active, entitlement: 500n, streamed: 0n } });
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
