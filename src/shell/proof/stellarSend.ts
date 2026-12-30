import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";
import { Account, Asset, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

// The kit is set up (StellarWalletsKit.init) when the Stellar pool's client module loads.
import "../../chains/stellar/lib/client";
import { stellarFee } from "../../chains/shared/stellar-fee";
import { kitNetwork, stellarExtensionModules } from "../../chains/shared/stellar-wallet";
import type { ProofNet, ProofTarget, ProofWallet } from "./types";
import { WrongAccount } from "./types";

/** Seconds the signed payment stays valid. */
const TX_TIMEOUT_SECS = 300;

/** One button: the kit's own list (Freighter, xBull, Albedo, ...) picks the wallet. */
export const STELLAR_KIT_WALLET: ProofWallet = { id: "stellar-kit", name: "Stellar wallet" };

async function sequence(horizon: string, wallet: string): Promise<string> {
  const r = await fetch(`${horizon.replace(/\/$/, "")}/accounts/${wallet}`);
  if (!r.ok) throw new Error("This Stellar wallet isn't funded yet, so it can't send.");
  return ((await r.json()) as { sequence: string }).sequence;
}

export async function submitStellar(horizon: string, signedXdr: string): Promise<string> {
  const body = new URLSearchParams({ tx: signedXdr });
  const r = await fetch(`${horizon.replace(/\/$/, "")}/transactions`, { method: "POST", body });
  const out = (await r.json()) as { hash?: string };
  if (!r.ok || !out.hash) throw new Error("Stellar didn't accept the payment. Check the wallet has XLM for the fee.");
  return out.hash;
}

/** The unsigned payment of the amount from the covered wallet to itself (XDR), for any way of signing it. */
export async function buildStellarSelfSend(target: ProofTarget, net: ProofNet): Promise<string> {
  const stellar = stellarNet(net);
  const account = new Account(target.wallet, await sequence(stellar.horizon, target.wallet));
  return new TransactionBuilder(account, { fee: stellarFee(), networkPassphrase: stellar.passphrase })
    .addOperation(Operation.payment({ destination: target.wallet, asset: Asset.native(), amount: target.amount }))
    .setTimeout(TX_TIMEOUT_SECS)
    .build()
    .toXDR();
}

export function stellarNet(net: ProofNet): NonNullable<ProofNet["stellar"]> {
  if (!net.stellar) throw new Error("This pool doesn't cover Stellar wallets.");
  return net.stellar;
}

/** The kit's own limit for "is this wallet here?". */
const ANSWER_MS = 1000;

/** The Stellar extensions this browser has (Varial, xBull, ...), one button each. They answer only when
 *  asked (no page global), so this is async. */
export async function stellarProofWallets(net: ProofNet): Promise<ProofWallet[]> {
  const mods = stellarExtensionModules(kitNetwork(stellarNet(net).passphrase));
  // A missing MetaMask answers only after 2 s; the others must not wait for it.
  const late = new Promise<boolean>((ok) => setTimeout(() => ok(false), ANSWER_MS));
  const there = await Promise.all(mods.map((m) => Promise.race([m.isAvailable().catch(() => false), late])));
  return mods.filter((_, i) => there[i]).map((m) => ({ id: m.productId, name: m.productName, icon: m.productIcon }));
}

/** `walletId` names an extension: it opens straight away, must be on the covered account, signs a payment to
 *  itself; we submit. The kit's own window (STELLAR_KIT_WALLET) is the fallback when none was found. */
export async function sendStellarProof(walletId: string, target: ProofTarget, net: ProofNet): Promise<string> {
  const stellar = stellarNet(net);
  const ext = stellarExtensionModules(kitNetwork(stellar.passphrase)).find((m) => m.productId === walletId);
  if (!ext) {
    const { address } = await StellarWalletsKit.authModal();
    if (address !== target.wallet) throw new WrongAccount(target.wallet, address);
    const { signedTxXdr } = await StellarWalletsKit.signTransaction(await buildStellarSelfSend(target, net), {
      networkPassphrase: stellar.passphrase,
      address: target.wallet,
    });
    return submitStellar(stellar.horizon, signedTxXdr);
  }
  const { address } = await ext.getAddress({});
  if (address !== target.wallet) throw new WrongAccount(target.wallet, address);
  const { signedTxXdr } = await ext.signTransaction(await buildStellarSelfSend(target, net), {
    networkPassphrase: stellar.passphrase,
    address: target.wallet,
  });
  return submitStellar(stellar.horizon, signedTxXdr);
}
