import { Keypair } from "@stellar/stellar-sdk";
import { createPublicKey, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { recoverMessageAddress } from "viem";
import type { EvmNet } from "../../chains/shared/evm-cctp";
import { walletFromWords } from "./signer";
import { maskedWords, newWords } from "./words";

const NET: EvmNet = { chainId: 11155111, rpcs: ["http://localhost:1"], usdc: "0x", tokenMessenger: "0x", messageTransmitter: "0x" };
const ABOUT = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const HELLO = new TextEncoder().encode("hello");

describe("the 12 words", () => {
  // Published vectors: the BIP-39 phrase every wallet documents, and SEP-0005 test 1 for Stellar.
  it("open the published address on each chain", async () => {
    expect((await walletFromWords("evm", ABOUT, NET)).address).toBe("0x9858EfFD232B4033E47d90003D41EC34EcaEda94");
    expect((await walletFromWords("solana", ABOUT, NET)).address).toBe("HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk");
    const sep5 = "illness spike retreat truth genius clock brain pass fit cave bargain toe";
    expect((await walletFromWords("stellar", sep5, NET)).address).toBe("GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6");
  });

  it("are 12, new every time, and refused when changed", async () => {
    const all = new Set(Array.from({ length: 50 }, newWords));
    expect(all.size).toBe(50);
    for (const w of all) expect(w.split(" ")).toHaveLength(12);
    await expect(walletFromWords("solana", ABOUT.replace("about", "abandon"), NET)).rejects.toThrow("STAKING_WALLET_UNREADABLE");
  });

  it("show only their last 3 letters", () => expect(maskedWords(ABOUT)).toBe("•••••• out"));
});

describe("the staking wallet signs as a wallet app would", () => {
  it("Solana: plain Ed25519", async () => {
    const w = await walletFromWords("solana", ABOUT, NET);
    const { getAddressEncoder, address } = await import("@solana/kit");
    const raw = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(getAddressEncoder().encode(address(w.address)))]);
    const key = createPublicKey({ key: raw, format: "der", type: "spki" });
    expect(verify(null, HELLO, key, Buffer.from(await w.signMessage(HELLO), "hex"))).toBe(true);
  });
  it("Ethereum: personal_sign", async () => {
    const w = await walletFromWords("evm", ABOUT, NET);
    expect(await recoverMessageAddress({ message: "hello", signature: `0x${await w.signMessage(HELLO)}` })).toBe(w.address);
  });
  it("Stellar: SEP-53", async () => {
    const w = await walletFromWords("stellar", ABOUT, NET);
    expect(Keypair.fromPublicKey(w.address).verifyMessage(Buffer.from(HELLO), Buffer.from(await w.signMessage(HELLO), "hex"))).toBe(true);
  });
  it("refuses a request for another chain", async () => {
    const w = await walletFromWords("stellar", ABOUT, NET);
    await expect(w.evmRequest("eth_sendTransaction", [])).rejects.toThrow("can't sign");
  });
});
