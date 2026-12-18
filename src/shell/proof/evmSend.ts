import { evmWallets, pickAccounts } from "../../chains/shared/evm-wallet";
import type { ProofNet, ProofTarget, ProofWallet } from "./types";
import { WrongAccount, isEvm } from "./types";
import { baseUnits } from "./units";

export function evmProofWallets(): ProofWallet[] {
  return evmWallets().map((w) => ({ id: w.id, name: w.name, icon: w.icon }));
}

const hex = (n: number | bigint) => "0x" + n.toString(16);

/** Opens the extension, checks the covered account is the one it offers, sends the self-send. */
export async function sendEvmProof(walletId: string, target: ProofTarget, net: ProofNet): Promise<string> {
  if (!isEvm(target.chain)) throw new Error("Not an Ethereum wallet.");
  const opt = evmWallets().find((w) => w.id === walletId);
  if (!opt) throw new Error("That wallet isn't available in this browser any more.");
  const p = opt.provider;
  // The wallet's account picker: the user picks the covered account here (B52 step 4, 18 Dec).
  const accounts = (await pickAccounts(p)).map((a) => a.toLowerCase());
  if (accounts[0] !== target.wallet.toLowerCase()) throw new WrongAccount(target.wallet, accounts[0]);
  const chainId = net.evmChainId[target.chain];
  if (parseInt((await p.request({ method: "eth_chainId" })) as string, 16) !== chainId) {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex(chainId) }] });
  }
  const value = hex(baseUnits(target.chain, target.amount));
  const tx = { from: target.wallet, to: target.wallet, value };
  return (await p.request({ method: "eth_sendTransaction", params: [tx] })) as string;
}
