// The new staking wallet as a normal ROOF wallet (B66): the same calls a connected wallet answers, signed by the key page
// (keys.ts), so the pools' stake, bridge and withdraw code runs unchanged. Reads and sends happen here; the key never does.
import { hexToBytes } from "viem";
import type { Hex } from "viem";
import type { LocalWallet } from "../../chains/shared/local-wallet";
import { evmClientFor } from "../../chains/shared/evm-cctp";
import type { EvmNet } from "../../chains/shared/evm-cctp";
import * as keys from "./keys";
import type { Kept } from "./keys";
import { whileBehind } from "./retry";

const refuse = (what: string) => async (): Promise<never> => {
  throw new Error(`The staking wallet can't sign a ${what} request.`);
};

type EvmTx = { from: string; to: Hex; data?: Hex; value?: Hex };

/** Signs and sends one transaction with this wallet's key, on `net` only. */
async function evmSendSigned(k: Kept, net: EvmNet, tx: EvmTx): Promise<Hex> {
  const client = evmClientFor(net);
  const address = k.address as Hex;
  const call = { to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n };
  // Nothing is sent yet, so any failure may be asked again: the approval before this one may not be seen everywhere.
  const [nonce, fees, gas] = await whileBehind(() => Promise.all([
    client.getTransactionCount({ address, blockTag: "pending" }),
    client.estimateFeesPerGas(),
    client.estimateGas({ account: address, ...call }),
  ]), () => true);
  const signed = await keys.sign<Hex>(k.pool, k.address, { what: "evm", tx: {
    chainId: net.chainId, nonce, gas: (gas * 12n) / 10n, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas, ...call,
  } });
  return client.sendRawTransaction({ serializedTransaction: signed });
}

/** `k` as a wallet the pools can use. `evm`: the pool's own Ethereum network (A1: never picked here). */
export function walletOf(k: Kept, evm: EvmNet): LocalWallet {
  const signMessage = (bytes: Uint8Array) => keys.sign<string>(k.pool, k.address, { what: "message", bytes });
  const evmRequest = async (method: string, params: unknown[] = []) => {
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [k.address];
    if (method === "eth_chainId") return `0x${evm.chainId.toString(16)}`;
    if (method === "personal_sign") return `0x${await signMessage(hexToBytes(params[0] as Hex))}`;
    if (method === "eth_sendTransaction") return evmSendSigned(k, evm, params[0] as EvmTx);
    return refuse(method)();
  };
  return {
    kind: k.kind, address: k.address, signMessage,
    solanaSignTransaction: k.kind === "solana" ? (tx) => keys.sign<Uint8Array>(k.pool, k.address, { what: "solana", tx }) : refuse("Solana"),
    stellarSign: k.kind === "stellar" ? (xdr, passphrase) => keys.sign<string>(k.pool, k.address, { what: "stellar", xdr, passphrase }) : refuse("Stellar"),
    evmRequest: k.kind === "evm" ? evmRequest : refuse("Ethereum"),
  };
}
