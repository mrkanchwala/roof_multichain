// B52 step 3 (A3): the Solana pool's fee relayer (backend/solana_relay.py), as the page uses it.
//   waitDeposit  /relay/mint until a burn is staked/backed (queued: closing the tab never strands it)
//   relayAction  /relay/prepare -> the OWNER signs the digest at home -> /relay/submit
//   relayCrank   /relay/crank: the 3 permissionless steps (no signature), the relayer pays the fee
// The relayer only pays fees: the program checks the owner's signature over the exact call.
import nacl from "tweetnacl";
import { StrKey } from "@stellar/stellar-sdk";
import { POOL } from "../pool";
import { pollJson, postJson } from "../../../../shell/lib/http";
import { depositWait } from "../../../../shell/lib/depositWait";
import type { MintReply } from "../../../../shell/lib/depositWait";
import { fromHex, sleep } from "../../../shared/poll";
import { DOMAIN, sep53Message } from "./addresses";
import type { HomeKind, Mode } from "./addresses";

const api = (path: string) => `${POOL.apiBase}/relay${path}`;

/** How often the page asks about a deposit, and for how long (Circle's sandbox can be slow on Ethereum). */
const MINT_POLL_MS = 15_000;
const MINT_WAIT_MS = 35 * 60_000;

export type DepositDone = { identity: string; account?: string };

/** Reason codes the friendly-error table turns into plain words (D3). */
export const DEPOSIT_STATES = ["DEPOSIT_HELD", "DEPOSIT_FAILED", "DEPOSIT_EXPIRED", "DEPOSIT_SLOW"] as const;

/** Waits until the relayer has received and staked/backed a burn. Throws a DEPOSIT_* code otherwise. */
export async function waitDeposit(kind: HomeKind, burnTx: string, onWait?: (m: string) => void, signal?: AbortSignal): Promise<DepositDone> {
  const deadline = Date.now() + MINT_WAIT_MS;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error("Stopped.");
    const r = await pollJson<MintReply & { identity?: string; account?: string }>(
      api("/mint"), { source_domain: DOMAIN[kind], burn_tx: burnTx });
    if (r?.status === "done" && r.identity) return { identity: r.identity, account: r.account };
    onWait?.(depositWait(r));
    await sleep(MINT_POLL_MS);
  }
  throw new Error("DEPOSIT_SLOW");
}

/** What the owner may ask the relayer to do: the program's list (IDL CCTP_ALLOWED_CALLS) plus send home. */
export type RelayAction =
  | "stake" | "back" | "withdraw" | "emergency_exit" | "claim_yield" | "approve_claim" | "claim_stream"
  | "request_backer_withdrawal" | "cancel_backer_withdrawal" | "complete_backer_withdrawal" | "claim_backer_yield"
  | "send_home";

/** The connected home wallet, as a relayed action needs it. `signMessage` returns hex, no 0x:
 *  Ethereum personal_sign of the raw bytes; Stellar SEP-43 signMessage of the text. */
export type HomeSigner = {
  kind: HomeKind;
  address: string;
  signMessage: (message: string | Uint8Array) => Promise<string>;
};

type Prepared = { id: string; digest: string; message?: string };

/** A Stellar wallet's signature, checked here the way the program checks it (SEP-53, Ed25519), so a wallet
 *  that signs some other format is stopped with a clear message, not a failed send (A5). */
export async function checkStellarSignature(owner: string, digestHex: string, signatureHex: string): Promise<void> {
  const ok = nacl.sign.detached.verify(await sep53Message(digestHex), fromHex(signatureHex),
    new Uint8Array(StrKey.decodeEd25519PublicKey(owner)));
  if (!ok) throw new Error("WALLET_SIGNATURE_FORMAT");
}

/** The owner's signature over a prepared digest, in the form the relayer takes (hex). */
export async function signDigest(owner: HomeSigner, p: Prepared): Promise<string> {
  if (owner.kind === "evm") return owner.signMessage(fromHex(p.digest));
  const signature = await owner.signMessage(p.message ?? p.digest);
  await checkStellarSignature(owner.address, p.digest, signature);
  return signature;
}

/** The three pool calls anyone may send (no signer in them); a home wallet has no SOL, so the relayer pays. */
export type CrankAction = "mature_backing" | "try_release_queued_claim" | "unlock_pending_claim";

/** A permissionless step on the owner's own identity: `mode` picks whose backing matures, `claim_id` names the
 *  claim (64 hex, its transaction hash). No wallet prompt. Returns the Solana tx. */
export async function relayCrank(
  owner: string, action: CrankAction, extra: { mode?: Mode; claim_id?: string } = {},
): Promise<string> {
  const r = await postJson<{ tx_signature: string }>(api("/crank"), { action, owner, ...extra });
  return r.tx_signature;
}

/** One owner-signed action on the owner's `mode` account. Returns the Solana tx, and `home_tx` for send_home. */
export async function relayAction(
  owner: HomeSigner, action: RelayAction, mode: Mode, extra: { amount?: bigint; claim_id?: string } = {},
  around: (send: () => Promise<string>) => Promise<string> = (send) => send(),
): Promise<{ tx_signature: string; home_tx?: string }> {
  const p = await postJson<Prepared>(api("/prepare"), {
    action, owner: owner.address, mode,
    ...(extra.amount !== undefined ? { amount: Number(extra.amount) } : {}),
    ...(extra.claim_id ? { claim_id: extra.claim_id } : {}),
  });
  const signature = await signDigest(owner, p);
  const submit = () => postJson<{ tx_signature: string; home_tx?: string }>(api("/submit"), { id: p.id, signature });
  if (action !== "send_home") return submit();
  const tx = await around(async () => { const r = await submit(); return r.home_tx ?? r.tx_signature; });
  return { tx_signature: tx, home_tx: tx };
}
