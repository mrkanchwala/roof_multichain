// Every build check on the "Real theft or fake?" cases (B64) must stop a bad case.
import { readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { describe, expect, it } from "vitest";
import { theftPage } from "./theftCases";

const read = (f: string) => parse(readFileSync(new URL(`../hq/${f}`, import.meta.url), "utf8")) as Record<string, unknown>;
const settings = read("real-or-fake.toml");

type Case = Record<string, unknown>;
const TX = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const real = (n: number): Case => ({
  id: `real-${n}`, truth: "real", theft_type: "phishing", title: "My wallet was emptied", quote: "I clicked a link.",
  staked_usd: 100, staked_ago: "5 months ago", lost_usd: 2400, lost_asset: "USDC", chain: "eth", tx: TX(n),
  safu: "real", reason: "A fake page.", report_url: "https://example.com/report", report_label: "Read the report",
});
const fake = (n: number): Case => {
  const { report_url: _u, report_label: _l, ...rest } = real(n + 100);
  return { ...rest, id: `fake-${n}`, truth: "fake", safu: "fake", reason: "We staged it." };
};
const bank = (change: Case = {}, live = true) => {
  const cases = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => [real(n), fake(n)]);
  cases[0] = { ...cases[0], ...change };
  return { live, cases };
};
const load = (b: Record<string, unknown>, preview = false) => theftPage(settings, b, preview);

describe("theftPage", () => {
  it("accepts a good live bank and builds the links", () => {
    const { on, page } = load(bank());
    expect(on).toBe(true);
    expect(page.cases).toHaveLength(16);
    expect(page.cases[0].tx_url).toBe(`https://etherscan.io/tx/${TX(1)}`);
    expect(page.cases[1].report).toBeNull();
  });

  it.each([
    ["an amount too small", { lost_usd: 499 }, /lost_usd/],
    ["an amount too big", { lost_usd: 5001 }, /lost_usd/],
    ["a bad transaction id", { tx: "0x12" }, /not a eth transaction/],
    ["an unknown chain", { chain: "doge" }, /not known/],
    ["a transaction used twice", { tx: TX(2) }, /used twice/],
    ["an id used twice", { id: "real-2" }, /used twice/],
    ["a real theft with no report", { report_url: undefined }, /report_url/],
    ["a report that is not a web link", { report_url: "javascript:alert(1)" }, /report_url/],
    ["a scan answer that differs from the truth", { safu: "fake" }, /match the truth/],
    ["a missing scan answer", { safu: undefined }, /match the truth/],
    ["a phrase the cards do not use", { quote: "It all Went To one address" }, /went to/],
    ["a missing line", { reason: "" }, /reason is missing/],
    ["a placeholder in a live bank", { placeholder: true }, /placeholder/],
  ])("refuses %s", (_name, change, message) => {
    expect(() => load(bank(change))).toThrow(message);
  });

  it("refuses too few on a side, or too few in all", () => {
    const b = bank();
    const without = (truth: string, n: number) => b.cases.filter((c) => c.truth !== truth || Number(String(c.id).split("-")[1]) > n);
    expect(() => load({ ...b, cases: without("real", 2) })).toThrow(/6 real cases/);
    expect(() => load({ ...b, cases: b.cases.slice(2) })).toThrow(/14 cases, at least 15/);
  });

  it("keeps the page off, with no case in the bundle, until live", () => {
    const { on, page } = load(bank({}, false));
    expect(on).toBe(false);
    expect(page.cases).toEqual([]);
  });

  it("never ships the placeholder bank by accident, and shows it in a preview", () => {
    const b = read("theft-cases.toml");
    const placeholders = (b.cases as Case[]).some((c) => c.placeholder === true);
    if (!placeholders) return;
    expect(() => load({ ...b, live: true })).toThrow(/placeholder/);
    const { page } = load(b, true);
    for (const c of page.cases.filter((x) => x.placeholder)) expect([c.safu, c.tx_url, c.report]).toEqual([null, null, null]);
  });
});
