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
      { wallet: SOL, status: "error", detail: "this wallet is already covered by another staker" },
    ]);
    expect(rows.map((r) => r.status)).toEqual(["needs_proof", "covered", "error"]);
    expect(rowText(rows[1])).toContain("linked to your staking wallet");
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
