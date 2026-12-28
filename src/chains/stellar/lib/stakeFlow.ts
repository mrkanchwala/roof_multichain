// One stake into the Stellar pool from any wallet (moved out of StakePanel for B66, so the Stake tab and quick
// stake run the same steps): check, send, follow the bridge, and say where the money went.
import { stake } from "./actions";
import type { AppClient } from "./client";
import { burnForStake, evmBurnToAdapter, evmUsdcBalance, finishOnStellar, solanaBurnToAdapter, solanaUsdcBalance } from "./crosschain";
import { POOL } from "./pool";
import { fmtUsdc, readMyBacking, readMyStake, readStakeBounds, readStakeUsed } from "./reads";

const USDC6 = 1e6;
const to6 = (n: number) => BigInt(Math.round(n * USDC6));

export type StakeOptions = {
  onStep: (m: string) => void;
  signal?: AbortSignal;
  /** A burn that already went out: followed, never sent twice. */
  burnTx?: string;
  onBurn?: (tx: string) => Promise<unknown>;
};

/** What to burn so `usdc6` is staked after Circle's fee, on fresh limits: never on a cached or guessed number. */
export async function stakeBurn(usdc6: bigint): Promise<bigint> {
  const live = await readStakeBounds();
  return burnForStake(usdc6, to6(live.min), to6(live.max));
}

async function burn(client: AppClient, amount: string, onStep: (m: string) => void): Promise<string> {
  const kind = client.kind as "evm" | "solana";
  const address = client.address as string;
  const burn6 = await stakeBurn(to6(Number(amount)));
  const sending = String(Number(burn6) / USDC6);
  const have = await (kind === "evm" ? evmUsdcBalance(address) : solanaUsdcBalance(address)).catch(() => null);
  if (have !== null && burn6 > have) {
    throw new Error(`You don't have enough USDC in this wallet. Staking ${amount} USDC sends ${sending}, including Circle's fee.`);
  }
  onStep(`Sending ${sending} USDC on ${kind === "evm" ? POOL.evm.label : POOL.solana.label} (${amount} to stake + Circle's fee)...`);
  return kind === "evm" ? evmBurnToAdapter(client, burn6, "stake", onStep) : solanaBurnToAdapter(client, burn6, "stake");
}

export async function stakeFrom(client: AppClient, staker: string, amount: string, o: StakeOptions): Promise<string> {
  // Read the stake fresh before sending anything (2026-10-31: a Solana user staked 3 times; the
  // pool took one, the other two waited in the safu-account). A failed read stops here too:
  // never send money on a guess.
  const before = await depositSnapshot(client, staker).catch(() => null);
  if (!before) throw new Error("Couldn't check your stake right now. Try again in a moment.");
  if (await readStakeUsed(staker)) throw new Error("This wallet had a claim approved, so it can't stake again. Use a new wallet.");
  if (before.stake > 0n) {
    throw new Error("You already have a stake. A wallet holds one stake: withdraw it first to stake a new amount.");
  }
  // Beneficiary == staker (stake.rs, 2026-09-19): payouts land back on the wallet that staked.
  if (client.kind === "stellar") return stake(client, null, amount, client.address as string);
  const sent = o.burnTx ?? (await burn(client, amount, o.onStep));
  if (!o.burnTx) await o.onBurn?.(sent);
  const account = await finishOnStellar("stake", client.kind as "evm" | "solana", sent, o.onStep, o.signal);
  return outcomeText(client, account, before);
}

/** A deposit the pool refuses (already staked, full, paused) waits in the safu-account (cctp-adapter). Say where
 *  THIS deposit went by comparing before and after, never by "a stake exists". New pool: above the max stake, the
 *  rest becomes backing (stake.rs A7). */
async function outcomeText(client: AppClient, account: string, before: DepositSnapshot): Promise<string> {
  const out = await depositOutcome(client, account, before);
  if (out.staked <= 0n && out.backed <= 0n) {
    throw new Error("Your USDC reached your ROOF account but wasn't staked. It's safe there. Message the ROOF team and we'll help you finish it.");
  }
  const parts = [
    out.staked > 0n ? `Staked ${fmtUsdc(out.staked)} USDC` : null,
    out.backed > 0n ? `${fmtUsdc(out.backed)} USDC went to backing` : null,
  ].filter(Boolean);
  return `${parts.join(", ")} from your ROOF account ${account.slice(0, 6)}...`;
}

type DepositSnapshot = { stake: bigint; backing: bigint | null };

/** Stake and backing for this account. The stake read must succeed (it throws otherwise); a failed
 *  backing read is null, so it never blocks a stake or fakes a backing result. */
async function depositSnapshot(client: AppClient, account: string): Promise<DepositSnapshot> {
  const [s, b] = await Promise.all([
    readMyStake(client, account),
    readMyBacking(account).catch(() => undefined),
  ]);
  return {
    stake: s?.amount ?? 0n,
    backing: b === undefined ? null : b ? b.amount + b.pendingAmount : 0n,
  };
}

/** How much of THIS deposit the pool took as stake and as backing. Re-read a few times: the RPC
 *  can lag the relay's tx. */
async function depositOutcome(
  client: AppClient, account: string, before: DepositSnapshot,
): Promise<{ staked: bigint; backed: bigint }> {
  let out = { staked: 0n, backed: 0n };
  for (let i = 0; i < 3; i++) {
    const now = await depositSnapshot(client, account).catch(() => null);
    if (now) {
      out = {
        staked: now.stake - before.stake,
        backed: now.backing !== null && before.backing !== null ? now.backing - before.backing : 0n,
      };
      if (out.staked > 0n || out.backed > 0n) return out;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return out;
}
