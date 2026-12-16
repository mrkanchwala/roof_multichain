// Every rule name the site reads from the program exists in the IDL, and an adjustable number is
// read live from the pool (`setting`), never as the IDL's starting value (`num`). A missing name
// throws when the page loads, so this runs before any build ships.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { IDL } from "./pool";

const SRC = new URL("..", import.meta.url).pathname;
const READERS = { num: "", pubkey: "", bytes: "", setting: "SETTING_" } as const;
type Reader = keyof typeof READERS;
const CALL = /\b(num|pubkey|bytes|setting)\((?:[^,()]+,\s*)?"([A-Z0-9_]+)"\)/g;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [path] : [];
  });
}

function reads(): { file: string; reader: Reader; name: string }[] {
  return sources(SRC).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(CALL)].map((m) => ({
      file: file.slice(SRC.length),
      reader: m[1] as Reader,
      name: m[2],
    })),
  );
}

const constants = new Set(IDL.constants.map((c) => c.name));

describe("IDL names the site reads", () => {
  it("finds the reads (the scan itself works)", () => {
    expect(reads().length).toBeGreaterThan(10);
  });

  it("every name exists in the IDL", () => {
    const missing = reads().filter((r) => !constants.has(READERS[r.reader] + r.name));
    expect(missing).toEqual([]);
  });

  it("an adjustable setting is never read as a fixed number", () => {
    const fixed = reads().filter((r) => r.reader === "num" && constants.has(`SETTING_${r.name}`));
    expect(fixed).toEqual([]);
  });
});
