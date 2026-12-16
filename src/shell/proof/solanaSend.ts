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
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import type { Address, Transaction } from "@solana/kit";

import { SYSTEM_PROGRAM_ID } from "../../chains/shared/solana-ids";
import { connectSolanaWallet, signSolanaTransaction, solanaWallets } from "../../chains/shared/solana-wallet";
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

/** Opens the wallet, checks it is on the covered account, has it sign the self-send, sends it. */
export async function sendSolanaProof(walletId: string, target: ProofTarget, net: ProofNet): Promise<string> {
  const opt = solanaWallets().find((w) => w.id === walletId);
  if (!opt) throw new Error("That wallet isn't available in this browser any more.");
  const account = await connectSolanaWallet(opt);
  if (account.address !== target.wallet) throw new WrongAccount(target.wallet);
  const wallet = address(target.wallet);
  const rpc = createSolanaRpc(net.solana.rpc);
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const msg = pipe(
    createTransactionMessage({ version: "legacy" }),
    (m) => setTransactionMessageFeePayer(wallet, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstruction(selfTransferIx(wallet, baseUnits("solana", target.amount)), m),
  );
  const unsigned = new Uint8Array(getTransactionEncoder().encode(compileTransaction(msg)));
  const signedBytes = await signSolanaTransaction({ opt, account }, unsigned, net.solana.walletChain);
  const signed = getTransactionDecoder().decode(signedBytes) as Transaction;
  const sig = getSignatureFromTransaction(signed as Parameters<typeof getSignatureFromTransaction>[0]);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  return sig;
}
