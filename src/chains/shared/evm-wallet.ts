// Ethereum browser wallets, ONE copy for every pool (B52 step 3, A2). Moved from the Stellar page's
// client.tsx unchanged: EIP-6963 extension discovery + legacy window.ethereum, the same connection model
// as safustaking.com (website/js/connector-evm.js). Which network to connect on is the CALLER's: each
// pool passes its own (the Stellar pool follows its pool file; the Solana devnet pool passes Sepolia),
// so no pool can ever pick up another pool's network (A1).

import { sameWallet } from "../../shell/quickstake/same";
import { otherAccount } from "./other-account";

export type Eip1193 = { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> };
export type EvmWalletOption = { id: string; name: string; icon?: string; provider: Eip1193 };

/** The Ethereum network a pool connects on: chain id plus the label shown in a wrong-network message. */
export type EvmChoice = { chainId: number; label: string };

const evmFound = new Map<string, EvmWalletOption>();
const evmHeard = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", ((e: CustomEvent) => {
    const { info, provider } = e.detail as { info: { uuid: string; name: string; icon?: string }; provider: Eip1193 };
    evmFound.set(info.uuid, { id: info.uuid, name: info.name, icon: info.icon, provider });
    evmHeard.forEach((fn) => fn());
  }) as EventListener);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

export function evmWallets(): EvmWalletOption[] {
  const list = [...evmFound.values()];
  const legacy = (window as unknown as { ethereum?: Eip1193 }).ethereum;
  if (list.length === 0 && legacy) list.push({ id: "injected", name: "Browser wallet", provider: legacy });
  return list;
}

/** Calls `fn` whenever a wallet announces itself (a silent reconnect waits for it). Returns the unsubscribe. */
export function onEvmWallet(fn: () => void): () => void {
  evmHeard.add(fn);
  return () => evmHeard.delete(fn);
}

/** True when the wallet still shares `address` with this site and is on `net`. Asks nothing of the user. */
export async function evmStillConnected(opt: EvmWalletOption, net: EvmChoice, address: string): Promise<boolean> {
  const accounts = (await opt.provider.request({ method: "eth_accounts" })) as string[];
  if (!accounts?.some((a) => a.toLowerCase() === address.toLowerCase())) return false;
  return parseInt((await opt.provider.request({ method: "eth_chainId" })) as string, 16) === net.chainId;
}

/** EIP-1193 "user rejected": the user said no in the wallet, so stop (never fall back to another prompt). */
const USER_REJECTED = 4001;

/** Asks the wallet to show its account picker (EIP-2255 `wallet_requestPermissions`), so the user picks the
 *  account instead of getting the one the wallet last remembered for this site (B52 step 4, 18 Dec). Wallets
 *  without it fall back to `eth_requestAccounts` (their own connect prompt). */
export async function pickAccounts(p: Eip1193): Promise<string[]> {
  try {
    await p.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
  } catch (e) {
    if ((e as { code?: number } | null)?.code === USER_REJECTED) throw e;
  }
  return (await p.request({ method: "eth_requestAccounts" })) as string[];
}

/** Disconnect also tells the wallet to forget this site (`wallet_revokePermissions`), so the next Connect
 *  asks again. Best effort: a wallet without it keeps its memory, and the account picker above still asks. */
export function forgetEvmSite(p: Eip1193): void {
  void p.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => undefined);
}

/** Connects and moves the wallet to `net` (asks the wallet to switch when it is elsewhere). `only`: the address the
 *  page waits for; picked out of the accounts the wallet gave, and a wallet without it is not asked to switch. */
export async function connectEvm(opt: EvmWalletOption, net: EvmChoice, only?: string): Promise<string> {
  const accounts = await pickAccounts(opt.provider);
  if (!accounts?.length) throw new Error("The wallet returned no account.");
  const account = accounts.find((a) => sameWallet(a, only)) ?? accounts[0];
  if (only && !sameWallet(account, only)) return account;
  const chain = (await opt.provider.request({ method: "eth_chainId" })) as string;
  if (parseInt(chain, 16) !== net.chainId) {
    try {
      await opt.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x" + net.chainId.toString(16) }] });
    } catch {
      throw new Error(`Wrong network. Switch your wallet to ${net.label}, then connect again.`);
    }
  }
  return account;
}

/** Stops when the wallet no longer shares `from` with this page: some wallets share just the open account, and refuse
 *  the rest with a bare code. */
export async function needAccount(request: Eip1193["request"], from: string): Promise<void> {
  const accounts = (await request({ method: "eth_accounts" }).catch(() => null)) as string[] | null;
  if (accounts && !accounts.some((a) => sameWallet(a, from))) throw otherAccount(from);
}

/** Any request to an extension; one that an account must sign goes out only while the wallet shares that account. */
export async function askEvm(provider: Eip1193, method: string, params?: unknown[]): Promise<unknown> {
  const from = method === "eth_sendTransaction" ? (params?.[0] as { from?: string } | undefined)?.from
    : method === "personal_sign" ? (params?.[1] as string | undefined) : undefined;
  if (from) await needAccount((a) => provider.request(a), from);
  return provider.request({ method, params });
}

/** EIP-191 personal_sign through an extension; returns the signature as hex, no 0x. */
export async function evmPersonalSign(provider: Eip1193, address: string, bytes: Uint8Array): Promise<string> {
  const hex = Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
  const sig = (await askEvm(provider, "personal_sign", ["0x" + hex, address])) as string;
  return sig.replace(/^0x/, "");
}
