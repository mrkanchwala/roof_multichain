// Solana: SOL for fees + the new wallet's USDC account + the USDC, in ONE transaction signed by the covered wallet
// alone. The backend's funding rule (solana_api/tx_rules/funding.py) relays exactly this shape and nothing else.
import {
  AccountRole, address, appendTransactionMessageInstructions, compileTransaction, createSolanaRpc, createTransactionMessage,
  getAddressEncoder, getBase64EncodedWireTransaction, getProgramDerivedAddress, getSignatureFromTransaction,
  getTransactionDecoder, getTransactionEncoder, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import type { Address, Instruction, Transaction } from "@solana/kit";
import { confirmSolana } from "../../../chains/shared/solana-confirm";
import { ATA_PROGRAM_ID, COMPUTE_BUDGET_ID, SYSTEM_PROGRAM_ID, TOKEN_PROGRAM_ID } from "../../../chains/shared/solana-ids";
import { USDC_DECIMALS } from "../amounts";
import { Q } from "../hq";
import type { FundNet, FundOrder } from "./types";

type Net = FundNet["solana"];
/** Instruction numbers: System Transfer, Associated Token CreateIdempotent, Token TransferChecked. */
const TRANSFER = 2;
const CREATE_IDEMPOTENT = 1;
const TRANSFER_CHECKED = 12;
/** Compute Budget: SetComputeUnitLimit(u32), SetComputeUnitPrice(u64). */
const UNIT_LIMIT = 2;
const UNIT_PRICE = 3;

const [SYSTEM, TOKEN, ATA] = [SYSTEM_PROGRAM_ID, TOKEN_PROGRAM_ID, ATA_PROGRAM_ID].map((a) => address(a));
const enc = getAddressEncoder();
const rpcFor = (net: Net) => createSolanaRpc(net.rpc);

export async function usdcAccountOf(owner: string, mint: string): Promise<Address> {
  const seeds = [owner, TOKEN, mint].map((a) => enc.encode(address(a)));
  return (await getProgramDerivedAddress({ programAddress: ATA, seeds }))[0];
}

function sendCoin(from: Address, to: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, TRANSFER, true);
  view.setBigUint64(4, lamports, true);
  return { programAddress: SYSTEM, data, accounts: [
    { address: from, role: AccountRole.WRITABLE_SIGNER }, { address: to, role: AccountRole.WRITABLE }] };
}

function openUsdcAccount(payer: Address, account: Address, owner: Address, mint: Address): Instruction {
  return { programAddress: ATA, data: Uint8Array.of(CREATE_IDEMPOTENT), accounts: [
    { address: payer, role: AccountRole.WRITABLE_SIGNER }, { address: account, role: AccountRole.WRITABLE },
    { address: owner, role: AccountRole.READONLY }, { address: mint, role: AccountRole.READONLY },
    { address: SYSTEM, role: AccountRole.READONLY }, { address: TOKEN, role: AccountRole.READONLY }] };
}

function sendUsdc(owner: Address, from: Address, to: Address, mint: Address, usdc6: bigint): Instruction {
  const data = new Uint8Array(10);
  data[0] = TRANSFER_CHECKED;
  new DataView(data.buffer).setBigUint64(1, usdc6, true);
  data[9] = USDC_DECIMALS;
  return { programAddress: TOKEN, data, accounts: [
    { address: from, role: AccountRole.WRITABLE }, { address: mint, role: AccountRole.READONLY },
    { address: to, role: AccountRole.WRITABLE }, { address: owner, role: AccountRole.READONLY_SIGNER }] };
}

function budget(): Instruction[] {
  const [limit, price] = [new Uint8Array(5), new Uint8Array(9)];
  limit[0] = UNIT_LIMIT;
  new DataView(limit.buffer).setUint32(1, Q.fees.solana_unit_limit, true);
  price[0] = UNIT_PRICE;
  new DataView(price.buffer).setBigUint64(1, BigInt(Q.fees.solana_unit_price), true);
  return [limit, price].map((data) => ({ programAddress: address(COMPUTE_BUDGET_ID), data }));
}

export async function fundInstructions(net: Net, o: FundOrder): Promise<Instruction[]> {
  const [from, to, mint] = [o.from, o.to, net.usdcMint].map((a) => address(a));
  const [mine, theirs] = await Promise.all([usdcAccountOf(from, mint), usdcAccountOf(to, mint)]);
  return [...budget(), sendCoin(from, to, o.fee), openUsdcAccount(from, theirs, to, mint), sendUsdc(from, mine, theirs, mint, o.usdc6)];
}

/** The unsigned funding transaction (wire bytes), for any way of signing it. */
export async function buildSolanaFunding(net: Net, o: FundOrder): Promise<Uint8Array> {
  const { value: blockhash } = await rpcFor(net).getLatestBlockhash({ commitment: "confirmed" }).send();
  const ixs = await fundInstructions(net, o);
  const msg = pipe(
    createTransactionMessage({ version: "legacy" }),
    (m) => setTransactionMessageFeePayer(address(o.from), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  return new Uint8Array(getTransactionEncoder().encode(compileTransaction(msg)));
}

/** Sends the wallet-signed funding and waits for it. */
export async function submitSolanaFunding(net: Net, signedBytes: Uint8Array): Promise<string> {
  const signed = getTransactionDecoder().decode(signedBytes) as Transaction;
  const sig = getSignatureFromTransaction(signed as Parameters<typeof getSignatureFromTransaction>[0]);
  const rpc = rpcFor(net);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  return confirmSolana(rpc, sig, { failed: "FUNDING_FAILED", slow: "FUNDING_SLOW" });
}

type Info = { lamports: bigint; data: readonly [string, string] } | null;

/** A token account's amount: 8 bytes at offset 64 of the account. */
function tokenAmount(info: Info): bigint {
  if (!info) return 0n;
  const raw = Uint8Array.from(atob(info.data[0]), (c) => c.charCodeAt(0));
  return new DataView(raw.buffer).getBigUint64(64, true);
}

/** SOL and USDC of a wallet. getAccountInfo only: the site's relay serves no balance method. */
export async function solanaBalances(net: Net, owner: string): Promise<{ coin: bigint; usdc6: bigint }> {
  const rpc = rpcFor(net);
  const read = async (a: Address) =>
    (await rpc.getAccountInfo(a, { encoding: "base64", commitment: "confirmed" }).send()).value as Info;
  const [main, usdc] = await Promise.all([read(address(owner)), usdcAccountOf(owner, net.usdcMint).then(read)]);
  return { coin: BigInt(main?.lamports ?? 0n), usdc6: tokenAmount(usdc) };
}
