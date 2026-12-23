import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAME } from "./config";
import type { TheftCase, Truth } from "./config";
import { newRound, score, withGuess } from "./game";

const make = (truth: Truth, n: number) => ({ id: `${truth}-${n}`, truth }) as TheftCase;
const BANK = [1, 2, 3, 4, 5].flatMap((n) => [make("real", n), make("fake", n)]);
const ROUNDS = 300;

describe("newRound", () => {
  it("picks five different cases with at least one of each, every time", () => {
    const lopsided = [make("real", 1), ...Array.from({ length: 20 }, (_, n) => make("fake", n))];
    for (let i = 0; i < ROUNDS; i++) {
      for (const cases of [BANK, lopsided]) {
        const { cards } = newRound(cases, 5);
        expect(new Set(cards.map((c) => c.id)).size).toBe(5);
        expect(new Set(cards.map((c) => c.truth)).size).toBe(2);
      }
    }
  });

  it("repeats nothing from the last round when the unseen cases have both kinds", () => {
    const seen = ["real-1", "real-2", "fake-1", "fake-2", "fake-3"];
    for (let i = 0; i < ROUNDS; i++) expect(newRound(BANK, 5, seen).cards.filter((c) => seen.includes(c.id))).toEqual([]);
  });

  it("gives three games with no repeat from 15 cases, 8 and 7", () => {
    const bank = [...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => make("real", n)), ...[1, 2, 3, 4, 5, 6, 7].map((n) => make("fake", n))];
    for (let i = 0; i < ROUNDS; i++) {
      const seen: string[] = [];
      for (let game = 0; game < 3; game++) {
        const { cards } = newRound(bank, 5, seen);
        expect(new Set(cards.map((c) => c.truth)).size).toBe(2);
        seen.push(...cards.map((c) => c.id));
      }
      expect(new Set(seen).size).toBe(15);
    }
  });

  it("brings back the oldest first once everything was seen", () => {
    const seen = BANK.map((c) => c.id);
    for (const c of newRound(BANK, 5, seen).cards) expect(seen.indexOf(c.id)).toBeLessThan(8);
  });

  it("still has both kinds when every real case was just seen", () => {
    const seen = [1, 2, 3, 4, 5].map((n) => `real-${n}`);
    expect(new Set(newRound(BANK, 5, seen).cards.map((c) => c.truth)).size).toBe(2);
  });
});

describe("score", () => {
  it("counts right guesses and ignores one past the end", () => {
    let round = { cards: [make("real", 1), make("fake", 1)], guesses: [] as Truth[] };
    round = withGuess(withGuess(round, "real"), "real");
    expect(score(round)).toBe(1);
    expect(withGuess(round, "fake")).toBe(round);
  });
});

it("the last line's cost of one fake matches the contract", () => {
  const types = readFileSync("contracts/protection-pool/src/types.rs", "utf8");
  const constant = (name: string) => Number(types.match(new RegExp(`pub const ${name}: i128 = (\\d+);`))?.[1]);
  const pct = (constant("MAX_STAKE_BPS") * (constant("TIER_C_RATIO") - 1)) / 100;
  expect(GAME.copy.fake_cost).toContain(` ${pct}% `);
});
