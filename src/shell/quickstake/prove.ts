// Does the user's own app really hold the new wallet's key (B66 review F3)? A wallet app can show an address it only
// watches, so before our copy of the words is deleted it signs once, and the signature is checked here.
import { Account, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import nacl from "tweetnacl";
import { verifyMessage } from "viem";
import type { Hex } from "viem";
import { fromHex, toHexString } from "../../chains/shared/poll";
import { b58 } from "../wallet/deeplinkWire";
import { fill, T } from "./hq";
import type { Payer } from "./pool";

const TIMEOUT_SECS = 300;
const text = (address: string) => fill(T.prove.message, { address, code: toHexString(crypto.getRandomValues(new Uint8Array(16))) });

/** Stellar wallets sign transactions, not all of them messages: one with sequence 0, which no network accepts. */
async function stellarHolds(payer: Payer, address: string, passphrase: string): Promise<boolean> {
  const tx = new TransactionBuilder(new Account(address, "-1"), { fee: "100", networkPassphrase: passphrase })
    .addOperation(Operation.manageData({ name: "roof_saved", value: Buffer.from(crypto.getRandomValues(new Uint8Array(32))) }))
    .setTimeout(TIMEOUT_SECS).build();
  const signed = TransactionBuilder.fromXDR(await payer.stellarSign(tx.toXDR(), address), passphrase);
  const key = Keypair.fromPublicKey(address);
  return signed.signatures.some((s) => key.verify(tx.hash(), Buffer.from(s.signature.value)));
}

/** Asks the connected wallet for one signature; true only when it is `address`'s own. */
export async function holdsKey(payer: Payer, address: string, passphrase: string): Promise<boolean> {
  if (payer.kind === "stellar") return stellarHolds(payer, address, passphrase);
  const message = text(address);
  const signature = await payer.signMessage(message);
  if (payer.kind === "evm") return verifyMessage({ address: address as Hex, message, signature: `0x${signature}` }).catch(() => false);
  return nacl.sign.detached.verify(new TextEncoder().encode(message), fromHex(signature), b58.dec(address));
}
