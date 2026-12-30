// B52 step 3 (A6): every panel action, dispatched by wallet kind. A Solana wallet signs the program call
// itself (lib/actions.ts). An Ethereum or Stellar wallet: deposits burn at home and the relayer stakes
// them; everything else is an owner-signed relayed call, and money out is followed by send_home (D2).
import * as direct from "../actions";
import type { AppClient } from "../client";
import type { PoolRecord } from "../program";
import { stakeBounds } from "../reads";
import type { MyClaim } from "../reads";
import { toHexString } from "../../../shared/poll";
import { burnForStake } from "../../../shared/cctp-amount";
import { STELLAR_PER_CCTP_UNIT, burnFromEthereum, burnFromStellar, ethereumUsdc, stellarBurnFor, stellarUsdc } from "./burn";
import { HOME_SIGNATURES, canReceive, sendHome, signatureOf } from "./home";
import type { HomeSender } from "./home";
import { relayAction, relayCrank, waitDeposit } from "./relay";
import type { HomeSigner, RelayAction } from "./relay";
import type { Mode } from "./addresses";
import type { Owner } from "./owner";

/** The most a u64 holds: "no upper bound" for a backing burn. */
const U64_MAX = (1n << 64n) - 1n;

export type Act = { client: AppClient; owner: Owner; pool: PoolRecord | null; onStep?: (m: string) => void;
  /** B66: a burn that already went out is followed, never repeated; `sent` records a new one. */
  burn?: { tx?: string; sent: (tx: string) => Promise<unknown> } };

export const isHome = (o: Owner | null): boolean => !!o && o.kind !== "solana";

function home(a: Act): { signer: HomeSigner; sender: HomeSender } {
  if (a.owner.kind === "solana") throw new Error("Not a home wallet.");
  const signer: HomeSigner = { kind: a.owner.kind, address: a.owner.address, signMessage: a.client.signMessage };
  return { signer, sender: homeSender(a.client) };
}

/** The connected Ethereum or Stellar wallet, able to receive on its own chain. */
export function homeSender(client: AppClient): HomeSender {
  const address = client.address ?? "";
  return client.kind === "evm" ? { evm: { address, request: client.evmRequest } } : { stellar: { address, sign: client.stellarSign } };
}

/** Stops before any wallet prompt when the home wallet holds less USDC than the burn (6 decimals).
 *  B52 18 Dec: a stake started with 0 USDC and only failed inside the wallet. A failed balance read
 *  never blocks: the wallet and the chain still refuse a burn it can't pay. */
async function enoughUsdc(burn6: bigint, balance6: Promise<bigint>): Promise<void> {
  const have = await balance6.catch(() => null);
  if (have !== null && have < burn6) throw new Error("insufficient USDC in this wallet for this amount (Circle's fee included)");
}

/** Burn at home for `want6` to land in the pool (Circle's fee on top), then wait until it is staked/backed. */
async function deposit(a: Act, want6: bigint, mode: Mode): Promise<string> {
  if (!a.pool) throw new Error("The pool isn't available right now. Try again in a minute.");
  if (a.burn?.tx) {
    await waitDeposit(a.owner.kind as "evm" | "stellar", a.burn.tx, a.onStep);
    return a.burn.tx;
  }
  const { min, max } = stakeBounds(a.pool);
  const address = a.owner.address;
  let tx: string;
  if (a.owner.kind === "evm") {
    const burn = mode === "stake" ? burnForStake(want6, min, max > want6 ? max : want6) : burnForStake(want6, want6, U64_MAX);
    await enoughUsdc(burn, ethereumUsdc(address));
    tx = await burnFromEthereum({ address, request: a.client.evmRequest }, burn, mode, a.onStep);
  } else {
    const burn = await stellarBurnFor(want6, address);
    await enoughUsdc(burn, stellarUsdc(address).then((b) => b / STELLAR_PER_CCTP_UNIT));
    tx = await burnFromStellar({ address, sign: a.client.stellarSign }, burn, mode, a.onStep);
  }
  await a.burn?.sent(tx);
  await waitDeposit(a.owner.kind as "evm" | "stellar", tx, a.onStep);
  return tx;
}

/** A relayed call; when it pays out (into the held account), send it home right after. */
async function relayed(a: Act, action: RelayAction, mode: Mode, paysOut: boolean, extra: { amount?: bigint; claim_id?: string } = {}) {
  const { signer, sender } = home(a);
  if (paysOut) await canReceive(sender);
  // Say up front how many signatures this takes (founder 18 Dec: stopped after 2, unsure if more were due).
  const total = paysOut ? HOME_SIGNATURES + 1 : 1;
  a.onStep?.(total > 1 ? `${signatureOf(1, total)}: sign the request in your wallet.` : "Sign the request in your wallet.");
  const r = await relayAction(signer, action, mode, extra);
  if (!paysOut) return r.tx_signature;
  a.onStep?.(`${signatureOf(2, total)}: sign once more to send the USDC home.`);
  return sendHome(signer, sender, mode, a.onStep, 2);
}

export const stake = (a: Act, amount: bigint, memo?: string) =>
  isHome(a.owner) ? deposit(a, amount, "stake") : direct.stake(a.client, a.pool, amount, memo);
export const withdraw = (a: Act, amount: bigint) =>
  isHome(a.owner) ? relayed(a, "withdraw", "stake", true, { amount }) : direct.withdraw(a.client, a.pool, amount);
export const claimYield = (a: Act) =>
  isHome(a.owner) ? relayed(a, "claim_yield", "stake", true) : direct.claimYield(a.client, a.pool);

export const back = (a: Act, amount: bigint) =>
  isHome(a.owner) ? deposit(a, amount, "back") : direct.back(a.client, a.pool, amount);
export const requestBackerWithdrawal = (a: Act, amount: bigint) =>
  isHome(a.owner) ? relayed(a, "request_backer_withdrawal", "back", false, { amount }) : direct.requestBackerWithdrawal(a.client, a.pool, amount);
export const cancelBackerWithdrawal = (a: Act) =>
  isHome(a.owner) ? relayed(a, "cancel_backer_withdrawal", "back", false) : direct.cancelBackerWithdrawal(a.client, a.pool);
export const completeBackerWithdrawal = (a: Act) =>
  isHome(a.owner) ? relayed(a, "complete_backer_withdrawal", "back", true) : direct.completeBackerWithdrawal(a.client, a.pool);
export const claimBackerYield = (a: Act) =>
  isHome(a.owner) ? relayed(a, "claim_backer_yield", "back", true) : direct.claimBackerYield(a.client, a.pool);

/** The relayer names a claim by its transaction hash (64 hex), which the claim account stores. */
const claimId = (c: MyClaim) => toHexString(Uint8Array.from(c.data.tx_hash));

export const approveClaim = (a: Act, c: MyClaim) =>
  isHome(a.owner) ? relayed(a, "approve_claim", "stake", false, { claim_id: claimId(c) }) : direct.approveClaim(a.client, a.pool, c.address);
export const collectClaim = (a: Act, c: MyClaim) =>
  isHome(a.owner) ? relayed(a, "claim_stream", "stake", true, { claim_id: claimId(c) }) : direct.collectClaim(a.client, a.pool, c.address);

// The three permissionless steps: a Solana wallet sends them itself; for a home wallet the relayer pays the fee
// (no signature: the program asks none, and the backend derives the identity from the owner).
export const matureBacking = (a: Act) =>
  isHome(a.owner) ? relayCrank(a.owner.address, "mature_backing", { mode: "back" }) : direct.matureBacking(a.client, a.pool);
export const releaseQueuedClaim = (a: Act, c: MyClaim) =>
  isHome(a.owner)
    ? relayCrank(a.owner.address, "try_release_queued_claim", { claim_id: claimId(c) })
    : direct.releaseQueuedClaim(a.client, a.pool, c.address, c.data);
export const unlockPendingClaim = (a: Act, c: MyClaim) =>
  isHome(a.owner)
    ? relayCrank(a.owner.address, "unlock_pending_claim", { claim_id: claimId(c) })
    : direct.unlockPendingClaim(a.client, a.pool, c.address, c.data);

/** Resume: USDC left in the held account (the user stopped after the first signature) goes home. */
export const sendHeldHome = async (a: Act, mode: Mode) => {
  const { signer, sender } = home(a);
  await canReceive(sender);
  return sendHome(signer, sender, mode, a.onStep, 1);
};
