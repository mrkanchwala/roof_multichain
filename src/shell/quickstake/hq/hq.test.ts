// settings.toml and text.toml hold exactly what the code uses: nothing missing, nothing left behind.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Q, T } from "./index";

const SRC = resolve(__dirname, "../../..");
const code = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => readFileSync(join(SRC, f), "utf8")).join("\n");

const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) =>
  typeof v === "object" ? (k === "errors" ? [] : Object.keys(v).map((x) => `${k}.${x}`)) : [k]).sort();
const used = (name: "Q" | "T") => {
  const found = [...code.matchAll(new RegExp(`\\b${name}\\.([a-z_]+(?:\\.[a-z_0-9]+)?)\\b`, "g"))].map((m) => m[1]);
  return [...new Set(found)].filter((k) => !k.startsWith("errors")).sort();
};

describe("quick stake settings and words", () => {
  it("text.toml has every word the screens use, and no other", () => expect(keys(T)).toEqual(used("T")));
  it("settings.toml has every number the code uses, and no other", () => expect(keys(Q)).toEqual(used("Q")));
  it("every error code is one the code can raise", () => {
    const fromServer = ["CAN_ADD_LIMIT"]; // backend/can_add.py
    expect(Object.keys(T.errors).filter((c) => !fromServer.includes(c) && !code.includes(`"${c}"`))).toEqual([]);
  });
});
