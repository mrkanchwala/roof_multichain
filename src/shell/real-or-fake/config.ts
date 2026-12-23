// The "Real theft or fake?" page's copy and cases (hq/real-or-fake.toml, hq/theft-cases.toml), baked in at
// build time and checked by vite/theftCases.ts.
import type { TheftCase } from "../../../vite/theftCases";

export type { TheftCase, Truth } from "../../../vite/theftCases";

type CopyKey =
  | "title" | "lead" | "start" | "start_note" | "placeholder_note" | "ask" | "truth_real" | "truth_fake"
  | "verdict_pending" | "tx_link" | "score_line" | "score_line_perfect" | "again" | "share" | "share_done"
  | "share_text" | "score_note" | "scan_title" | "rules_title" | "fake_cost" | "next_lead" | "next_pool" | "next_stake";

export interface RealOrFakeConfig {
  rules: { cards_per_round: number };
  copy: Record<CopyKey, string>;
  steps: { name: string; text: string }[];
  cases: TheftCase[];
}

declare const __REAL_OR_FAKE__: RealOrFakeConfig;

export const GAME: RealOrFakeConfig = __REAL_OR_FAKE__;
