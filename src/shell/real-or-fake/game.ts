// The game's own logic, no drawing: pick a round, record a guess, count the score.
import type { TheftCase, Truth } from "./config";

export interface Round {
  cards: TheftCase[];
  /** One per card answered so far, in order. */
  guesses: Truth[];
}

type Random = () => number;

function shuffle<T>(items: readonly T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `size` different cases in random order, always at least one real and one fake. `seen` (oldest first) come
 *  back only when the unseen ones run out, oldest first. The real/fake split is random too, but never one that
 *  uses up a side early and so forces a repeat while enough unseen cases are left. */
export function newRound(cases: readonly TheftCase[], size: number, seen: readonly string[] = [], random: Random = Math.random): Round {
  const side = (truth: Truth) => {
    const all = shuffle(cases.filter((c) => c.truth === truth), random);
    const fresh = all.filter((c) => !seen.includes(c.id));
    const old = all.filter((c) => seen.includes(c.id)).sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id));
    return { queue: [...fresh, ...old], fresh: fresh.length };
  };
  const real = side("real"), fake = side("fake");
  const gamesAfter = Math.max(0, Math.floor((real.fresh + fake.fresh) / size) - 1);
  const splits = Array.from({ length: size - 1 }, (_, i) => i + 1)
    .filter((n) => n <= real.queue.length && size - n <= fake.queue.length)
    .map((n) => {
      const repeats = Math.max(0, n - real.fresh) + Math.max(0, size - n - fake.fresh);
      const short = Math.max(0, gamesAfter - (real.fresh - n)) + Math.max(0, gamesAfter - (fake.fresh - (size - n)));
      return { n, cost: repeats * size + short };
    });
  const best = Math.min(...splits.map((s) => s.cost));
  const { n } = shuffle(splits.filter((s) => s.cost === best), random)[0];
  return { cards: shuffle([...real.queue.slice(0, n), ...fake.queue.slice(0, size - n)], random), guesses: [] };
}

export function withGuess(round: Round, guess: Truth): Round {
  if (round.guesses.length >= round.cards.length) return round;
  return { ...round, guesses: [...round.guesses, guess] };
}

export function score(round: Round): number {
  return round.guesses.filter((g, i) => g === round.cards[i].truth).length;
}
