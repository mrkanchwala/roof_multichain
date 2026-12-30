// Quick stake's settings and words (hq/settings.toml, hq/text.toml), baked in by vite/quickStake.ts, which
// fails the build when a key is missing.
import type { LocalKind } from "../../../chains/shared/local-wallet";

declare const __QUICK__: { settings: QuickSettings; text: QuickText };

export type QuickSettings = {
  page: { path: string; mask_chars: number; clipboard_clear_secs: number };
  fees: {
    solana_sol: string; stellar_xlm: string; evm_gas: number; evm_margin_pct: number;
    keep_solana_sol: string; keep_stellar_xlm: string; evm_send_gas: number; solana_unit_limit: number; solana_unit_price: number;
  };
  cover: { poll_secs: number; tries: number; starts_after_days: number };
  funding: { poll_secs: number; tries: number; resend_after_secs: number };
  lag: { poll_secs: number; tries: number };
  start: { poll_secs: number };
  keys: { answer_secs: number };
  import: { min_chars: number };
  save: { answer_secs: number };
  phone: { link_minutes: number; return_wait_secs: number };
};
type Lines<K extends string> = Record<K, string>;
export type QuickText = {
  close: string; approval: string; approvals: string;
  start: Lines<"title" | "stake" | "under" | "claim" | "reading" | "phone" | "low" | "low_bridge" | "low_fee" | "taken" | "other" | "other_open" | "failed" | "failed_again" | "of" | "unread" | "no_pool">;
  import: Lines<"title" | "guide" | "why" | "ask" | "box" | "placeholder" | "button" | "short" | "wrong" | "secret" | "done" | "later">;
  fund: Lines<"title" | "trust" | "stake" | "bridge" | "send" | "send_eth" | "send_usdc" | "busy" | "busy_of" | "checking" | "sending" | "reconnect" | "no_fee">;
  bridge: Lines<"circle" | "crossed" | "delayed" | "unknown" | "late_circle" | "late_pool">;
  work: Lines<"opening" | "title" | "staking" | "moving" | "adding" | "wait" | "wait_bridge" | "retry" | "finish_title" | "finish" | "finish_sent">;
  done: Lines<"wallet" | "not_backed" | "backup" | "starts" | "yours">;
  backup: Lines<"title" | "not_yet" | "words" | "trust" | "copy" | "copy_key" | "copied" | "failed">;
  back: Lines<"button" | "first" | "why">;
  save: Lines<"step" | "left" | "switch" | "button" | "wrong" | "got" | "sign" | "sign_button" | "waiting" | "silent" | "refused" | "again" | "after" | "done">;
  prove: Lines<"message">;
  cover: Lines<"address" | "add" | "approve" | "auto" | "added" | "another" | "failed" | "failed_again"> & { refused: Record<string, string> };
  withdraw: Lines<"button" | "all" | "yield_only" | "max" | "over" | "done" | "ends">;
  guide: Lines<"connect" | "stake" | "approve" | "wait" | "save" | "first" | "another" | "prove">;
  claim: Lines<"used" | "ended" | "waiting" | "waiting_open" | "need_wallet" | "need_stake" | "list">;
  backing: Lines<"connect" | "title" | "none" | "reading" | "failed" | "what" | "wait" | "counting" | "waiting" | "count" | "request" | "daily" | "notice" | "requested" | "collect" | "cancel" | "bridge" | "short">;
  home: Lines<"waiting" | "waiting_plain" | "button" | "running" | "cost" | "cost_small" | "low" | "done" | "done_plain">;
  errors: Record<string, string>;
};

export const Q: QuickSettings = __QUICK__.settings;
export const T: QuickText = __QUICK__.text;

/** Fills {name}. A missing value stays visible, so a test catches it. */
export const fill = (line: string, v: Record<string, string | number> = {}): string =>
  line.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all));

export const approvalsText = (n: number): string => (n === 1 ? T.approval : fill(T.approvals, { n }));

/** Ethereum can't batch ETH and USDC in one approval. */
export const approvals = (kind: LocalKind | null): number => (kind === "evm" ? 2 : 1);

/** The one line under the Stake button. The count is quick stake's own, so only a first stake shows it. */
export const stakeHint = (quick: boolean, kind: LocalKind | null): string =>
  quick && kind ? fill(T.start.under, { approvals: approvalsText(approvals(kind)) }) : T.start.claim;
