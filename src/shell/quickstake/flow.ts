// Quick stake's money steps (B66), without any screen. Each step first looks at the chain, then acts, then writes
// how far it got, so a closed tab, a refused approval or a slow network continues instead of paying twice.
import type { LocalKind, LocalWallet } from "../../chains/shared/local-wallet";
import { sleep } from "../../chains/shared/poll";
import { units } from "./amounts";
import { Q } from "./hq";
import { ethereumBalances, ethereumFees, hasPending, sendEth, sendEthUsdc } from "./fund/ethereum";
import { buildSolanaFunding, solanaBalances, submitSolanaFunding } from "./fund/solana";
import { buildStellarFunding, stellarBalances, submitStellarFunding } from "./fund/stellar";
import type { FundNet, FundOrder, Purse } from "./fund/types";
import type { Payer, QuickPool } from "./pool";
import { walletFromWords } from "./signer";
import * as vault from "./vault";
import type { Kept } from "./vault";
import { newWords } from "./words";

const COIN_DECIMALS = { solana: 9, stellar: 7 } as const;

/** The fee money sent along, and what the paying wallet must keep for its own fee. */
export async function fees(net: FundNet, kind: LocalKind): Promise<{ fee: bigint; keep: bigint }> {
  if (kind === "evm") return ethereumFees(net.evm);
  const [fee, keep] = kind === "solana" ? [Q.fees.solana_sol, Q.fees.keep_solana_sol] : [Q.fees.stellar_xlm, Q.fees.keep_stellar_xlm];
  return { fee: units(fee, COIN_DECIMALS[kind]), keep: units(keep, COIN_DECIMALS[kind]) };
}

export function balances(net: FundNet, kind: LocalKind, address: string): Promise<{ coin: bigint; usdc6: bigint }> {
  if (kind === "evm") return ethereumBalances(net.evm, address);
  return kind === "solana" ? solanaBalances(net.solana, address) : stellarBalances(net.stellar, address);
}

export async function purse(net: FundNet, kind: LocalKind, address: string): Promise<Purse> {
  const [has, f] = await Promise.all([balances(net, kind, address), fees(net, kind)]);
  return { ...has, fee: f.fee, coinNeeded: f.fee + f.keep };
}

/** Makes the new wallet and keeps it in this browser, BEFORE any money may move. Reads the copy back: a browser
 *  that can't keep it (blocked storage) stops here, with nothing sent. */
export async function makeWallet(pool: QuickPool, kind: LocalKind, covered: string, amount6: bigint): Promise<Kept> {
  const words = newWords();
  const wallet = await walletFromWords(kind, words, pool.net.evm);
  const kept = await vault.keep({ pool: pool.id, kind, address: wallet.address, covered, amount6: amount6.toString() }, words);
  if ((await vault.readWords(pool.id)) !== words) throw new Error("STORAGE_BLOCKED");
  return kept;
}

/** The kept wallet, able to sign; null once its words were deleted. */
export async function openKept(pool: QuickPool, k: Kept): Promise<LocalWallet | null> {
  const words = await vault.readWords(pool.id);
  return words ? walletFromWords(k.kind, words, pool.net.evm) : null;
}

/** Sends a signed Solana funding. "Slow" is not "failed": the caller looks for the money before anything else. */
export async function sendSigned(pool: QuickPool, signed: Uint8Array): Promise<void> {
  await vault.update(pool.id, { stage: "funding", sentAt: Date.now() });
  await submitSolanaFunding(pool.net.solana, signed).catch((e: unknown) => {
    if (!(e instanceof Error && e.message.includes("FUNDING_SLOW"))) throw e;
  });
}

async function sendFunding(pool: QuickPool, payer: Payer, wallet: LocalWallet, k: Kept, o: FundOrder): Promise<void> {
  if (k.kind === "solana") {
    const signed = await payer.solanaSignTransaction(await buildSolanaFunding(pool.net.solana, o));
    await sendSigned(pool, signed);
  } else if (k.kind === "stellar") {
    const xdr = await buildStellarFunding(pool.net.stellar, o);
    await submitStellarFunding(pool.net.stellar, xdr, await payer.stellarSign(xdr, o.from), wallet);
  } else {
    const sender = { address: o.from, request: payer.evmRequest };
    if (!k.feeTx) await vault.update(pool.id, { feeTx: await sendEth(pool.net.evm, sender, o) });
    await sendEthUsdc(pool.net.evm, sender, o);
  }
}

async function arrived(pool: QuickPool, k: Kept, usdc6: bigint, tries: number): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(Q.funding.poll_secs * 1000);
    const has = await balances(pool.net, k.kind, k.address).catch(() => null);
    if (has && has.usdc6 >= usdc6) return true;
  }
  return false;
}

/** Waits until the money is there. */
export async function landed(pool: QuickPool, k: Kept, tries = Q.funding.tries): Promise<Kept> {
  const usdc6 = await pool.toSend({ kind: k.kind, address: k.covered }, BigInt(k.amount6));
  if (!(await arrived(pool, k, usdc6, tries))) throw new Error("FUNDING_SLOW");
  return vault.update(pool.id, { stage: "funded" });
}

/** An earlier send may still land after the page gave up on it. Its money, or null once it can't any more. */
async function earlier(pool: QuickPool, k: Kept): Promise<Kept | null> {
  if (k.stage !== "funding") return null;
  const recent = !!k.sentAt && Date.now() - k.sentAt < Q.funding.resend_after_secs * 1000;
  const found = await landed(pool, k, recent ? Q.funding.tries : 1).catch(() => null);
  if (!found && k.kind === "evm" && (await hasPending(pool.net.evm, k.covered))) throw new Error("FUNDING_SLOW");
  return found;
}

/** Moves the stake and the fee money to the new wallet. The covered wallet must be the one that pays (B57). */
export async function fund(pool: QuickPool, payer: Payer, k: Kept): Promise<Kept> {
  if (payer.address !== k.covered) throw new Error("WRONG_PAYER");
  const wallet = await openKept(pool, k);
  if (!wallet) throw new Error("STAKING_WALLET_MISSING");
  const usdc6 = await pool.toSend({ kind: k.kind, address: k.covered }, BigInt(k.amount6));
  const found = await earlier(pool, k);
  if (found) return found;
  const has = await purse(pool.net, k.kind, k.covered);
  if (has.usdc6 < usdc6 || (!k.feeTx && has.coin < has.coinNeeded)) throw new Error("NOT_ENOUGH");
  const now = await vault.update(pool.id, { stage: "funding" });
  await sendFunding(pool, payer, wallet, now, { from: k.covered, to: k.address, usdc6, fee: has.fee });
  return landed(pool, k);
}

/** Stakes what arrived. A stake that is already there (a reload mid-way) counts as done. */
export async function stakeKept(pool: QuickPool, wallet: LocalWallet, k: Kept, onStep: (m: string) => void): Promise<Kept> {
  if (!(await pool.isStaked(k.kind, k.address))) {
    await pool.stake(wallet, {
      amount6: BigInt(k.amount6), burnTx: k.burnTx, onStep, onBurn: (burnTx) => vault.update(pool.id, { burnTx }),
    });
  }
  return vault.update(pool.id, { stage: "staked" });
}

/** Adds the paying wallet as covered wallet 1. The server needs a final block to see who paid, so ask again; false =
 *  not yet, and the normal "Prove it's yours" step takes over. */
export async function coverPayer(pool: QuickPool, wallet: LocalWallet, k: Kept): Promise<{ kept: Kept; covered: boolean }> {
  for (let i = 0; i < Q.cover.tries; i++) {
    if (i) await sleep(Q.cover.poll_secs * 1000);
    if (await pool.addCovered(wallet, k.covered)) return { kept: await vault.update(pool.id, { stage: "added" }), covered: true };
  }
  return { kept: k, covered: false };
}
