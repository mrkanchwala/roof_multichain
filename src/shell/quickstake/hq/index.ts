// Quick stake's settings and words (hq/settings.toml, hq/text.toml), baked in by vite/quickStake.ts, which
// fails the build when a key is missing.
declare const __QUICK__: { settings: QuickSettings; text: QuickText };

export type QuickSettings = {
  page: { path: string; mask_chars: number; clipboard_clear_secs: number };
  fees: {
    solana_sol: string; stellar_xlm: string; evm_gas: number; evm_margin_pct: number;
    keep_solana_sol: string; keep_stellar_xlm: string; evm_send_gas: number; solana_unit_limit: number; solana_unit_price: number;
  };
  cover: { poll_secs: number; tries: number; starts_after_days: number };
  funding: { poll_secs: number; tries: number; resend_after_secs: number };
  phone: { link_minutes: number; return_wait_secs: number };
};
type Lines<K extends string> = Record<K, string>;
export type QuickText = {
  steps: string[]; close: string; approval: string; approvals: string;
  start: Lines<"title" | "connect" | "stake" | "under" | "phone" | "already" | "low" | "taken" | "another" | "of" | "overflow">;
  fund: Lines<"title" | "trust" | "stake" | "bridge" | "fees" | "send" | "send_eth" | "send_usdc" | "sent" | "under" | "busy" | "reconnect">;
  work: Lines<"title" | "funded" | "staking" | "moving" | "adding" | "retry" | "ready" | "finish_title" | "finish">;
  done: Lines<"staked" | "wallet" | "not_backed" | "backed" | "backup" | "cover_title" | "count" | "starts" | "add" | "optional" | "one_left" | "yours">;
  backup: Lines<"title" | "not_yet" | "why" | "trust" | "copy" | "copied" | "import" | "connect" | "later" | "done">;
  back: Lines<"title" | "body" | "button">;
  withdraw: Lines<"landed" | "ends">;
  errors: Record<string, string>;
};

export const Q: QuickSettings = __QUICK__.settings;
export const T: QuickText = __QUICK__.text;

/** Fills {name}. A missing value stays visible, so a test catches it. */
export const fill = (line: string, v: Record<string, string | number> = {}): string =>
  line.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all));

export const approvalsText = (n: number): string => (n === 1 ? T.approval : fill(T.approvals, { n }));
