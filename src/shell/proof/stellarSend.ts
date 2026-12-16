import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";
import { Account, Asset, BASE_FEE, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

// The kit is set up (StellarWalletsKit.init) when the Stellar pool's client module loads.
import "../../chains/stellar/lib/client";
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

async function submit(horizon: string, signedXdr: string): Promise<string> {
  const body = new URLSearchParams({ tx: signedXdr });
  const r = await fetch(`${horizon.replace(/\/$/, "")}/transactions`, { method: "POST", body });
  const out = (await r.json()) as { hash?: string };
  if (!r.ok || !out.hash) throw new Error("Stellar didn't accept the payment. Check the wallet has XLM for the fee.");
  return out.hash;
}

/** The kit opens the wallet; it must be on the covered account; it signs a payment to itself; we submit. */
export async function sendStellarProof(target: ProofTarget, net: ProofNet): Promise<string> {
  const stellar = net.stellar;
  if (!stellar) throw new Error("This pool doesn't cover Stellar wallets.");
  const { address } = await StellarWalletsKit.authModal();
  if (address !== target.wallet) throw new WrongAccount(target.wallet);
  const account = new Account(target.wallet, await sequence(stellar.horizon, target.wallet));
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: stellar.passphrase })
    .addOperation(Operation.payment({ destination: target.wallet, asset: Asset.native(), amount: target.amount }))
    .setTimeout(TX_TIMEOUT_SECS)
    .build();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXDR(), {
    networkPassphrase: stellar.passphrase,
    address: target.wallet,
  });
  return submit(stellar.horizon, signedTxXdr);
}
