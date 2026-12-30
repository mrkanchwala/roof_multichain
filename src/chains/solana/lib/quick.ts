// The Solana USDC pool for quick stake (B66, shell/quickstake/pool.ts): the same calls its Stake tab makes.
import type { LocalKind, LocalWallet } from "../../shared/local-wallet";
import { burnForStake } from "../../shared/cctp-amount";
import { rememberCovered } from "../../../shell/cover/pendingStore";
import { askCanAdd, localClient } from "../../../shell/quickstake/localClient";
import type { QuickPool, StakeRun } from "../../../shell/quickstake/pool";
import { stake as stakeAct } from "./cctp/act";
import { EVM_NET, stellarBurnFor } from "./cctp/burn";
import { ownerFor } from "./cctp/owner";
import { addCoveredWallets, passFromStake } from "./claimApi";
import { useClient } from "./client";
import { toFriendlyError } from "./friendly-error";
import { num, POOL, WALLET_CHAIN } from "./pool";
import type { PoolRecord } from "./reads";
import { RPC_URL } from "./program";
import { forgetReads, readMyStake, readPool, stakeBounds, timeGateSecs } from "./reads";
import { newStakeSecret } from "./stakePass";

const DAY_SECS = 86_400;

async function livePool(): Promise<PoolRecord> {
  const pool = await readPool();
  if (!pool) throw new Error("The pool isn't available right now. Try again in a minute.");
  return pool;
}

async function toSend(from: { kind: LocalKind; address: string }, amount6: bigint): Promise<bigint> {
  if (from.kind === "solana") return amount6;
  if (from.kind === "stellar") return stellarBurnFor(amount6, from.address);
  const { min, max } = stakeBounds(await livePool());
  return burnForStake(amount6, min, max > amount6 ? max : amount6);
}

async function stake(w: LocalWallet, run: StakeRun): Promise<void> {
  const [pool, owner] = await Promise.all([livePool(), ownerFor(w.kind, w.address)]);
  const act = { client: localClient(w, POOL.stellar.passphrase), owner, pool, onStep: run.onStep, burn: { tx: run.burnTx, sent: run.onBurn } };
  if (w.kind !== "solana") {
    await stakeAct(act, run.amount6);
    forgetReads(); // "no stake yet" was read just before: the Stake tab must not show it again
    return;
  }
  // The stake's memo unlocks adding covered wallets, as on the Stake tab (B52).
  const { secret, memo } = await newStakeSecret();
  const tx = await stakeAct(act, run.amount6, memo);
  forgetReads();
  await passFromStake(owner.stakeKey, tx, secret);
}

async function addCovered(w: LocalWallet, wallet: string): Promise<boolean> {
  const owner = await ownerFor(w.kind, w.address);
  const chain = w.kind === "evm" ? "sepolia" : w.kind;
  const [row] = await addCoveredWallets(localClient(w, POOL.stellar.passphrase), owner.stakeKey, [{ chain, wallet }]);
  if (row?.status !== "covered") return false;
  rememberCovered("solana", owner.stakeKey, row);
  return true;
}

export const quick: QuickPool = {
  id: "solana", apiBase: POOL.apiBase, chain: "Solana", native: "solana", max: Number(num("MAX_COVERED_WALLETS")),
  net: {
    evm: EVM_NET,
    solana: { rpc: RPC_URL, usdcMint: POOL.usdcMint, walletChain: WALLET_CHAIN },
    stellar: { horizon: POOL.stellar.horizon, passphrase: POOL.stellar.passphrase, usdcIssuer: POOL.stellar.usdc_issuer },
  },
  usePayer: () => {
    const c = useClient();
    return {
      kind: c.kind, address: c.address, name: c.walletName ?? "your wallet", evmRequest: c.evmRequest, signMessage: c.signMessage, adopt: c.adopt,
      solanaSignTransaction: c.solanaSignTransaction, stellarSign: c.stellarSign,
    };
  },
  bounds: async () => {
    const pool = await livePool();
    const { min, max } = stakeBounds(pool);
    return { min6: min, max6: max, gateDays: Math.round(timeGateSecs(pool, null) / DAY_SECS) };
  },
  toSend,
  isStaked: async (kind, address) => (await readMyStake(await livePool(), (await ownerFor(kind, address)).stakeKey)) !== null,
  canAdd: (wallet) => askCanAdd(POOL.apiBase, wallet),
  stake, addCovered,
  friendly: toFriendlyError,
};
