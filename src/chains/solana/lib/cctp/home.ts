// B52 step 3 (A3 + D2): money going home. Withdraw, claim, yield and backer withdrawals land USDC in the
// owner's `held` account on Solana; `send_home` (a second owner signature) burns it to the home wallet.
// The owner's wallet finishes it there and pays that network fee: receiveMessage on Ethereum,
// mint_and_forward on Stellar. The page reads `held` from chain on every load and
// offers "Send home" whenever it holds anything, so stopping after the first signature loses nothing.
import { POOL } from "../pool";
import { fetchAccount } from "../program";
import { pollJson } from "../../../../shell/lib/http";
import { homeDetail } from "../../../../shell/lib/homeDetail";
import type { HomeDetail } from "../../../../shell/lib/homeDetail";
import { finishing, sentHome } from "../../../../shell/lib/pendingHome";
import { evmReceive, evmReceived, messageNonce, needEthToReceive } from "../../../shared/evm-cctp";
import type { EvmSender } from "../../../shared/evm-cctp";
import { sleep } from "../../../shared/poll";
import { EVM_NET, receiveOnStellar, receivedOnStellar } from "./burn";
import type { StellarSender } from "./burn";
import { DOMAIN, heldAddress } from "./addresses";
import { relayAction } from "./relay";
import type { HomeSigner } from "./relay";
import type { Mode } from "./addresses";

/** SPL token account: the amount is a u64 after the mint (32) and owner (32). */
const TOKEN_AMOUNT_AT = 64;
const HOME_POLL_MS = 10_000;
const HOME_WAIT_MS = 20 * 60_000;

/** USDC (6 decimals) waiting in the identity's held account; 0 when the account doesn't exist yet. */
export async function heldBalance(identity: string): Promise<bigint> {
  const acc = await fetchAccount(await heldAddress(identity));
  if (!acc) return 0n;
  return new DataView(acc.data.buffer, acc.data.byteOffset).getBigUint64(TOKEN_AMOUNT_AT, true);
}

const WAIT_TEXT = "Waiting for Circle to confirm the transfer home (a few minutes). Then one last signature: keep this page open.";

/** The connected home wallet, able to send the last step on its own chain. */
export type HomeSender = { evm: EvmSender } | { stellar: StellarSender };

type HomeMessage = { status: string; destination_domain?: number; message?: string; attestation?: string };

async function homeMessage(homeTx: string): Promise<Required<HomeMessage> | null> {
  const r = await pollJson<HomeMessage>(`${POOL.apiBase}/relay/home`, { tx_signature: homeTx });
  return r?.status === "ready" && r.message && r.attestation ? (r as Required<HomeMessage>) : null;
}

/** Whether a transfer home is in the owner's wallet; null while Circle hasn't confirmed it. */
export async function homeArrived(homeTx: string): Promise<boolean | null> {
  const m = await homeMessage(homeTx);
  if (!m) return null;
  return m.destination_domain === DOMAIN.stellar ? receivedOnStellar(messageNonce(m.message)) : evmReceived(EVM_NET, m.message);
}

async function waitHomeMessage(homeTx: string, onWait?: (m: string) => void): Promise<Required<HomeMessage>> {
  const deadline = Date.now() + HOME_WAIT_MS;
  while (Date.now() < deadline) {
    const m = await homeMessage(homeTx);
    if (m) return m;
    onWait?.(WAIT_TEXT);
    await sleep(HOME_POLL_MS);
  }
  throw new Error(`Circle's bridge is taking longer than usual. Your money is safe. Send this reference to the ROOF team to finish the transfer: ${homeTx}`);
}

/** Signatures the trip home takes after the money is out of the pool: send home, then receive at home. */
export const HOME_SIGNATURES = 2;
export const signatureOf = (n: number, total: number): string => `Signature ${n} of ${total}`;
/** The receive's step text; a number only when the user gives more than one signature. */
const receiveStep = (n: number, total: number, what: string): string =>
  total > 1 ? `${signatureOf(n, total)}: approve ${what}` : `Approve ${what}`;

/** How much one transfer home brings, and what receiving it costs the owner's wallet. */
export const homeAbout = async (sender: HomeSender, homeTx: string): Promise<HomeDetail> => {
  const message = (await homeMessage(homeTx))?.message ?? null;
  return "evm" in sender ? homeDetail(EVM_NET, "evm", sender.evm.address, message) : homeDetail(EVM_NET, "stellar", sender.stellar.address, message);
};

/** Finish a Solana -> home transfer: the owner's wallet receives it on its own chain.
 *  `n` / `total`: which signature the receive is, for the step label. */
export const finishHome = (sender: HomeSender, homeTx: string, onWait?: (m: string) => void, n = 1, total = 1): Promise<string> =>
  finishing("solana", "evm" in sender ? sender.evm.address : sender.stellar.address, homeTx, () => receiveHome(sender, homeTx, onWait, n, total));

async function receiveHome(sender: HomeSender, homeTx: string, onWait: ((m: string) => void) | undefined, n: number, total: number): Promise<string> {
  const m = await waitHomeMessage(homeTx, onWait);
  if (m.destination_domain === DOMAIN.stellar) {
    if (!("stellar" in sender)) throw new Error("Connect the Stellar wallet this money belongs to.");
    onWait?.(receiveStep(n, total, "receiving the USDC on Stellar (your wallet pays a small XLM fee)."));
    return receiveOnStellar(sender.stellar, m.message, m.attestation);
  }
  if (!("evm" in sender)) throw new Error("Connect the Ethereum wallet this money belongs to.");
  onWait?.(receiveStep(n, total, "receiving the USDC on Ethereum (your wallet pays the ETH fee)."));
  return evmReceive(EVM_NET, sender.evm, m.message, m.attestation);
}

/** Asked before the first signature: can this wallet pay to receive the money? (Ethereum; shared/evm-cctp.ts) */
export const canReceive = async (sender: HomeSender): Promise<void> =>
  "evm" in sender ? needEthToReceive(EVM_NET, sender.evm.address) : undefined;

/** send_home (owner signs), then finish at home. `first`: the send-home signature's number in the whole action. */
export async function sendHome(owner: HomeSigner, sender: HomeSender, mode: Mode, onWait?: (m: string) => void,
  first = 1): Promise<string> {
  const total = first - 1 + HOME_SIGNATURES;
  if (first === 1) onWait?.(`${signatureOf(1, total)}: sign to send the USDC home.`);
  const around = await sentHome({ pool: "solana", address: owner.address, api: POOL.apiBase });
  const r = await relayAction(owner, "send_home", mode, {}, around);
  if (!r.home_tx) throw new Error("The transfer home didn't start. Your money is safe in your pool account. Try again.");
  return finishHome(sender, r.home_tx, onWait, total, total);
}
