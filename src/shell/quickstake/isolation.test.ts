// F8: no code on roof.money can read the 12 words: the key code is another page, at another address. Follows every import from its entry; a dynamic import() is
// its own file, fetched only when it runs, so the first check stops there. `import type` is gone from the built page.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "../..");
/** Everything that makes, opens or reads the 12 words. It is in the key page's own build only. */
const KEY_CODE = ["keys/words.ts", "keys/vault.ts", "keys/sign.ts", "keys/serve.ts", "keys/checkBox.ts", "keys/main.ts"];

const STATIC = /(?:from|import)\s*["'](\.[^"']+)["']/g;
const ALL = /(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g;

const PAGE = ["main.tsx", "App.tsx", "chains/stellar/adapter.tsx", "chains/solana/adapter.tsx"];
function reach(links: RegExp, from = PAGE): Set<string> {
  const seen = new Set<string>();
  const todo = from.map((f) => join(SRC, f));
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
  it("is never on the main page, not even in a file it loads later", () => {
    const all = reach(ALL);
    expect(all.has("shell/quickstake/QuickStake.tsx")).toBe(true); // the check follows on-demand files too
    expect(KEY_CODE.filter((f) => all.has(f))).toEqual([]);
  });
  it("is all in the key page (the check itself works)", () => {
    expect(KEY_CODE.filter((f) => reach(STATIC, ["keys/main.ts"]).has(f))).toEqual(KEY_CODE);
  });
  it("the key page takes nothing else from the site: every file it uses is on this list", () => {
    const own = [...reach(ALL, ["keys/main.ts"])].filter((f) => !f.startsWith("keys/")).sort();
    expect(own).toEqual(["chains/shared/poll.ts", "shell/quickstake/hq/index.ts"]);
  });
  it("the key page has its own address", () => expect(new URL(__KEYS__.url).origin).not.toBe(__KEYS__.parent));
});
