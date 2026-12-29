import { describe, expect, it } from "vitest";
import { privateKeyOf, addressOf } from "./sign";
import { compare, enough } from "./imported";
import { newWords } from "./words";

const MIN = 4;

describe.each(["solana", "stellar", "evm"] as const)("the end of a %s address", (kind) => {
  it("is right from 4 characters up to all of it, in any case, also in an app's short form", async () => {
    const a = await addressOf(kind, newWords());
    for (const typed of [a, a.slice(-4), a.slice(-5), ` ${a.slice(-6)}\n`, a.toLowerCase(), a.slice(-4).toUpperCase(), `${a.slice(0, 4)}…${a.slice(-4)}`, `${a.slice(0, 6)}...${a.slice(-4)}`]) {
      expect(compare(typed, a, MIN), typed).toBe("right");
    }
  });
  it("is not its beginning, fewer characters, or another wallet's", async () => {
    const [a, b] = [await addressOf(kind, newWords()), await addressOf(kind, newWords())];
    expect(compare(a.slice(0, 8), a, MIN)).toBe("wrong");
    expect(compare(b, a, MIN)).toBe("wrong");
    for (const typed of ["", "  ", a.slice(-3), `${a.slice(0, 6)}…`]) expect(compare(typed, a, MIN), typed).toBe("short");
  });
  it("words or a private key pasted here are told apart from a wrong address", async () => {
    const words = newWords();
    const a = await addressOf(kind, words);
    for (const typed of [words, words.replaceAll(" ", "\n"), words.split(" ").slice(0, 2).join(" "), await privateKeyOf(kind, words)]) expect(compare(typed, a, MIN)).toBe("secret");
  });
});

it("a whole address of another wallet is wrong, never a secret, whatever its length", () => {
  const [short, long] = ["7".repeat(43), "8".repeat(44)];
  expect([compare(long, short, MIN), compare(short, long, MIN), compare("0x" + "a".repeat(64), short, MIN)]).toEqual(["wrong", "wrong", "secret"]);
});
it("Check waits for enough characters", () => {
  expect(["", "abc", "7xKX…gAs", "abcd", "7xKX…gAsU"].map((t) => enough(t, MIN))).toEqual([false, false, false, true, true]);
});
