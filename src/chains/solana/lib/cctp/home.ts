// B52 step 3 (A3 + D2): money going home. Withdraw, claim, yield and backer withdrawals land USDC in the
// owner's `held` account on Solana; `send_home` (a second owner signature) burns it to the home wallet.
// Ethereum: the owner's wallet finishes it with receiveMessage (it pays that gas). Stellar: Circle's
// forwarder delivers it to the G-address on its own. The page reads `held` from chain on every load and
// offers "Send home" whenever it holds anything, so stopping after the first signature loses nothing.
import { POOL } from "../pool";
import { fetchAccount } from "../program";
import { pollJson } from "../../../../shell/lib/http";
import { evmReceive } from "../../../shared/evm-cctp";
import type { EvmSender } from "../../../shared/evm-cctp";
import { sleep } from "../../../shared/poll";
import { EVM_NET } from "./burn";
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

/** What the page says while Circle confirms, by home chain: whether a signature is still to come. */
const WAIT_TEXT = {
  evm: "Waiting for Circle to confirm the transfer home (a few minutes). Then one last signature.",
  stellar: "Waiting for Circle to confirm the transfer home. Nothing more to sign: the USDC then arrives on its own.",
} as const;

type HomeMessage = { status: string; destination_domain?: number; message?: string; attestation?: string };

async function waitHomeMessage(homeTx: string, onWait?: (m: string) => void, waiting: string = WAIT_TEXT.evm): Promise<Required<HomeMessage>> {
  const deadline = Date.now() + HOME_WAIT_MS;
  while (Date.now() < deadline) {
    const r = await pollJson<HomeMessage>(`${POOL.apiBase}/relay/home`, { tx_signature: homeTx });
    if (r?.status === "ready" && r.message && r.attestation) return r as Required<HomeMessage>;
    onWait?.(waiting);
    await sleep(HOME_POLL_MS);
  }
  throw new Error(`Circle's bridge is taking longer than usual. Your money is safe. Send this reference to the SAFU team to finish the transfer: ${homeTx}`);
}

/** Signatures the trip home takes after the money is out of the pool: send home, plus on Ethereum the
 *  wallet's own receive. A Stellar wallet signs nothing more: Circle's forwarder delivers it. */
export const homeSignatures = (kind: string): number => (kind === "evm" ? 2 : 1);
export const signatureOf = (n: number, total: number): string => `Signature ${n} of ${total}`;

/** Finish a Solana -> home transfer: Ethereum receives in the owner's wallet; Stellar arrives on its own.
 *  `n` / `total`: which signature the Ethereum receive is, for the step label. */
export async function finishHome(owner: HomeSigner, evm: EvmSender | null, homeTx: string, onWait?: (m: string) => void,
  n = 1, total = 1): Promise<string> {
  const m = await waitHomeMessage(homeTx, onWait, owner.kind === "stellar" ? WAIT_TEXT.stellar : WAIT_TEXT.evm);
  if (m.destination_domain === DOMAIN.stellar) {
    return "Done, nothing more to sign. The USDC arrives in your Stellar wallet on its own in a few minutes.";
  }
  if (owner.kind !== "evm" || !evm) throw new Error("Connect the Ethereum wallet this money belongs to.");
  onWait?.(`${signatureOf(n, total)}: approve receiving the USDC on Ethereum (your wallet pays a small ETH fee).`);
  return evmReceive(EVM_NET, evm, m.message, m.attestation);
}

/** send_home (owner signs), then finish at home. `first`: the send-home signature's number in the whole action. */
export async function sendHome(owner: HomeSigner, evm: EvmSender | null, mode: Mode, onWait?: (m: string) => void,
  first = 1): Promise<string> {
  const total = first - 1 + homeSignatures(owner.kind);
  if (first === 1 && total > 1) onWait?.(`${signatureOf(1, total)}: sign to send the USDC home.`);
  const r = await relayAction(owner, "send_home", mode);
  if (!r.home_tx) throw new Error("The transfer home didn't start. Your money is safe in your pool account. Try again.");
  return finishHome(owner, evm, r.home_tx, onWait, total, total);
}
