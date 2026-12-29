// Quick stake's money steps (B66), without any screen. Each step first looks at the chain, then acts, then writes
// how far it got, so a closed tab, a refused approval or a slow network continues instead of paying twice.
import type { LocalKind, LocalWallet } from "../../chains/shared/local-wallet";
import { needAccount } from "../../chains/shared/evm-wallet";
import { sleep } from "../../chains/shared/poll";
import { units } from "./amounts";
import { Q } from "./hq";
import { ethereumBalances, ethereumFees, hasPending, sendEth, sendEthUsdc } from "./fund/ethereum";
import { buildSolanaFunding, solanaBalances, submitSolanaFunding } from "./fund/solana";
import { buildStellarFunding, needSignatureOf, stellarBalances, submitStellarFunding } from "./fund/stellar";
import type { FundNet, FundOrder, Purse } from "./fund/types";
import type { Payer, QuickPool } from "./pool";
import { whileBehind } from "./retry";
import { walletOf } from "./signer";
import * as keys from "./keys";
import type { Kept } from "./keys";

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

/** Has the new wallet made and kept in this browser, BEFORE any money may move. A browser that can't keep it stops
 *  here, with nothing sent. */
export const makeWallet = (pool: QuickPool, kind: LocalKind, covered: string, amount6: bigint): Promise<Kept> =>
  keys.make({ pool: pool.id, kind, covered, amount6: amount6.toString() });

/** The kept wallet, able to sign; null once its words were deleted. Refuses when they are another wallet's. */
export async function openKept(pool: QuickPool, k: Kept): Promise<LocalWallet | null> {
  return (await keys.holds(pool.id, k.address)) ? walletOf(k, pool.net.evm) : null;
}

/** The send goes out now: from here on this wallet can't be given up. Solana and Stellar: written after the approval,
 *  since a refused or failed one sent nothing and the user may still go back. */
async function goingOut(pool: QuickPool, k: Kept, sentAt?: number): Promise<void> {
  sameOrder(k, await keys.update(pool.id, k.address, { stage: "funding", sentAt }));
}

/** Sends a signed Solana funding. "Slow" is not "failed": the caller looks for the money before anything else. */
export async function sendSigned(pool: QuickPool, k: Kept, signed: Uint8Array): Promise<void> {
  await goingOut(pool, k, Date.now());
  await submitSolanaFunding(pool.net.solana, signed).catch((e: unknown) => {
    if (!(e instanceof Error && e.message.includes("FUNDING_SLOW"))) throw e;
  });
}

async function sendFunding(pool: QuickPool, payer: Payer, wallet: LocalWallet, k: Kept, o: FundOrder): Promise<void> {
  if (k.kind === "solana") {
    const signed = await payer.solanaSignTransaction(await buildSolanaFunding(pool.net.solana, o));
    await sendSigned(pool, k, signed);
  } else if (k.kind === "stellar") {
    const xdr = await buildStellarFunding(pool.net.stellar, o);
    const signed = await payer.stellarSign(xdr, o.from);
    needSignatureOf(pool.net.stellar, o.from, signed);
    await goingOut(pool, k);
    await submitStellarFunding(pool.net.stellar, xdr, signed, wallet);
  } else {
    const sender = { address: o.from, request: async (method: string, params?: unknown[]) => {
      // An Ethereum wallet sends by itself, and its answer can get lost: from the moment it's asked, money may be out.
      if (method === "eth_sendTransaction") {
        await needAccount((a) => payer.evmRequest(a.method, a.params), o.from);
        await goingOut(pool, k);
      }
      return payer.evmRequest(method, params);
    } };
    if (!k.feeTx) await keys.update(pool.id, k.address, { feeTx: await sendEth(pool.net.evm, sender, o) });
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
  return keys.update(pool.id, k.address, { stage: "funded" });
}

/** An earlier send may still land after the page gave up on it. Its money, or null once it can't any more. */
async function earlier(pool: QuickPool, k: Kept): Promise<Kept | null> {
  if (k.stage !== "funding") return null;
  const recent = !!k.sentAt && Date.now() - k.sentAt < Q.funding.resend_after_secs * 1000;
  const found = await landed(pool, k, recent ? Q.funding.tries : 1).catch(() => null);
  if (!found && k.kind === "evm" && (await hasPending(pool.net.evm, k.covered))) throw new Error("FUNDING_SLOW");
  return found;
}

/** The wallet is used again for a new amount or payer (vault.reuse): a tab still showing the old ones must not send. */
function sameOrder(seen: Kept, now: Kept): void {
  if (seen.amount6 !== now.amount6 || seen.covered !== now.covered) throw new Error("STAKING_WALLET_CHANGED");
}

/** Moves the stake and the fee money to the new wallet. The covered wallet must be the one that pays (B57). */
export async function fund(pool: QuickPool, payer: Payer, seen: Kept): Promise<Kept> {
  const k = await keys.current(pool.id, seen.address); // another tab may have sent it already
  if (k.stage !== "made" && k.stage !== "funding") return k;
  sameOrder(seen, k);
  if (k.stage === "made" && !k.imported) throw new Error("NOT_IMPORTED"); // the key page refuses it too
  if (payer.address !== k.covered) throw new Error("WRONG_PAYER");
  const wallet = await openKept(pool, k);
  if (!wallet) throw new Error("STAKING_WALLET_MISSING");
  const usdc6 = await pool.toSend({ kind: k.kind, address: k.covered }, BigInt(k.amount6));
  const found = await earlier(pool, k);
  if (found) return found;
  const has = await purse(pool.net, k.kind, k.covered);
  if (has.usdc6 < usdc6 || (!k.feeTx && has.coin < has.coinNeeded)) throw new Error("NOT_ENOUGH");
  await sendFunding(pool, payer, wallet, k, { from: k.covered, to: k.address, usdc6, fee: has.fee });
  return landed(pool, k);
}

/** The pool's own check before anything is signed: the money landed (`landed` saw it), so the answer was an old one. */
const notSeenYet = (e: unknown): boolean => e instanceof Error && e.message.startsWith("insufficient USDC in this wallet");

/** Stakes what arrived. A stake that is already there (a reload mid-way) counts as done. */
export async function stakeKept(pool: QuickPool, wallet: LocalWallet, seen: Kept, onStep: (m: string) => void): Promise<Kept> {
  const k = await keys.current(pool.id, seen.address); // with the burn another tab may have sent
  if (!(await pool.isStaked(k.kind, k.address))) {
    await whileBehind(() => pool.stake(wallet, {
      amount6: BigInt(k.amount6), burnTx: k.burnTx, onStep, onBurn: (burnTx) => keys.update(pool.id, k.address, { burnTx }),
    }), notSeenYet);
  }
  return keys.update(pool.id, k.address, { stage: "staked" });
}

/** Adds the paying wallet as covered wallet 1. The server needs a final block to see who paid, so ask again; false =
 *  not yet, and the normal "Prove it's yours" step takes over. */
export async function coverPayer(pool: QuickPool, wallet: LocalWallet, k: Kept, tries = Q.cover.tries): Promise<{ kept: Kept; covered: boolean }> {
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(Q.cover.poll_secs * 1000);
    if (await pool.addCovered(wallet, k.covered)) return { kept: await keys.update(pool.id, k.address, { stage: "added" }), covered: true };
  }
  return { kept: k, covered: false };
}
