// Stellar: create the account, open its USDC trustline and send the USDC in ONE transaction. The covered wallet
// pays and approves; the new wallet co-signs its own trustline here, after the covered wallet has signed.
import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { LocalWallet } from "../../../chains/shared/local-wallet";
import { otherAccount } from "../../../chains/shared/other-account";
import { toHexString } from "../../../chains/shared/poll";
import { stellarFee } from "../../../chains/shared/stellar-fee";
import { fromUnits, units } from "../amounts";
import type { FundNet, FundOrder } from "./types";

type Net = FundNet["stellar"];
/** XLM and classic USDC both have 7 decimals; the flow counts USDC in 6. */
const DECIMALS = 7;
const PER_USDC6 = 10n;
const TIMEOUT_SECS = 300;
/** Protocol reserve: 0.5 XLM per entry, two entries for the account itself. */
const RESERVE = 5_000_000n;
const ACCOUNT_ENTRIES = 2n;
/** Open the account, its USDC line, and the payment. */
const FUNDING_OPERATIONS = 3;

type Balance = { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string; selling_liabilities?: string };
type HorizonAccount = { sequence: string; subentry_count: number; num_sponsoring?: number; num_sponsored?: number; balances: Balance[] };

const url = (net: Net, path: string) => `${net.horizon.replace(/\/$/, "")}/${path}`;

async function readAccount(net: Net, wallet: string): Promise<HorizonAccount | null> {
  const r = await fetch(url(net, `accounts/${wallet}`));
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("NETWORK_BUSY");
  return (await r.json()) as HorizonAccount;
}

/** Spendable XLM (reserve and open offers taken off) and USDC. */
export async function stellarBalances(net: Net, wallet: string): Promise<{ coin: bigint; usdc6: bigint }> {
  const a = await readAccount(net, wallet);
  if (!a) return { coin: 0n, usdc6: 0n };
  const free = (b?: Balance) => (b ? units(b.balance, DECIMALS) - units(b.selling_liabilities ?? "0", DECIMALS) : 0n);
  const entries = ACCOUNT_ENTRIES + BigInt(a.subentry_count + (a.num_sponsoring ?? 0) - (a.num_sponsored ?? 0));
  const coin = free(a.balances.find((b) => b.asset_type === "native")) - entries * RESERVE;
  const usdc = free(a.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer));
  return { coin: coin > 0n ? coin : 0n, usdc6: usdc / PER_USDC6 };
}

/** The unsigned funding transaction (XDR). */
export async function buildStellarFunding(net: Net, o: FundOrder): Promise<string> {
  const payer = await readAccount(net, o.from);
  if (!payer) throw new Error("NOT_ENOUGH");
  const usdc = new Asset("USDC", net.usdcIssuer);
  return new TransactionBuilder(new Account(o.from, payer.sequence), { fee: stellarFee(FUNDING_OPERATIONS), networkPassphrase: net.passphrase })
    .addOperation(Operation.createAccount({ destination: o.to, startingBalance: fromUnits(o.fee, DECIMALS) }))
    .addOperation(Operation.changeTrust({ asset: usdc, source: o.to }))
    .addOperation(Operation.payment({ destination: o.to, asset: usdc, amount: fromUnits(o.usdc6 * PER_USDC6, DECIMALS) }))
    .setTimeout(TIMEOUT_SECS)
    .build()
    .toXDR();
}

/** Stops a transaction that `from` didn't sign. A wallet switched to another account signs with that one and says
 *  nothing; the network would refuse it without saying why. */
export function needSignatureOf(net: Net, from: string, signed: string): void {
  const tx = TransactionBuilder.fromXDR(signed, net.passphrase);
  const key = Keypair.fromPublicKey(from);
  if (!tx.signatures.some((s) => key.verify(tx.hash(), s.signature))) throw otherAccount(from);
}

/** Adds the new wallet's signature, only to exactly the transaction built here, then sends it. */
export async function submitStellarFunding(net: Net, built: string, signed: string, wallet: LocalWallet): Promise<string> {
  const hash = (xdr: string) => toHexString(TransactionBuilder.fromXDR(xdr, net.passphrase).hash());
  if (hash(built) !== hash(signed)) throw new Error("FUNDING_CHANGED");
  const body = new URLSearchParams({ tx: await wallet.stellarSign(signed, net.passphrase) });
  const r = await fetch(url(net, "transactions"), { method: "POST", body });
  const out = (await r.json()) as { hash?: string };
  if (!r.ok || !out.hash) throw new Error("FUNDING_FAILED");
  return out.hash;
}
