import {
  AccountRole,
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  getPublicKeyFromAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  verifySignature,
} from "@solana/kit";
import type { Address, Transaction } from "@solana/kit";

import { SYSTEM_PROGRAM_ID } from "../../chains/shared/solana-ids";
import { connectSolanaWallet, onSolanaAccount, signSolanaTransaction, solanaWallets } from "../../chains/shared/solana-wallet";
import type { SolanaWalletOption } from "../../chains/shared/solana-wallet";
import type { ProofNet, ProofTarget, ProofWallet } from "./types";
import { WrongAccount } from "./types";
import { baseUnits } from "./units";

const SYSTEM_PROGRAM = address(SYSTEM_PROGRAM_ID);
/** System program instruction index of Transfer. */
const TRANSFER = 2;

/** System Transfer of `lamports` from `wallet` to itself (u32 index + u64 amount, little-endian). */
export function selfTransferIx(wallet: Address, lamports: bigint) {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, TRANSFER, true);
  view.setBigUint64(4, lamports, true);
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: wallet, role: AccountRole.WRITABLE_SIGNER },
      { address: wallet, role: AccountRole.WRITABLE },
    ],
    data,
  };
}

export function solanaProofWallets(): ProofWallet[] {
  return solanaWallets().map((w) => ({ id: w.id, name: w.name, icon: w.icon }));
}

/** The unsigned self-send (wire bytes): one System transfer from the covered wallet to itself. Every way the
 *  proof is sent (extension, WalletConnect, Phantom/Solflare deeplink) signs these same bytes. */
export async function buildSolanaSelfSend(target: ProofTarget, net: ProofNet): Promise<Uint8Array> {
  const wallet = address(target.wallet);
  const rpc = createSolanaRpc(net.solana.rpc);
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const msg = pipe(
    createTransactionMessage({ version: "legacy" }),
    (m) => setTransactionMessageFeePayer(wallet, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstruction(selfTransferIx(wallet, baseUnits("solana", target.amount)), m),
  );
  return new Uint8Array(getTransactionEncoder().encode(compileTransaction(msg)));
}

/** A wallet's signed transaction, only if it signs exactly the self-send built here (review F5): a
 *  wallet that hands back anything else is refused before it is sent. */
export function sameSelfSend(unsigned: Uint8Array, signed: Uint8Array): Uint8Array {
  const a = getTransactionDecoder().decode(unsigned).messageBytes;
  const b = getTransactionDecoder().decode(signed).messageBytes;
  if (a.length !== b.length || a.some((x, i) => x !== b[i])) throw new Error("Unexpected payment.");
  return signed;
}

/** Sends the wallet-signed bytes; returns the signature (the transaction id). */
export async function submitSolanaSigned(signedBytes: Uint8Array, net: ProofNet): Promise<string> {
  const signed = getTransactionDecoder().decode(signedBytes) as Transaction;
  const sig = getSignatureFromTransaction(signed as Parameters<typeof getSignatureFromTransaction>[0]);
  const rpc = createSolanaRpc(net.solana.rpc);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  return sig;
}

/** False when the wallet signed with another key than the covered wallet's (Solflare signs with its active
 *  account, whatever account the page named: seen live 18 Dec). Null when this browser can't check
 *  Ed25519 (old WebCrypto): the network refuses a wrong signature anyway. */
export async function signedBy(signedBytes: Uint8Array, wallet: string): Promise<boolean | null> {
  const tx = getTransactionDecoder().decode(signedBytes);
  const sig = tx.signatures[address(wallet)];
  if (!sig) return false;
  try {
    return await verifySignature(await getPublicKeyFromAddress(address(wallet)), sig, tx.messageBytes);
  } catch {
    return null;
  }
}

function watchFor(opt: SolanaWalletOption, target: ProofTarget) {
  return "standard:events" in opt.wallet.features
    ? (fn: () => void) => onSolanaAccount(opt, target.wallet, fn) ?? (() => undefined)
    : undefined;
}

/** Opens the wallet, checks it is on the covered account, has it sign the self-send, sends it. */
export async function sendSolanaProof(walletId: string, target: ProofTarget, net: ProofNet): Promise<string> {
  const opt = solanaWallets().find((w) => w.id === walletId);
  if (!opt) throw new Error("That wallet isn't available in this browser any more.");
  const account = await connectSolanaWallet(opt);
  if (account.address !== target.wallet) throw new WrongAccount(target.wallet, account.address, watchFor(opt, target));
  const unsigned = await buildSolanaSelfSend(target, net);
  const signed = await signSolanaTransaction({ opt, account }, unsigned, net.solana.walletChain);
  if ((await signedBy(signed, target.wallet)) === false) throw new WrongAccount(target.wallet, undefined, watchFor(opt, target));
  return submitSolanaSigned(signed, net);
}
