// S3: only /stake may load key code. Walks every import from the home page's entry.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "../..");
const KEY_CODE = ["shell/quickstake/words.ts", "shell/quickstake/vault.ts", "shell/quickstake/signer.ts"];

function reach(entry: string): Set<string> {
  const seen = new Set<string>();
  const todo = [join(SRC, entry)];
  while (todo.length) {
    const file = todo.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
      const base = resolve(dirname(file), m[1]);
      const hit = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((p) => /\.tsx?$/.test(p) && existsSync(p));
      if (hit) todo.push(hit);
    }
  }
  return new Set([...seen].map((f) => f.slice(SRC.length + 1)));
}

describe("key code", () => {
  it("is never reachable from the home page", () => {
    const home = reach("main.tsx");
    expect(home.size).toBeGreaterThan(100);
    expect(KEY_CODE.filter((f) => home.has(f))).toEqual([]);
  });
  it("is reachable from /stake (the check itself works)", () => {
    const stake = reach("stake-main.tsx");
    expect(KEY_CODE.filter((f) => stake.has(f))).toEqual(KEY_CODE);
  });
});
