// The new staking wallet in the shape both pools' code expects from a connected wallet (B66).
import { LOCAL_NAME, openLocalWallet } from "../../chains/shared/local-wallet";
import type { LocalWallet } from "../../chains/shared/local-wallet";
import { postJson } from "../lib/http";

const asBytes = (m: string | Uint8Array) => (typeof m === "string" ? new TextEncoder().encode(m) : m);
const never = async (): Promise<never> => {
  throw new Error("The staking wallet is already open.");
};

/** Opens `w` for signing and wraps it. `passphrase`: the pool's own Stellar network. */
export function localClient(w: LocalWallet, passphrase: string) {
  openLocalWallet(w);
  return {
    kind: w.kind, address: w.address, walletName: LOCAL_NAME, connecting: false,
    connect: never, disconnect: () => openLocalWallet(null), adopt: () => undefined,
    signMessage: (m: string | Uint8Array) => w.signMessage(asBytes(m)),
    solanaSignTransaction: w.solanaSignTransaction, evmRequest: w.evmRequest,
    stellarSign: (xdr: string) => w.stellarSign(xdr, passphrase),
  };
}

/** Asked before any money moves: a wallet someone already covers can never be added again (I4). */
export const askCanAdd = async (apiBase: string, wallet: string): Promise<boolean> =>
  (await postJson<{ can_add: boolean }>(`${apiBase}/covered-wallets/can-add`, { wallet })).can_add;
