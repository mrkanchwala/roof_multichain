// B52 step 3 (A3 + D2): money going home. Withdraw, claim, yield and backer withdrawals land USDC in the
// owner's `held` account on Solana; `send_home` (a second owner signature) burns it to the home wallet.
// Ethereum: the owner's wallet finishes it with receiveMessage (it pays that gas). Stellar: Circle's
// forwarder delivers it to the G-address on its own. The page reads `held` from chain on every load and
// offers "Send home" whenever it holds anything, so stopping after the first signature loses nothing.
import { POOL } from "../pool";
import { fetchAccount } from "../program";
import { postJson } from "../../../../shell/lib/http";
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

type HomeMessage = { status: string; destination_domain?: number; message?: string; attestation?: string };

async function waitHomeMessage(homeTx: string, onWait?: (m: string) => void): Promise<Required<HomeMessage>> {
  const deadline = Date.now() + HOME_WAIT_MS;
  while (Date.now() < deadline) {
    const r = await postJson<HomeMessage>(`${POOL.apiBase}/relay/home`, { tx_signature: homeTx });
    if (r.status === "ready" && r.message && r.attestation) return r as Required<HomeMessage>;
    onWait?.("Waiting for Circle to confirm the transfer home...");
    await sleep(HOME_POLL_MS);
  }
  throw new Error(`Circle's bridge is taking longer than usual. Your money is safe. Send this reference to the SAFU team to finish the transfer: ${homeTx}`);
}

/** Finish a Solana -> home transfer: Ethereum receives in the owner's wallet; Stellar arrives on its own. */
export async function finishHome(owner: HomeSigner, evm: EvmSender | null, homeTx: string, onWait?: (m: string) => void): Promise<string> {
  const m = await waitHomeMessage(homeTx, onWait);
  if (m.destination_domain === DOMAIN.stellar) return "Sent. The USDC arrives in your Stellar wallet in a minute or two.";
  if (owner.kind !== "evm" || !evm) throw new Error("Connect the Ethereum wallet this money belongs to.");
  onWait?.("Approve the last step in your wallet to receive the USDC.");
  return evmReceive(EVM_NET, evm, m.message, m.attestation);
}

/** send_home (owner signs), then finish at home. */
export async function sendHome(owner: HomeSigner, evm: EvmSender | null, mode: Mode, onWait?: (m: string) => void): Promise<string> {
  const r = await relayAction(owner, "send_home", mode);
  if (!r.home_tx) throw new Error("The transfer home didn't start. Your money is safe in your pool account. Try again.");
  return finishHome(owner, evm, r.home_tx, onWait);
}
