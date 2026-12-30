import { Keypair } from "@stellar/stellar-sdk";
import { createPublicKey, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { recoverMessageAddress } from "viem";
import { addressOf, privateKeyOf, sign } from "./sign";
import { maskedWords, newWords } from "./words";

const ABOUT = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const HELLO = new TextEncoder().encode("hello");

describe("the 12 words", () => {
  // Published vectors: the BIP-39 phrase every wallet documents, and SEP-0005 test 1 for Stellar.
  it("open the published address on each chain", async () => {
    expect(await addressOf("evm", ABOUT)).toBe("0x9858EfFD232B4033E47d90003D41EC34EcaEda94");
    expect(await addressOf("solana", ABOUT)).toBe("HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk");
    const sep5 = "illness spike retreat truth genius clock brain pass fit cave bargain toe";
    expect(await addressOf("stellar", sep5)).toBe("GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6");
  });

  it("give the private key each wallet app imports, for the same address", async () => {
    const { createKeyPairSignerFromBytes, getBase58Encoder } = await import("@solana/kit");
    const { privateKeyToAccount } = await import("viem/accounts");
    // Published vectors: BIP-39 "abandon" on Ethereum, SEP-0005 test 1.
    expect(await privateKeyOf("evm", ABOUT)).toBe("0x1ab42cc412b618bdea3a599e3c9bae199ebf030895b039e9db1e30dafb12b727");
    const sep5 = "illness spike retreat truth genius clock brain pass fit cave bargain toe";
    expect(await privateKeyOf("stellar", sep5)).toBe("SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN");
    for (const words of [ABOUT, newWords()]) {
      expect(privateKeyToAccount((await privateKeyOf("evm", words)) as `0x${string}`).address).toBe(await addressOf("evm", words));
      expect(Keypair.fromSecret(await privateKeyOf("stellar", words)).publicKey()).toBe(await addressOf("stellar", words));
      const bytes = new Uint8Array(getBase58Encoder().encode(await privateKeyOf("solana", words)));
      expect((await createKeyPairSignerFromBytes(bytes)).address).toBe(await addressOf("solana", words));
    }
  });

  it("are 12, new every time, and refused when changed", async () => {
    const all = new Set(Array.from({ length: 50 }, newWords));
    expect(all.size).toBe(50);
    for (const w of all) expect(w.split(" ")).toHaveLength(12);
    await expect(addressOf("solana", ABOUT.replace("about", "abandon"))).rejects.toThrow("STAKING_WALLET_UNREADABLE");
  });

  it("show only their last 3 letters", () => expect(maskedWords(ABOUT)).toBe("•••••• out"));
});

const opened = async (kind: "solana" | "evm" | "stellar") => ({
  address: await addressOf(kind, ABOUT), signMessage: (bytes: Uint8Array) => sign(kind, ABOUT, { what: "message", bytes }) as Promise<string>,
});

describe("the staking wallet signs as a wallet app would", () => {
  it("Solana: plain Ed25519", async () => {
    const w = await opened("solana");
    const { getAddressEncoder, address } = await import("@solana/kit");
    const raw = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(getAddressEncoder().encode(address(w.address)))]);
    const key = createPublicKey({ key: raw, format: "der", type: "spki" });
    expect(verify(null, HELLO, key, Buffer.from(await w.signMessage(HELLO), "hex"))).toBe(true);
  });
  it("Ethereum: personal_sign", async () => {
    const w = await opened("evm");
    expect(await recoverMessageAddress({ message: "hello", signature: `0x${await w.signMessage(HELLO)}` })).toBe(w.address);
  });
  it("Stellar: SEP-53", async () => {
    const w = await opened("stellar");
    expect(Keypair.fromPublicKey(w.address).verifyMessage(Buffer.from(HELLO), Buffer.from(await w.signMessage(HELLO), "hex"))).toBe(true);
  });
  it("refuses a request for another chain", async () => {
    await expect(sign("stellar", ABOUT, { what: "solana", tx: new Uint8Array(1) })).rejects.toThrow("KEYS_REFUSED");
  });
});
