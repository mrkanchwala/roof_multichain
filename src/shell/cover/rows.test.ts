import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  applyBatch, approvalFailed, approving, draftRows, expireDue, nextToProve, removeRow, rowText, sendSeen, toSend,
} from "./rows";

const EVM = "0x" + "ab".repeat(20);
const XLM = Keypair.random().publicKey();
const SOL = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const STAKER = Keypair.random().publicKey();

describe("draftRows", () => {
  it("adds pasted wallets with the chain read from the address", () => {
    const { rows } = draftRows([EVM, XLM, SOL], "sepolia", [], 3, [STAKER]);
    expect(rows.map((r) => [r.chain, r.status])).toEqual([["sepolia", "not_added"], ["stellar", "not_added"], ["solana", "not_added"]]);
  });
  it("marks bad and staking addresses as errors, drops duplicates, stops at the max", () => {
    const { rows, tooMany } = draftRows(["nope", STAKER, EVM, EVM.toUpperCase().replace("0X", "0x"), XLM, SOL, "0x" + "cd".repeat(20)],
      "eth", [], 3, [STAKER]);
    expect(rows.map((r) => r.status)).toEqual(["error", "error", "not_added", "not_added", "not_added"]);
    expect(tooMany).toBe(true);
  });
  it("counts wallets covered in another browser, and says so (B66 Run 1)", () => {
    const { rows, tooMany, note } = draftRows([EVM, XLM, SOL], "eth", [], 3, [], 1);
    expect(rows).toHaveLength(2);
    expect(tooMany).toBe(true);
    expect(note).toBe("A stake covers at most 3 wallets.");
  });
  it("never drops a repeated wallet silently", () => {
    const covered = draftRows([EVM], "eth", [{ wallet: EVM, chain: "eth", status: "covered" }], 3, []);
    expect(covered.rows).toHaveLength(1);
    expect(covered.note).toBe("This wallet is already covered.");
    expect(draftRows([EVM, EVM], "eth", [], 3, []).note).toBe("This wallet is already in your list.");
    expect(draftRows([EVM], "eth", [], 3, []).note).toBeNull();
  });
  it("lets an expired wallet be added again", () => {
    const { rows } = draftRows([EVM], "eth", [{ wallet: EVM, chain: "eth", status: "expired" }], 3, []);
    expect(rows).toEqual([{ wallet: EVM, chain: "eth", status: "not_added" }]);
  });
});

describe("the flow", () => {
  it("goes approve -> batch answer -> send -> covered, row by row", () => {
    let rows = draftRows([EVM, XLM, SOL], "eth", [], 3, []).rows;
    expect(toSend(rows)).toHaveLength(3);
    rows = approving(rows);
    expect(rows.every((r) => r.status === "awaiting_approval")).toBe(true);
    rows = applyBatch(rows, [
      { wallet: EVM, status: "needs_proof", code: "c1", amount: "0.00001", asset: "ETH", expires_at: 100 },
      { wallet: XLM, status: "covered", method: "link" },
      { wallet: SOL, status: "error", error_type: "taken", detail: "0xabc on eth is already covered by another staker" },
    ]);
    expect(rows.map((r) => r.status)).toEqual(["needs_proof", "covered", "error"]);
    expect(rows[2].error).toBe("Already covered."); // our words, never the server's
    expect(applyBatch(approving(draftRows([SOL], "eth", [], 3, []).rows), [{ wallet: SOL, status: "error", error_type: "new", detail: "raw" }])[0].error).toBe("Couldn't add this wallet.");
    expect(rowText(rows[1])).toMatch(/^Cover starts \d{1,2} \w+$/);
    expect(rowText(rows[1], Date.now() / 1000 + 8 * 86_400)).toContain("linked to your payout wallet");
    expect(rowText({ ...rows[1], coveredAt: null })).toContain("Covered ✓"); // added earlier: the day isn't known
    expect(nextToProve(rows)?.wallet).toBe(EVM);
    rows = sendSeen(rows, EVM, "0xtx");
    expect(rowText(rows[0])).toBe("Checking your send…");
    expect(expireDue(rows, 100)[0].status).toBe("expired");
    expect(removeRow(rows, SOL)).toHaveLength(2);
  });
  it("puts rows back when the approval is declined", () => {
    const rows = approvalFailed(approving(draftRows([EVM], "eth", [], 3, []).rows));
    expect(rows[0].status).toBe("not_added");
  });
  it("never says Checking before a send exists", () => {
    const rows = applyBatch(approving(draftRows([EVM], "eth", [], 3, []).rows), [{ wallet: EVM, status: "needs_proof" }]);
    expect(rowText(rows[0])).toBe("Needs one send");
  });
});
