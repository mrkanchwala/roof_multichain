// S3: the main page loads no key code until a stake starts. Follows every import from its entry; a dynamic import() is
// its own file, fetched only when it runs, so the first check stops there. `import type` is gone from the built page.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "../..");
const KEY_CODE = ["shell/quickstake/words.ts", "shell/quickstake/vault.ts", "shell/quickstake/signer.ts"];

const STATIC = /(?:from|import)\s*["'](\.[^"']+)["']/g;
const ALL = /(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g;

function reach(links: RegExp): Set<string> {
  const seen = new Set<string>();
  const todo = [join(SRC, "main.tsx"), join(SRC, "App.tsx"), join(SRC, "chains/stellar/adapter.tsx"), join(SRC, "chains/solana/adapter.tsx")];
  while (todo.length) {
    const file = todo.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, "utf8").replace(/import type [^;]*;/g, "").matchAll(links)) {
      const base = resolve(dirname(file), m[1]);
      const hit = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((p) => /\.tsx?$/.test(p) && existsSync(p));
      if (hit) todo.push(hit);
    }
  }
  return new Set([...seen].map((f) => f.slice(SRC.length + 1)));
}

describe("key code", () => {
  it("is not loaded with the main page or either pool", () => {
    const first = reach(STATIC);
    expect(first.size).toBeGreaterThan(100);
    expect(KEY_CODE.filter((f) => first.has(f))).toEqual([]);
  });
  it("is loaded once a stake starts (the check itself works)", () => {
    expect(KEY_CODE.filter((f) => reach(ALL).has(f))).toEqual(KEY_CODE);
  });
});
