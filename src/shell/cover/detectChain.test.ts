import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { detectChain, splitPasted } from "./detectChain";

const EVM = "0x" + "ab".repeat(20);
const XLM = Keypair.random().publicKey();
const SOL = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

describe("detectChain", () => {
  it("reads the chain from the address", () => {
    expect(detectChain(EVM, "sepolia")).toBe("sepolia");
    expect(detectChain(EVM, "eth")).toBe("eth");
    expect(detectChain(XLM, "eth")).toBe("stellar");
    expect(detectChain(SOL, "eth")).toBe("solana");
    expect(detectChain("  " + SOL + " ", "eth")).toBe("solana");
  });
  it("is null for anything else", () => {
    expect(detectChain("hello", "eth")).toBeNull();
    expect(detectChain("0x1234", "eth")).toBeNull();
  });
});

describe("splitPasted", () => {
  it("splits on lines, commas and spaces", () => {
    expect(splitPasted(`${EVM}\n${XLM}, ${SOL}\n\n`)).toEqual([EVM, XLM, SOL]);
  });
});
