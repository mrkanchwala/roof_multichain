// Soroban reads and sends, ONE copy for every pool (B52 step 3, A2). Moved from the Stellar page's
// soroban.ts: same simulation, RPC failover and confirmation wait. The network and the wallet's signing
// are ARGUMENTS (A1): the Stellar pool passes its pool file's network, the Solana devnet pool passes
// Stellar testnet, so neither can sign or send on the other's network.
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { SITE } from "../../shell/lib/site";
import { look, sleep } from "./poll";
import { stellarFee } from "./stellar-fee";

/** One pool's Stellar network: passphrase and RPCs, primary first. */
export type SorobanNet = { passphrase: string; rpcs: string[] };
/** The wallet signs a prepared transaction (XDR) as `address`; returns the signed XDR. */
export type SorobanSign = (xdr: string, address: string) => Promise<string>;

// --- argument helpers -------------------------------------------------------
// Types are explicit at every call site. `nativeToScVal` guesses otherwise, and
// a JS number silently becoming an i32 where the contract expects i128 is the
// kind of mismatch that only shows up as an opaque simulation failure.

export const addr = (value: string): xdr.ScVal => new Address(value).toScVal();
export const i128 = (value: bigint): xdr.ScVal => nativeToScVal(value, { type: "i128" });
export const u64 = (value: bigint | number): xdr.ScVal =>
  nativeToScVal(BigInt(value), { type: "u64" });
export const u32 = (value: number): xdr.ScVal => nativeToScVal(value, { type: "u32" });
export const bool = (value: boolean): xdr.ScVal => nativeToScVal(value, { type: "bool" });
export const bytes = (value: Uint8Array): xdr.ScVal => nativeToScVal(value, { type: "bytes" });

/** BytesN<32> from a 64-char hex string -- what `submit_claim`'s tx_hash and
 * `claim_stream`'s claim_id both are. Added 2026-09-19 (A9) alongside the
 * pullClaimPayout fix, which is the first caller that needs a real one. */
export const bytesn32 = (hex: string): xdr.ScVal => {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
    throw new Error(`bytesn32: expected 64 hex chars, got ${clean.length}: ${hex}`);
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return nativeToScVal(bytes, { type: "bytes" });
};

/** The inverse of `bytesn32` -- `scValToNative` returns a raw byte array for
 * a BytesN field (`active_claim_id`, `reserved_claim_id`), not a hex string. */
export const hexFromBytes = (bytes: Uint8Array): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

// One server per RPC, primary first (CIE A-1, B42). `onRpc` moves to the next only when one can't be
// reached (no answer, HTTP 429 or 5xx); an answer, including a contract error, is final. A resent signed
// transaction keeps its hash, so a send retried on another RPC can't land twice.
function unreachable(e: unknown): boolean {
  const err = e as { response?: { status?: number }; isAxiosError?: boolean } | null;
  const status = err?.response?.status;
  if (status !== undefined) return status === 429 || status >= 500;
  return err?.isAxiosError === true || e instanceof TypeError; // no answer at all: network, DNS, CORS
}

type OnRpc = <T>(call: (server: rpc.Server) => Promise<T>) => Promise<T>;

/** Reads and sends on one network. */
export function soroban(net: SorobanNet) {
  const servers = net.rpcs.map((url) => new rpc.Server(url));
  const onRpc: OnRpc = async (call) => {
    let last: unknown;
    for (const server of servers) {
      try {
        return await call(server);
      } catch (e) {
        if (!unreachable(e)) throw e;
        last = e;
      }
    }
    throw last;
  };
  return {
    readContract: <T = unknown>(contractId: string, method: string, args: xdr.ScVal[] = [], sourceAccount?: string) =>
      readContract<T>(net, onRpc, contractId, method, args, sourceAccount),
    invokeContract: (contractId: string, method: string, args: xdr.ScVal[], signerAddress: string, sign: SorobanSign) =>
      invokeContract(net, onRpc, contractId, method, args, signerAddress, sign),
    latestLedger: async (): Promise<number> => (await onRpc((s) => s.getLatestLedger())).sequence,
  };
}

/**
 * Reads a contract without signing or submitting anything.
 *
 * A simulation runs the real contract against real ledger state, so a read here
 * returns exactly what a transaction would have computed. It costs nothing and
 * needs no wallet, which is why every panel read goes through it rather than
 * mirroring contract logic in TypeScript.
 */
async function readContract<T = unknown>(
  net: SorobanNet,
  onRpc: OnRpc,
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
  sourceAccount?: string,
): Promise<T> {
  // A read still needs a source account to build against. Any funded account
  // works because nothing is submitted; this falls back to the all-zero account
  // so reads work before a wallet is connected.
  const source =
    sourceAccount ?? "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
  const account = new Account(source, "0");

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: net.passphrase,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await onRpc((s) => s.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`${method}: ${sim.error}`);
  }
  if (!sim.result?.retval) {
    throw new Error(`${method}: simulation returned no value`);
  }
  return scValToNative(sim.result.retval) as T;
}

/**
 * Builds, simulates, signs and submits a state-changing call, then waits for
 * the ledger to confirm it.
 *
 * Simulating before signing matters: it is what discovers the footprint and
 * resource fees, and it surfaces a contract error as a readable message rather
 * than as a failed transaction the user has already paid for and signed.
 */
async function invokeContract(
  net: SorobanNet,
  onRpc: OnRpc,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  signerAddress: string,
  sign: SorobanSign,
): Promise<string> {
  const account = await onRpc((s) => s.getAccount(signerAddress));

  const built = new TransactionBuilder(account, {
    fee: stellarFee(),
    networkPassphrase: net.passphrase,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(SITE.stellar.valid_secs)
    .build();

  const sim = await onRpc((s) => s.simulateTransaction(built));
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`${method}: ${sim.error}`);
  }

  const prepared = rpc.assembleTransaction(built, sim).build();

  const signedTxXdr = await sign(prepared.toXDR(), signerAddress);

  const signed = TransactionBuilder.fromXDR(signedTxXdr, net.passphrase);
  const expires = Number(prepared.timeBounds?.maxTime);
  // Only what was signed says when it is dead: a wallet app may have given it more time, or no end at all.
  const deadAfter = Number(("innerTransaction" in signed ? signed.innerTransaction : signed).timeBounds?.maxTime) || Infinity;
  const hash = await submit(onRpc, signed, expires, method);
  return waitForTransaction(onRpc, hash, expires, deadAfter, method);
}

const POLL_MS = SITE.stellar.poll_secs * 1000;
/** Refusals of a busy network: it never took the transaction. */
const BUSY = ["tryAgainLater", "txInsufficientFee"];

/** Sends a signed transaction, again and again while the network is too busy to take it. Always the same one, with the
 *  same hash: the user approves once and it can never land twice. */
async function submit(onRpc: OnRpc, signed: Parameters<rpc.Server["sendTransaction"]>[0], expires: number, method: string): Promise<string> {
  for (;;) {
    const sent = await onRpc((s) => s.sendTransaction(signed));
    if (sent.status === "PENDING" || sent.status === "DUPLICATE") return sent.hash;
    const why = sent.status === "TRY_AGAIN_LATER" ? "tryAgainLater" : resultCode(sent.errorResult);
    if (!BUSY.includes(why) || Date.now() + POLL_MS >= expires * 1000) throw new Error(`${method}: submission rejected (${why})`);
    await sleep(POLL_MS);
  }
}

/**
 * Stellar's own reason for refusing or failing a transaction, e.g. "txTooLate" or
 * "txFailed/invokeHostFunctionTrapped". Kept in the error so friendly-error.ts can
 * say what actually happened instead of a generic line (added 2026-10-13 after a
 * staker hit two unexplained refusals that left no trace anywhere).
 */
function resultCode(result?: xdr.TransactionResult): string {
  const r = result?.result;
  if (!r) return "unknown";
  if (r.type !== "txFailed") return r.type;
  const op = r.results[0];
  if (op?.type === "opInner" && op.tr.type === "invokeHostFunction") {
    return `txFailed/${op.tr.invokeHostFunctionResult.type}`;
  }
  return `txFailed/${op?.type ?? "unknown"}`;
}

/**
 * Looks until the transaction is in a ledger, or can't be in one any more.
 *
 * The first NOT_FOUND says nothing: confirmation can be slow. But once the network's own clock is past
 * the transaction's expiry and it still isn't there, it never will be: that is a sure "nothing moved"
 * (30 Dec: a withdrawal ended in "wait and check your balance"). Only a network that doesn't answer leaves it open.
 */
async function waitForTransaction(onRpc: OnRpc, hash: string, expires: number, deadAfter: number, method: string): Promise<string> {
  const deadline = (expires + SITE.stellar.grace_secs) * 1000;
  while (Date.now() < deadline) {
    const result = await look(() => onRpc((s) => s.getTransaction(hash)));
    if (result?.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return hash;
    }
    if (result?.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`${method}: rejected on chain (${resultCode(result.resultXdr)})`);
    }
    // The RPC sends this as text, whatever the SDK's type says.
    if (result && Number(result.latestLedgerCloseTime) > deadAfter) throw new Error(`${method}: expired unseen (hash ${hash})`);
    await sleep(POLL_MS);
  }
  throw new Error(`${method}: still unconfirmed (hash ${hash})`);
}
