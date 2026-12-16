// B52 covered-wallet rows (spec §1, eng review 16 Dec): one state machine for both pools and the widget.
//
//   not_added ──Approve──▶ awaiting_approval ──batch answer──▶ covered | needs_proof | error
//   needs_proof ──send seen──▶ checking ──confirmed──▶ covered
//   needs_proof | checking ──past expiry──▶ expired ──Send again──▶ (a new batch row)
//
// "Checking" appears only after a send exists (MM wording 16 Dec). Pure functions: no React, no fetch.
import { type CoverChain, type EvmKey, detectChain } from "./detectChain";

export type RowStatus = "not_added" | "awaiting_approval" | "needs_proof" | "checking" | "covered" | "expired" | "error";

export type Row = {
  wallet: string;
  chain: CoverChain | null;
  status: RowStatus;
  method?: string | null;
  code?: string | null;
  asset?: string | null;
  amount?: string | null;
  expiresAt?: number | null;
  error?: string | null;
  proofTx?: string | null;
};

/** One row of the backend's batch answer (covered_add.py BatchRowResult). */
export type BatchRowResult = {
  wallet: string;
  chain?: string | null;
  status: "covered" | "needs_proof" | "error";
  method?: string | null;
  code?: string | null;
  asset?: string | null;
  amount?: string | null;
  expires_at?: number | null;
  error_type?: string | null;
  detail?: string | null;
};

const key = (w: string) => (/^0x/i.test(w.trim()) ? w.trim().toLowerCase() : w.trim());
const same = (a: string, b: string) => key(a) === key(b);

/** Rows still to send, and rows still waiting for proof: both hold a slot. */
export const holdsSlot = (r: Row) => r.status !== "error" && r.status !== "expired";

/**
 * Pasted addresses as new rows, after the ones already listed. Bad addresses come back as `error`
 * rows here (never sent); duplicates are dropped; at most `max` rows hold a slot in total.
 * `staking` lists the wallets that stake: a covered wallet never is one (founder 9 Dec).
 */
export function draftRows(
  pasted: string[], evm: EvmKey, current: Row[], max: number, staking: readonly (string | null | undefined)[],
): { rows: Row[]; tooMany: boolean } {
  const out = [...current];
  let tooMany = false;
  for (const raw of pasted) {
    const wallet = raw.trim();
    if (out.some((r) => same(r.wallet, wallet) && r.status !== "expired")) continue;
    const chain = detectChain(wallet, evm);
    if (chain === null) {
      out.push({ wallet, chain, status: "error", error: "That isn't an Ethereum, Solana or Stellar address." });
      continue;
    }
    if (staking.some((s) => !!s && same(s, wallet))) {
      out.push({ wallet, chain, status: "error", error: "That's your staking wallet. Add the wallets that hold your funds." });
      continue;
    }
    if (out.filter(holdsSlot).length >= max) {
      tooMany = true;
      continue;
    }
    const expired = out.findIndex((r) => same(r.wallet, wallet) && r.status === "expired");
    if (expired >= 0) out.splice(expired, 1);
    out.push({ wallet, chain, status: "not_added" });
  }
  return { rows: out, tooMany };
}

/** Rows the Approve button sends. */
export const toSend = (rows: Row[]) => rows.filter((r) => r.status === "not_added");

export function approving(rows: Row[]): Row[] {
  return rows.map((r) => (r.status === "not_added" ? { ...r, status: "awaiting_approval" } : r));
}

/** The approval was declined or the call failed: the rows go back to "not added yet". */
export function approvalFailed(rows: Row[]): Row[] {
  return rows.map((r) => (r.status === "awaiting_approval" ? { ...r, status: "not_added" } : r));
}

export function applyBatch(rows: Row[], results: BatchRowResult[]): Row[] {
  return rows.map((r) => {
    if (r.status !== "awaiting_approval") return r;
    const res = results.find((x) => same(x.wallet, r.wallet));
    if (!res) return { ...r, status: "not_added" };
    if (res.status === "covered") return { ...r, status: "covered", method: res.method ?? null };
    if (res.status === "error") return { ...r, status: "error", error: res.detail ?? "Couldn't add this wallet." };
    return {
      ...r, status: "needs_proof", code: res.code ?? null, asset: res.asset ?? null, amount: res.amount ?? null,
      expiresAt: res.expires_at ?? null,
    };
  });
}

export function sendSeen(rows: Row[], wallet: string, proofTx: string | null): Row[] {
  return rows.map((r) => (same(r.wallet, wallet) && r.status === "needs_proof" ? { ...r, status: "checking", proofTx } : r));
}

export function confirmed(rows: Row[], wallet: string): Row[] {
  return rows.map((r) => (same(r.wallet, wallet) ? { ...r, status: "covered", method: "self_transfer" } : r));
}

export function expireDue(rows: Row[], nowS: number): Row[] {
  return rows.map((r) =>
    (r.status === "needs_proof" || r.status === "checking") && r.expiresAt && r.expiresAt <= nowS ? { ...r, status: "expired" } : r);
}

export function removeRow(rows: Row[], wallet: string): Row[] {
  return rows.filter((r) => !(same(r.wallet, wallet) && (r.status === "not_added" || r.status === "error" || r.status === "expired")));
}

/** The row's words (MM wording, 16 Dec). */
export function rowText(r: Row): string {
  switch (r.status) {
    case "not_added": return "Not added yet";
    case "awaiting_approval": return "Waiting for your approval";
    case "needs_proof": return "Needs one send";
    case "checking": return "Checking your send…";
    case "covered": return r.method === "link" ? "Covered ✓ · linked to your staking wallet" : "Covered ✓";
    case "expired": return "Expired";
    case "error": return r.error ?? "Couldn't add this wallet";
  }
}

/** The first row that needs a send (step 3 shows one send box at a time). */
export const nextToProve = (rows: Row[]) => rows.find((r) => r.status === "needs_proof" || r.status === "checking") ?? null;
