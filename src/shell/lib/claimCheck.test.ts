// B63: the check and review messages, byte for byte what backend/auth_messages.py builds, on both pools.
import { beforeEach, expect, test, vi } from "vitest";
const sent = vi.hoisted(() => [] as { path: string; body: Record<string, unknown> }[]);
vi.mock("./http", async (original) => ({
  ...(await original<object>()),
  postJson: async (path: string, body: Record<string, unknown>) => (sent.push({ path, body }), { outcome: "ready", results: [], tx_hash: "H" }),
}));
import * as solana from "../../chains/solana/lib/claimApi";
import type { AppClient } from "../../chains/solana/lib/client";
import { POOL } from "../../chains/solana/lib/pool";
import { afterFailedFiling, chainOfTx } from "./claimCheck";
import { ApiError } from "./http";
import { relayMoveClaimOn } from "../../chains/stellar/lib/crosschain";

const HEX = "ab".repeat(32), SIG = "5".repeat(88);
const wallet = (o: object) => ({ kind: "solana", address: "S", signMessage: async (m: string) => m, ...o }) as unknown as AppClient;
beforeEach(() => void (sent.length = 0));

test("Solana: chain read from the hash, own prefix, cluster named", async () => {
  await solana.checkClaim(wallet({}), "S", [` ${SIG} `, `0x${HEX}`, HEX]);
  const { path, body } = sent[0];
  expect(path).toBe(`${POOL.apiBase}/claim/check`);
  expect(body.entries).toEqual([{ chain: "solana", tx_hash: SIG }, { chain: "sepolia", tx_hash: `0x${HEX}` }, { chain: "stellar", tx_hash: HEX }]);
  expect(body.signature).toBe(`SAFU_SOLANA_CLAIM_CHECK:v1:${POOL.cluster}:S:solana:${SIG},sepolia:0x${HEX},stellar:${HEX}:${body.timestamp}`);
  expect(body).not.toHaveProperty("owner");
});

test("Solana: an Ethereum owner signs a review for its stake identity", async () => {
  await solana.requestReview(wallet({ kind: "evm", address: "0xowner" }), "ID", [HEX], " @me ");
  const { path, body } = sent[0];
  expect(path).toBe(`${POOL.apiBase}/claim/review-request`);
  expect(body).toMatchObject({ staker: "ID", owner: "0xowner", contact: "@me" });
  expect(body.signature).toBe(`SAFU_SOLANA_CLAIM_REVIEW:v1:${POOL.cluster}:ID:stellar:${HEX}:${body.timestamp}`);
});

test("Stellar pool: the relayer starts a claim for an Ethereum or Solana owner", async () => {
  expect(await relayMoveClaimOn("C1", "unlock_pending_claim", HEX)).toBe("H");
  expect(sent[0]).toEqual({ path: "/relay/crank", body: { account: "C1", action: "unlock_pending_claim", claim_id: HEX } });
});

test("a failed filing says nothing was filed only when that is certain", () => {
  expect(afterFailedFiling(new ApiError(422, "VERDICT_NOT_ELIGIBLE")).next).toContain("Nothing was filed");
  for (const e of [new ApiError(0, "REQUEST_TIMEOUT"), new ApiError(503, "BROADCAST_FAILED"), new TypeError("Failed to fetch")]) {
    expect(afterFailedFiling(e)).toMatchObject({ sent: true, next: expect.stringContaining("see whether it was filed") });
  }
  expect(afterFailedFiling(new Error("User rejected"))).toEqual({ sent: false, next: "" });
});

test("a pasted transaction names its own chain; half a hash names none", () => {
  expect([`0x${HEX}`, HEX, ` ${SIG} `, HEX.slice(1), "0xab", ""].map(chainOfTx)).toEqual(["evm", "stellar", "solana", null, null, null]);
});
