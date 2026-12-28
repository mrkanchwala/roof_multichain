// Signs with the key the 12 words open (B66). Runs only on the key page; nothing here talks to a network.
import { createKeyPairSignerFromPrivateKeyBytes, getTransactionDecoder, getTransactionEncoder, partiallySignTransaction, signBytes } from "@solana/kit";
import { Keypair, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { LocalKind } from "../chains/shared/local-wallet";
import { isOurProof } from "./prove";
import type { ToSign } from "./protocol";
import { ed25519Secret, evmAccount } from "./words";

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const solana = (words: string) => createKeyPairSignerFromPrivateKeyBytes(ed25519Secret("solana", words));
const stellar = (words: string) => Keypair.fromRawEd25519Seed(Buffer.from(ed25519Secret("stellar", words)));

export async function addressOf(kind: LocalKind, words: string): Promise<string> {
  if (kind === "solana") return (await solana(words)).address;
  return kind === "stellar" ? stellar(words).publicKey() : evmAccount(words).address;
}

async function message(kind: LocalKind, words: string, m: Uint8Array): Promise<string> {
  if (kind === "solana") return hex(await signBytes((await solana(words)).keyPair.privateKey, m));
  if (kind === "stellar") return hex(stellar(words).signMessage(Buffer.from(m)));
  return (await evmAccount(words).signMessage({ message: { raw: m } })).slice(2);
}

/** Refuses another chain's request, and our own "this app holds the wallet" proof: only the user's app may answer that. */
export async function sign(kind: LocalKind, words: string, s: ToSign): Promise<string | Uint8Array> {
  if ((s.what !== "message" && s.what !== kind) || isOurProof(s)) throw new Error("KEYS_REFUSED");
  if (s.what === "message") return message(kind, words, s.bytes);
  if (s.what === "solana" && kind === "solana") {
    const signed = await partiallySignTransaction([(await solana(words)).keyPair], getTransactionDecoder().decode(s.tx));
    return new Uint8Array(getTransactionEncoder().encode(signed));
  }
  if (s.what === "stellar" && kind === "stellar") {
    const tx = TransactionBuilder.fromXDR(s.xdr, s.passphrase) as Transaction;
    tx.sign(stellar(words));
    return tx.toXDR();
  }
  if (s.what === "evm" && kind === "evm") return evmAccount(words).signTransaction({ type: "eip1559", ...s.tx });
  throw new Error("KEYS_REFUSED");
}
