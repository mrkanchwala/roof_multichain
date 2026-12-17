// B52 step 3, A1: Ethereum and Stellar wallets on the Solana pool use the Solana pool's OWN networks (from
// vite.config.ts solanaPoolFile), never the Stellar page's pool file, which is mainnet in production. A
// mainnet burn towards a devnet pool would be lost money.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { POOL } from "./pool";

const ETHEREUM_MAINNET = 1;
const SEPOLIA = 11155111;
const STELLAR_PUBNET = "Public Global Stellar Network ; September 2015";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

describe("Solana pool networks (A1)", () => {
  it("a test cluster gets Sepolia and Stellar testnet, never a mainnet", () => {
    expect(POOL.cluster).not.toBe("mainnet");
    expect(POOL.evm.chain_id).toBe(SEPOLIA);
    expect(POOL.evm.chain_id).not.toBe(ETHEREUM_MAINNET);
    expect(POOL.stellar.passphrase).not.toBe(STELLAR_PUBNET);
  });

  it("has every Circle value a cross-chain stake needs", () => {
    expect(POOL.cctpDomains).toEqual({ evm: 0, solana: 5, stellar: 27 });
    expect(POOL.stellarTokenMessenger).toMatch(/^C[A-Z2-7]{55}$/);
    expect(POOL.stellarForwarder).toMatch(/^C[A-Z2-7]{55}$/);
    expect(POOL.stellar.usdc_sac).toMatch(/^C[A-Z2-7]{55}$/);
    for (const a of [POOL.evm.usdc, POOL.evm.token_messenger_v2, POOL.evm.message_transmitter_v2]) {
      expect(a).toMatch(/^0x[0-9a-fA-F]{40}$/);
    }
  });

  it("no Solana pool code imports the Stellar page's network or pool file", () => {
    const root = new URL("..", import.meta.url).pathname;
    for (const f of files(root)) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/stellar\/lib\/(network|pool|crosschain)"/);
    }
  });
});
