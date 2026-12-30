// The Stellar pool for quick stake (B66, shell/quickstake/pool.ts): the same calls its Stake tab makes.
import type { LocalKind, LocalWallet } from "../../shared/local-wallet";
import { signStellar } from "../../shared/stellar-sign";
import { SITE } from "../../../shell/lib/site";
import { rememberCovered } from "../../../shell/cover/pendingStore";
import { PROOF_API_BASE } from "./proofNet";
import { askCanAdd, localClient } from "../../../shell/quickstake/localClient";
import { fromUnits, units, USDC_DECIMALS } from "../../../shell/quickstake/amounts";
import type { QuickPool, StakeRun } from "../../../shell/quickstake/pool";
import { addCoveredWallets } from "./claimApi";
import { useClient } from "./client";
import type { AppClient } from "./client";
import { EVM_NET, roofAccountFor } from "./crosschain";
import { toFriendlyError } from "./friendly-error";
import { HORIZON_URL, NETWORK_PASSPHRASE, SOLANA_RPC_URL, TIME_GATE_DAYS } from "./network";
import { POOL } from "./pool";
import { readMyStake, readStakeBounds } from "./reads";
import { stakeBurn, stakeFrom } from "./stakeFlow";

const stakerOf = (kind: LocalKind, address: string): Promise<string> =>
  kind === "stellar" ? Promise.resolve(address) : roofAccountFor(kind, address, "stake");

const to6 = (n: number) => units(String(n), USDC_DECIMALS);

async function stake(w: LocalWallet, run: StakeRun): Promise<void> {
  const client: AppClient = localClient(w, NETWORK_PASSPHRASE);
  await stakeFrom(client, await stakerOf(w.kind, w.address), fromUnits(run.amount6, USDC_DECIMALS), run);
}

async function addCovered(w: LocalWallet, wallet: string): Promise<boolean> {
  const chain = w.kind === "evm" ? POOL.evm.chain_key : w.kind;
  const staker = await stakerOf(w.kind, w.address);
  const [row] = await addCoveredWallets(localClient(w, NETWORK_PASSPHRASE), staker, [{ chain, wallet }]);
  if (row?.status !== "covered") return false;
  rememberCovered("stellar", staker, row);
  return true;
}

export const quick: QuickPool = {
  id: "stellar", apiBase: PROOF_API_BASE, chain: "Stellar", native: "stellar", max: Number(SITE.integrate.max_covered),
  net: {
    evm: EVM_NET,
    solana: { rpc: SOLANA_RPC_URL, usdcMint: POOL.solana.usdc_mint, walletChain: POOL.solana.wallet_chain },
    stellar: { horizon: HORIZON_URL, passphrase: NETWORK_PASSPHRASE, usdcIssuer: POOL.stellar.usdc_issuer },
  },
  usePayer: () => {
    const c = useClient<AppClient>();
    return {
      kind: c.kind, address: c.address, name: c.walletName ?? "your wallet", evmRequest: c.evmRequest, signMessage: c.signMessage, adopt: c.adopt,
      solanaSignTransaction: c.solanaSignTransaction, stellarSign: (xdr, address) => signStellar(xdr, NETWORK_PASSPHRASE, address),
    };
  },
  bounds: async () => {
    const b = await readStakeBounds();
    return { min6: to6(b.min), max6: to6(b.max), gateDays: TIME_GATE_DAYS };
  },
  toSend: async (from, amount6) => (from.kind === "stellar" ? amount6 : stakeBurn(amount6)),
  isStaked: async (kind, address) => (await readMyStake(null, await stakerOf(kind, address))) !== null,
  canAdd: (wallet) => askCanAdd(PROOF_API_BASE, wallet),
  stake, addCovered,
  friendly: toFriendlyError,
};
