import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { evmClientFor } from "./evm-cctp";
import type { EvmNet } from "./evm-cctp";
import { decodeSignature, fromHex, toHexString } from "./poll";

const DIR = new URL(".", import.meta.url).pathname;
const sources = readdirSync(DIR).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"));

describe("shared chain code (B52 step 3, A1 + A2)", () => {
  it("never imports a pool's own network or pool file: the network is always an argument", () => {
    for (const f of sources) {
      const text = readFileSync(join(DIR, f), "utf8");
      expect(text, f).not.toMatch(/from "\.\.\/(stellar|solana)\//);
    }
  });

  it("refuses an Ethereum chain it does not know", () => {
    const net: EvmNet = { chainId: 999, rpcs: [], usdc: "0x0", tokenMessenger: "0x0", messageTransmitter: "0x0" };
    expect(() => evmClientFor(net)).toThrow(/Unknown Ethereum chain/);
  });

  it("reads a Stellar wallet's signature in base64 or hex, and nothing else", () => {
    const sig = Uint8Array.from({ length: 64 }, (_, i) => i);
    expect(decodeSignature(btoa(String.fromCharCode(...sig)))).toEqual(sig);
    expect(decodeSignature(toHexString(sig))).toEqual(sig);
    expect(decodeSignature("not base64 !!").length).toBe(0);
  });

  it("hex round-trips with or without 0x", () => {
    expect(toHexString(fromHex("0x00ff10"))).toBe("00ff10");
    expect(toHexString(fromHex("00ff10"))).toBe("00ff10");
  });
});
