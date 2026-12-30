// Does the user's own app really hold the new wallet's key (B66 review F3)? A wallet app can show an address it only
// watches, so before the words are deleted it signs once, and the signature is checked HERE, against a question asked here.
import { Account, FeeBumpTransaction, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { address as solanaAddress, getAddressEncoder, getTransactionDecoder } from "@solana/kit";
import nacl from "tweetnacl";
import { verifyMessage } from "viem";
import type { Hex } from "viem";
import type { LocalKind } from "../chains/shared/local-wallet";
import { fromHex, toHexString } from "../chains/shared/poll";
import { fill, T } from "../shell/quickstake/hq";
import type { ToSign } from "./protocol";

const TIMEOUT_SECS = 300;
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
/** The data name only our own Stellar question carries. */
const STELLAR_ASK = "roof_saved";
/** The proof's fixed first words. */
const OPENING = T.prove.message.slice(0, T.prove.message.indexOf("{"));

export type Challenge = { address: string; text: string; passphrase: string };

/** Stellar wallets sign transactions, not all of them messages: one with sequence 0, which no network accepts. */
export function challenge(kind: LocalKind, address: string, passphrase: string): Challenge {
  if (kind !== "stellar") return { address, passphrase, text: fill(T.prove.message, { address, code: toHexString(random(16)) }) };
  const tx = new TransactionBuilder(new Account(address, "-1"), { fee: "100", networkPassphrase: passphrase })
    .addOperation(Operation.manageData({ name: STELLAR_ASK, value: Buffer.from(random(32)) }))
    .setTimeout(TIMEOUT_SECS).build();
  return { address, passphrase, text: tx.toXDR() };
}

/** True only when `answer` is `c.address`'s own signature on `c`. */
export async function answered(kind: LocalKind, c: Challenge, answer: string): Promise<boolean> {
  try {
    if (kind === "stellar") {
      const hash = TransactionBuilder.fromXDR(c.text, c.passphrase).hash();
      const key = Keypair.fromPublicKey(c.address);
      return TransactionBuilder.fromXDR(answer, c.passphrase).signatures.some((s) => key.verify(hash, Buffer.from(s.signature.value)));
    }
    if (kind === "evm") return await verifyMessage({ address: c.address as Hex, message: c.text, signature: `0x${answer}` });
    return nacl.sign.detached.verify(new TextEncoder().encode(c.text), fromHex(answer), new Uint8Array(getAddressEncoder().encode(solanaAddress(c.address))));
  } catch {
    return false;
  }
}

/** Is this our own proof question? The words' own key must never answer it: that would delete words nobody saved. Told
 *  by its name, not by sequence 0: the pool's sign-ins have that too, and refusing them left stakes uncovered (28 Dec). */
export function isOurProof(s: ToSign): boolean {
  const asks = (b: Uint8Array) => new TextDecoder().decode(b).startsWith(OPENING);
  if (s.what === "message") return asks(s.bytes);
  if (s.what === "solana") return asks(getTransactionDecoder().decode(s.tx).messageBytes as unknown as Uint8Array);
  if (s.what !== "stellar") return false;
  const tx = TransactionBuilder.fromXDR(s.xdr, s.passphrase);
  return !(tx instanceof FeeBumpTransaction) && tx.operations.some((o) => o.type === "manageData" && o.name === STELLAR_ASK);
}
