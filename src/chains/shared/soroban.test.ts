// A busy Stellar network (30 Dec 2026: a stake was refused and a withdrawal was never taken, both at the lowest fee).
import { Account, Keypair, Networks, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import type { Transaction } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SITE } from "../../shell/lib/site";
import { Q } from "../../shell/quickstake/hq";
import { units } from "../../shell/quickstake/amounts";
import { toFriendlyError as solanaPool } from "../solana/lib/friendly-error";
import { toFriendlyError as stellarPool } from "../stellar/lib/friendly-error";
import { soroban } from "./soroban";
import { stellarFee } from "./stellar-fee";

const owner = Keypair.random();
const POOL = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";
const RESOURCE_FEE = 7_000;
const sign = vi.fn(async (x: string) => {
  const tx = TransactionBuilder.fromXDR(x, Networks.TESTNET);
  tx.sign(owner);
  return tx.toXDR();
});
const secs = () => Math.floor(Date.now() / 1000);
const refused = (type: string) => ({ status: "ERROR", hash: "h", errorResult: { result: { type } } });
const send = vi.spyOn(rpc.Server.prototype, "sendTransaction");
const seen = vi.spyOn(rpc.Server.prototype, "getTransaction");
const withdraw = () => soroban({ passphrase: Networks.TESTNET, rpcs: ["https://rpc.test"] }).invokeContract(POOL, "withdraw", [], owner.publicKey(), sign);
/** Runs it to its end on the fake clock; an error is returned, not thrown. */
async function end(run: Promise<string>): Promise<string> {
  const out = run.catch((e: Error) => e.message);
  await vi.advanceTimersByTimeAsync(200_000);
  return out;
}

beforeEach(() => {
  vi.useFakeTimers();
  sign.mockClear();
  send.mockReset().mockResolvedValue({ status: "PENDING", hash: "h" } as never);
  seen.mockReset().mockResolvedValue({ status: "SUCCESS" } as never);
  vi.spyOn(rpc.Server.prototype, "getAccount").mockImplementation(async (a) => new Account(a, "1"));
  vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockResolvedValue({
    _parsed: true, id: "1", latestLedger: 1, events: [], minResourceFee: String(RESOURCE_FEE),
    transactionData: new SorobanDataBuilder().setResourceFee(RESOURCE_FEE), result: { auth: [], retval: xdr.ScVal.scvVoid() },
  } as never);
});
afterEach(() => vi.useRealTimers());

it("offers the network up to the cap, not the minimum", async () => {
  expect(await end(withdraw())).toBe("h");
  expect(Number((send.mock.calls[0][0] as { fee: string }).fee)).toBe(SITE.stellar.max_fee + RESOURCE_FEE);
});

it("a wallet asked for the listed amount can always hold the cap, also for the three-step send", () => {
  expect(units(Q.fees.keep_stellar_xlm, 7)).toBeGreaterThanOrEqual(BigInt(SITE.stellar.max_fee));
  expect(Number(stellarFee(3)) * 3).toBeLessThanOrEqual(SITE.stellar.max_fee);
});

it.each([["tryAgainLater", { status: "TRY_AGAIN_LATER", hash: "h" }], ["txInsufficientFee", refused("txInsufficientFee")]])(
  "too busy (%s): sends the same transaction again, approved once", async (_, no) => {
    send.mockResolvedValueOnce(no as never).mockResolvedValueOnce(no as never);
    expect(await end(withdraw())).toBe("h");
    expect(send).toHaveBeenCalledTimes(3);
    expect(new Set(send.mock.calls.map(([t]) => t)).size).toBe(1);
    expect(sign).toHaveBeenCalledTimes(1);
  });

it("busy all the way: stops by the time it expires, and says so", async () => {
  send.mockResolvedValue({ status: "TRY_AGAIN_LATER", hash: "h" } as never);
  expect(await end(withdraw())).toContain("(tryAgainLater)");
  expect(send.mock.calls.length).toBeLessThanOrEqual(SITE.stellar.valid_secs / SITE.stellar.poll_secs + 1);
});

it("any other refusal is final: never sent again", async () => {
  send.mockResolvedValue(refused("txBadSeq") as never);
  expect(await end(withdraw())).toContain("(txBadSeq)");
  expect(send).toHaveBeenCalledTimes(1);
});

it("taken but never in a ledger: once it has expired, both pools say for sure that nothing moved", async () => {
  seen.mockImplementation(async () => ({ status: "NOT_FOUND", latestLedgerCloseTime: String(secs()) }) as never); // text, as the real RPC sends it
  const said = await end(withdraw());
  expect(said).toContain("expired unseen");
  for (const say of [stellarPool, solanaPool]) expect(say(new Error(said)).message).toContain("Nothing was moved");
});

it("a network whose clock hasn't passed the expiry never leads to 'nothing moved'", async () => {
  const start = secs();
  seen.mockImplementation(async () => ({ status: "NOT_FOUND", latestLedgerCloseTime: String(start) }) as never);
  expect(await end(withdraw())).toContain("still unconfirmed");
});

it.each([["more time", 600], ["no end", 0]])("a wallet app that gave it %s: never 'nothing moved' while it can still land", async (_, valid) => {
  sign.mockImplementationOnce(async (x) => {
    const tx = TransactionBuilder.cloneFrom(TransactionBuilder.fromXDR(x, Networks.TESTNET) as Transaction, { timebounds: { minTime: 0, maxTime: valid && secs() + valid } }).build();
    tx.sign(owner);
    return tx.toXDR();
  });
  seen.mockImplementation(async () => ({ status: "NOT_FOUND", latestLedgerCloseTime: String(secs()) }) as never);
  expect(await end(withdraw())).toContain("still unconfirmed");
});

it("a network that stops answering: not known, and it may still land", async () => {
  seen.mockRejectedValue(new Error("429"));
  const said = await end(withdraw());
  expect(said).toContain("still unconfirmed");
  expect(stellarPool(new Error(said)).message).toContain("before trying again");
});

it("lands late, just before it expires: still a success", async () => {
  const start = secs();
  seen.mockImplementation(async () => (secs() - start < SITE.stellar.valid_secs - 5 ? { status: "NOT_FOUND", latestLedgerCloseTime: String(secs()) } : { status: "SUCCESS" }) as never);
  expect(await end(withdraw())).toBe("h");
});
