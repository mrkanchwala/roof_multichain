// The new staking wallet as a normal ROOF wallet (B66): the same calls a connected wallet answers, signed here
// with the key from the 12 words, so the pools' stake, bridge and withdraw code runs unchanged.
import { createKeyPairSignerFromPrivateKeyBytes, getTransactionDecoder, getTransactionEncoder, partiallySignTransaction, signBytes } from "@solana/kit";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { hexToBytes } from "viem";
import type { Hex } from "viem";
import type { LocalKind, LocalWallet } from "../../chains/shared/local-wallet";
import { evmClientFor } from "../../chains/shared/evm-cctp";
import type { EvmNet } from "../../chains/shared/evm-cctp";
import { whileBehind } from "./retry";
import { ed25519Secret, evmAccount } from "./words";

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

const refuse = (what: string) => async (): Promise<never> => {
  throw new Error(`The staking wallet can't sign a ${what} request.`);
};

const NOTHING = {
  solanaSignTransaction: refuse("Solana"), evmRequest: refuse("Ethereum"), stellarSign: refuse("Stellar"),
};

async function solanaWallet(words: string): Promise<LocalWallet> {
  const signer = await createKeyPairSignerFromPrivateKeyBytes(ed25519Secret("solana", words));
  return {
    ...NOTHING, kind: "solana", address: signer.address,
    signMessage: async (m) => hex(await signBytes(signer.keyPair.privateKey, m)),
    solanaSignTransaction: async (tx) => {
      const signed = await partiallySignTransaction([signer.keyPair], getTransactionDecoder().decode(tx));
      return new Uint8Array(getTransactionEncoder().encode(signed));
    },
  };
}

function stellarWallet(words: string): LocalWallet {
  const pair = Keypair.fromRawEd25519Seed(Buffer.from(ed25519Secret("stellar", words)));
  return {
    ...NOTHING, kind: "stellar", address: pair.publicKey(),
    signMessage: async (m) => hex(pair.signMessage(Buffer.from(m))),
    stellarSign: async (xdr, passphrase) => {
      const tx = TransactionBuilder.fromXDR(xdr, passphrase);
      tx.sign(pair);
      return tx.toXDR();
    },
  };
}

type EvmTx = { from: string; to: Hex; data?: Hex; value?: Hex };

/** Signs and sends one transaction with this wallet's key, on `net` only. */
async function evmSendSigned(account: ReturnType<typeof evmAccount>, net: EvmNet, tx: EvmTx): Promise<Hex> {
  const client = evmClientFor(net);
  const call = { to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n };
  // Nothing is sent yet, so any failure may be asked again: the approval before this one may not be seen everywhere.
  const [nonce, fees, gas] = await whileBehind(() => Promise.all([
    client.getTransactionCount({ address: account.address, blockTag: "pending" }),
    client.estimateFeesPerGas(),
    client.estimateGas({ account: account.address, ...call }),
  ]), () => true);
  const signed = await account.signTransaction({
    type: "eip1559", chainId: net.chainId, nonce, gas: (gas * 12n) / 10n,
    maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas, ...call,
  });
  return client.sendRawTransaction({ serializedTransaction: signed });
}

function evmWallet(words: string, net: EvmNet): LocalWallet {
  const account = evmAccount(words);
  const sign = async (raw: Hex) => (await account.signMessage({ message: { raw } })).slice(2);
  return {
    ...NOTHING, kind: "evm", address: account.address,
    signMessage: (m) => sign(`0x${hex(m)}`),
    evmRequest: async (method, params = []) => {
      if (method === "eth_accounts" || method === "eth_requestAccounts") return [account.address];
      if (method === "eth_chainId") return `0x${net.chainId.toString(16)}`;
      if (method === "personal_sign") return `0x${await sign(`0x${hex(hexToBytes(params[0] as Hex))}`)}`;
      if (method === "eth_sendTransaction") return evmSendSigned(account, net, params[0] as EvmTx);
      return refuse(method)();
    },
  };
}

/** The wallet these 12 words open on `kind`. `evm`: the pool's own Ethereum network (A1: never picked here). */
export async function walletFromWords(kind: LocalKind, words: string, evm: EvmNet): Promise<LocalWallet> {
  if (kind === "solana") return solanaWallet(words);
  return kind === "stellar" ? stellarWallet(words) : evmWallet(words, evm);
}
