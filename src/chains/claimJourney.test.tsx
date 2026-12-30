// @vitest-environment happy-dom
// The claim screens of both pools, clicked from "check the theft" to "paid in full", in seconds and with no chain
// (B66, 28 Dec 2026). Real: the screens, the relay calls, the wallet signatures and their checks, the Ethereum
// receive, the error words. Faked, in `world` below: the scanner's verdict, the pool, Circle and the networks.
// The rule every journey ends on: what left the pool is what reached the wallet.
import { act } from "react";
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Keypair } from "@stellar/stellar-sdk";
import { createKeyPairSignerFromPrivateKeyBytes } from "@solana/kit";
import { Buffer } from "node:buffer";
import nacl from "tweetnacl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sep53Message } from "./solana/lib/cctp/addresses";

type Kind = "stellar" | "evm" | "solana";
type Pool = "stellar" | "solana";
type Status = "None" | "PendingTime" | "AwaitingApproval" | "Active" | "Completed";

// The fake browser brings its own AbortController, which Node's event helpers (used by @solana/kit) refuse. Node's own
// goes back before anything loads, because the library keeps the one it finds then.
await vi.hoisted(async () => {
  const { transferableAbortController } = await import("node:util");
  const native = transferableAbortController();
  Object.assign(globalThis, { AbortController: native.constructor, AbortSignal: native.signal.constructor });
});

const world = vi.hoisted(() => ({
  status: "None" as string, entitlement: 0n, streamed: 0n, ready: 0n, dailyLimit: false,
  held: 0n, onItsWay: 0n, arrived: 0n, // left the pool / burned towards home / in the wallet
  wei: 0n, gasPrice: 1_000_000_000n, balanceDown: false, refuseReceive: false,
  verdict: "ready", scanStatus: 200, fileStatus: 200, submitStatus: 200,
  calls: [] as string[], action: "",
  client: {} as Record<string, unknown>,
}));

/** Every move of the fake pool, however the page asked for it. */
const pool = vi.hoisted(() => ({
  start: () => { world.status = "AwaitingApproval"; },
  approve: () => { world.status = "Active"; },
  /** Pays what is ready; returns it. */
  collect: () => {
    const paid = world.ready;
    world.streamed += paid;
    world.ready = 0n;
    if (world.streamed === world.entitlement) world.status = "Completed";
    return paid;
  },
}));

const HASH = "ab".repeat(32);
const RECEIVE_GAS_USED = 300_000n;
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

/** The page's wallet is `world.client`, also for the buttons' actions (they belong to the connected wallet). */
const fakeClient = vi.hoisted(() => async () => {
  const { useActionFor } = await import("../shell/lib/useAction");
  return { useClient: () => world.client, useAction: (fn: () => Promise<unknown>) => useActionFor(world.client.address as string, fn) };
});
vi.mock("./stellar/lib/client", async (real) => ({ ...(await real<object>()), ...(await fakeClient()) }));
vi.mock("./solana/lib/client", async (real) => ({ ...(await real<object>()), ...(await fakeClient()) }));
vi.mock("./stellar/lib/useStaker", () => ({
  useStaker: () => ({ address: world.client.kind === "stellar" ? world.client.address : `C${"A".repeat(55)}`, crossChain: world.client.kind !== "stellar" }),
}));
// The wallet pop-up library: not loadable outside a browser, and never opened here (the wallets below sign).
vi.mock("./shared/stellar-wallet", () => ({ kitNetwork: () => "testnet", useKit: () => {}, connectStellar: async () => "", disconnectStellar: () => {},
  stellarSignTransaction: async (_s: unknown, x: string) => x, stellarSignMessage: async () => new Uint8Array(64) }));
vi.mock("./shared/stellar-sign", () => ({ signStellar: async () => "signed" }));
vi.mock("./stellar/lib/reads", async (real) => {
  const actual = await real<typeof import("./stellar/lib/reads")>();
  return {
    ...actual,
    readActiveClaim: async () => world.status === "None" ? null : { claimIdHex: HASH, data: {
      status: actual.ClaimStatus[world.status as keyof typeof actual.ClaimStatus], entitlement: world.entitlement,
      streamed: world.streamed, stake: 10_000_000n, startsAt: null, approveBy: null } },
    readMoveOn: async () => (world.status === "PendingTime" ? "unlock_pending_claim" : null),
    readCollectable: async () => ({ amount: world.ready, dailyLimit: world.dailyLimit }),
  };
});
vi.mock("./stellar/lib/actions", async (real) => ({ ...(await real<object>()),
  moveClaimOn: async () => (pool.start(), HASH), approveClaim: async () => (pool.approve(), HASH),
  pullClaimPayout: async () => (world.arrived += pool.collect(), HASH) }));

vi.mock("./solana/lib/usePool", async () => {
  const { useMemo } = await import("react");
  return { usePool: (key: number) => ({ pool: useMemo(() => ({ settings: Array(200).fill(60n), key }), [key]), error: false, now: 1_000 }) };
});
vi.mock("./solana/lib/reads", async (real) => ({ ...(await real<object>()),
  readMyStake: async () => ({ staked_at: 0n, time_gate_secs: 60n, amount: 1_000_000n }),
  readMyClaim: async () => world.status === "None" ? null : { address: "claim", data: {
    status: world.status, entitlement: world.entitlement, streamed: world.streamed, stake: 1_000_000n, tier: 0,
    cooldown_ends: 0n, vesting_ends: 1n, approve_deadline: 2_000n, tx_hash: Buffer.from(HASH, "hex") } },
  vested: () => world.streamed + world.ready }));
vi.mock("./solana/lib/actions", async (real) => ({ ...(await real<object>()),
  unlockPendingClaim: async () => (pool.start(), HASH), approveClaim: async () => (pool.approve(), HASH),
  collectClaim: async () => (world.arrived += pool.collect(), HASH) }));
vi.mock("./solana/lib/cctp/burn", async (real) => ({ ...(await real<object>()),
  receiveOnStellar: async () => (land(), HASH) }));

/** Circle's last step: what was on its way is in the wallet. */
function land() {
  world.arrived += world.onItsWay;
  world.onItsWay = 0n;
}

// --- the fake servers and networks ------------------------------------------------------------------

function rpc(method: string): unknown {
  if (method === "getAccountInfo") { // Solana: Circle's own "already received" mark, so nothing is left to sign
    land();
    return { context: { slot: 1 }, value: { data: ["", "base64"], executable: false, lamports: 1, owner: "11111111111111111111111111111111", space: 0 } };
  }
  if (method === "eth_getBalance") return `0x${world.wei.toString(16)}`;
  if (method === "eth_chainId") return "0xaa36a7";
  if (method === "eth_maxPriorityFeePerGas") return "0x0";
  if (method === "eth_gasPrice") return `0x${world.gasPrice.toString(16)}`;
  if (method === "eth_getBlockByNumber") return { number: "0x1", timestamp: "0x1", gasLimit: "0x1", gasUsed: "0x0", transactions: [], baseFeePerGas: `0x${world.gasPrice.toString(16)}` };
  if (method === "eth_call") return `0x${"0".repeat(64)}`; // usedNonces: not received yet
  if (method === "eth_getTransactionReceipt") return { status: "0x1", transactionHash: `0x${HASH}`, blockHash: `0x${HASH}`, blockNumber: "0x1",
    transactionIndex: "0x0", cumulativeGasUsed: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: [], logsBloom: "0x", type: "0x2", contractAddress: null };
  throw new Error(`the test has no answer for ${method}`);
}

function server(path: string, body: Record<string, unknown>): [number, unknown] {
  if (path.endsWith("/claim/check")) return [world.scanStatus, { outcome: world.verdict, detail: "SCAN_FAILED",
    results: (body.entries as { chain: string; tx_hash: string }[]).map((e) => ({ ...e, code: null, status: world.verdict === "ready" ? "accepted" : "not_accepted" })) }];
  if (path.endsWith("/claim")) {
    if (world.fileStatus === 200) world.status = "PendingTime";
    return [world.fileStatus, { detail: "INTERNAL_X9", claim_id_hex: HASH, tx_signature: HASH, entitlement_usdc: 5_000_000, tier: "B" }];
  }
  if (path.endsWith("/relay/crank")) return (pool.start(), [200, { tx_hash: HASH, tx_signature: HASH }]);
  if (path.endsWith("/relay/prepare")) {
    world.action = String(body.action);
    return [200, { id: "1", payload: HASH, digest: HASH, message: HASH }];
  }
  if (path.endsWith("/relay/submit")) {
    if (world.submitStatus !== 200) return [world.submitStatus, { detail: "CctpBadSignature" }];
    if (world.action === "approve_claim") pool.approve();
    if (world.action === "claim_home") world.onItsWay += pool.collect();
    if (world.action === "claim_stream") world.held += pool.collect();
    if (world.action === "send_home") { world.onItsWay += world.held; world.held = 0n; }
    return [200, { tx_hash: HASH, tx_signature: HASH, home_tx: HASH }];
  }
  if (path.endsWith("/relay/home")) return [200, { status: "ready", message: `0x${"11".repeat(300)}`, attestation: "0x22",
    destination_domain: { evm: 0, solana: 5, stellar: 27 }[world.client.kind as Kind] }];
  throw new Error(`the test has no answer for ${path}`);
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  const body = JSON.parse(input instanceof Request ? await input.text() : String(init?.body ?? "{}"));
  if (body.jsonrpc) {
    if (world.balanceDown) return new Response("down", { status: 400 });
    return Response.json({ jsonrpc: "2.0", id: body.id, result: rpc(body.method) });
  }
  world.calls.push(`${url.replace(/^.*?(\/relay|\/claim)/, "$1")}${body.action ? `:${body.action}` : ""}`);
  const [status, answer] = server(url, body);
  return Response.json(answer, { status });
}

// --- wallets that really sign -----------------------------------------------------------------------

const bytesOf = (m: string | Uint8Array) => (typeof m === "string" ? new TextEncoder().encode(m) : m);

async function wallet(kind: Kind) {
  const base = { kind, walletName: "Test", connecting: false };
  if (kind === "evm") return { ...base, address: `0x${"5a".repeat(20)}`, signMessage: async () => "33".repeat(65),
    evmRequest: async (method: string) => {
      expect(method).toBe("eth_sendTransaction");
      if (world.refuseReceive) throw new Error("User rejected the request.");
      const fee = RECEIVE_GAS_USED * world.gasPrice;
      if (world.wei < fee) throw new Error("insufficient funds for gas * price + value");
      world.wei -= fee;
      land();
      return `0x${HASH}`;
    } };
  if (kind === "stellar") {
    const k = Keypair.random();
    return { ...base, address: k.publicKey(), stellarSign: async (x: string) => x,
      signMessage: async (m: string | Uint8Array) => hex(k.sign(Buffer.from(typeof m === "string" && m.length === 64 ? await sep53Message(m) : bytesOf(m)))) };
  }
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const { address } = await createKeyPairSignerFromPrivateKeyBytes(seed);
  return { ...base, address, signMessage: async (m: string | Uint8Array) => hex(nacl.sign.detached(Uint8Array.from(bytesOf(m)), nacl.sign.keyPair.fromSeed(seed).secretKey)) };
}

// --- using the page ---------------------------------------------------------------------------------

let root: Root | null = null;
const page = () => document.body.textContent ?? "";
const button = (label: string | RegExp) => [...document.querySelectorAll("button")].find((b) =>
  typeof label === "string" ? b.textContent === label : label.test(b.textContent ?? ""));
/** Waits for something on the page. A plain loop, so a wait that gives up leaves nothing running into the next test. */
async function until(what: () => unknown) {
  const deadline = Date.now() + 3000;
  while (!what() && Date.now() < deadline) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  expect(what(), page()).toBeTruthy();
}

async function open(which: Pool, panel: "ClaimsPanel" | "ClaimFilePanel" | "Unfinished") {
  await act(async () => root?.unmount());
  document.body.innerHTML = "<div></div>";
  const mod = (panel === "Unfinished"
    ? which === "stellar" ? await import("./stellar/components/Unfinished") : await import("./solana/components/Unfinished")
    : panel === "ClaimsPanel"
    ? which === "stellar" ? await import("./stellar/components/ClaimsPanel") : await import("./solana/components/ClaimsPanel")
    : which === "stellar" ? await import("./stellar/components/ClaimFilePanel") : await import("./solana/components/ClaimFilePanel")) as Record<string, ComponentType>;
  const Panel = mod[panel];
  root = createRoot(document.body.firstElementChild as HTMLElement);
  await act(async () => root!.render(<Panel />));
}

async function press(label: string | RegExp) {
  await until(() => button(label) && !button(label)!.disabled);
  await act(async () => button(label)!.click());
}

async function typeTheft() {
  await until(() => !page().includes("Connect the wallet you staked with"));
  const input = document.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, HASH);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** One payout becomes ready, the page sees it, the user collects. */
async function collect(which: Pool, amount: bigint) {
  world.ready = amount;
  await open(which, "ClaimsPanel");
  await press(/^Collect .*USDC$/);
}

const settled = () => until(() => !button("Sending...") && !/Signature \d of \d|Waiting for Circle/.test(page()));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(world, { status: "None" satisfies Status, entitlement: 5_000_000n, streamed: 0n, ready: 0n, dailyLimit: false,
    gasPrice: 1_000_000_000n, held: 0n, onItsWay: 0n, arrived: 0n, wei: 10n ** 18n, balanceDown: false, refuseReceive: false, verdict: "ready", scanStatus: 200,
    fileStatus: 200, submitStatus: 200, calls: [], action: "" });
  vi.stubGlobal("fetch", fakeFetch);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

const POOLS: Pool[] = ["stellar", "solana"];
const EVERYONE = POOLS.flatMap((p) => (["stellar", "evm", "solana"] as Kind[]).map((k) => [p, k] as const));

describe.each(EVERYONE)("%s pool, %s wallet", (which, kind) => {
  beforeEach(async () => { world.client = await wallet(kind); });

  it("goes from the theft check to paid in full, and every cent arrives", async () => {
    await open(which, "ClaimFilePanel");
    await typeTheft();
    await press("Check transactions");
    await press("File claim");
    await until(() => /Filed (and submitted )?on-chain/.test(page()));

    await open(which, "ClaimsPanel");
    await press("Start the claim");
    await press("Approve claim");
    await until(() => world.status === "Active");
    for (const part of [2_000_000n, 1_000_000n, 2_000_000n]) {
      const before = world.arrived;
      await collect(which, part);
      await until(() => world.arrived === before + part);
      await settled();
    }
    await until(() => page().includes("Paid in full"));
    expect([world.streamed, world.arrived, world.held, world.onItsWay]).toEqual([5_000_000n, 5_000_000n, 0n, 0n]);
  }, 20_000);
});

describe.each(POOLS)("%s pool, an Ethereum wallet short of ETH", (which) => {
  beforeEach(async () => {
    world.client = await wallet("evm");
    world.status = "Active";
  });

  it("is stopped before the money leaves the pool, and told what to add and where", async () => {
    world.wei = 1000n;
    await collect(which, 1_000_000n);
    await until(() => page().includes("Your wallet needs about"));
    expect(page()).toMatch(/needs about 0\.000\d+ ETH .*Nothing was sent\. Add ETH to 0x5a/);
    expect(world.streamed).toBe(0n);
    expect(world.calls).toEqual([]);
  });

  it("never strands a payout, however often it collects (28 Dec: 15 collects on ETH for 3)", async () => {
    world.wei = RECEIVE_GAS_USED * world.gasPrice * 3n;
    for (let i = 0; i < 5; i++) {
      const before = world.arrived;
      await collect(which, 100_000n);
      await until(() => page().includes("needs about") || world.arrived > before);
      await settled();
      expect([world.held, world.onItsWay]).toEqual([0n, 0n]);
      expect(world.arrived).toBe(world.streamed);
    }
    expect(world.arrived).toBeGreaterThan(0n);
    expect(world.arrived).toBeLessThan(500_000n);
    world.wei = 10n ** 18n; // ETH added: it goes on
    const before = world.arrived;
    await collect(which, 100_000n);
    await until(() => world.arrived === before + 100_000n);
  }, 20_000);

  it("can finish a payout later when it refused the last signature (review F9)", async () => {
    world.refuseReceive = true;
    await collect(which, 1_000_000n);
    await until(() => world.onItsWay === 1_000_000n && document.querySelector(".tx-status.error"));
    await open(which, "Unfinished"); // a reload
    world.refuseReceive = false;
    await press("Receive my USDC");
    await until(() => world.arrived === 1_000_000n);
    await until(() => page() === "Done. Your USDC is in your wallet."); // the box is gone, and it says so (30 Dec)
  }, 20_000);

  it("asks for at least what it checks for, never a rounded-down amount (review F4)", async () => {
    world.wei = 0n;
    world.gasPrice = 1_234_567_891n;
    await collect(which, 1_000_000n);
    await until(() => page().includes("needs about"));
    world.wei = BigInt(Math.round(Number(/needs about ([\d.]+) ETH/.exec(page())![1]) * 1e18));
    await collect(which, 1_000_000n);
    await until(() => world.arrived === 1_000_000n);
  }, 20_000);

  it("is not stopped when its balance can't be read", async () => {
    const { needEthToReceive } = await import("./shared/evm-cctp");
    const { EVM_NET } = await import("./stellar/lib/crosschain");
    world.wei = 0n;
    world.balanceDown = true;
    await expect(needEthToReceive(EVM_NET, String(world.client.address))).resolves.toBeUndefined();
  }, 20_000);
});

describe.each(POOLS)("%s pool, when something says no", (which) => {
  beforeEach(async () => { world.client = await wallet("evm"); });

  it.each([
    ["none_accepted", "None of these was accepted as a theft"],
    ["held", "This one needs a person to check it"],
    ["try_later", "couldn't be checked right now"],
    ["incoherent", "don't look like one theft"],
    ["refused", "This claim can't be filed."],
  ])("scanner says %s: plain words, nothing to file", async (verdict, words) => {
    world.verdict = verdict;
    await open(which, "ClaimFilePanel");
    await typeTheft();
    await press("Check transactions");
    await until(() => page().includes(words));
    expect(button(/^File claim/)).toBeUndefined();
    expect(world.status).toBe("None");
  });

  it("the scan itself fails: no raw code on the page", async () => {
    world.scanStatus = 502;
    await open(which, "ClaimFilePanel");
    await typeTheft();
    await press("Check transactions");
    await until(() => document.querySelector(".tx-status.error"));
    expect(page()).not.toContain("SCAN_FAILED");
    expect(button(/^File claim/)).toBeUndefined();
  });

  it("filing gets no clear answer: the user is told to look before trying again", async () => {
    world.fileStatus = 500;
    await open(which, "ClaimFilePanel");
    await typeTheft();
    await press("Check transactions");
    await press("File claim");
    await until(() => page().includes("to see whether it was filed before you try again"));
    expect(page()).not.toContain("INTERNAL_X9");
  });

  it("the server refuses a collect: nothing moves, no raw code", async () => {
    Object.assign(world, { status: "Active", submitStatus: 422 });
    await collect(which, 1_000_000n);
    await until(() => document.querySelector(".tx-status.error"));
    expect(page()).not.toContain("CctpBadSignature");
    expect([world.streamed, world.arrived]).toEqual([0n, 0n]);
  });

  it("nothing to collect yet: says so, and the button is off", async () => {
    world.status = "Active";
    await open(which, "ClaimsPanel");
    await until(() => page().includes("Nothing new to collect yet"));
    expect(button("Collect payout")!.disabled).toBe(true);
  });
});

it("Stellar pool at its daily limit: says so", async () => {
  world.client = await wallet("stellar");
  Object.assign(world, { status: "Active", dailyLimit: true });
  await open("stellar", "ClaimsPanel");
  await until(() => page().includes("The pool has paid its limit for today"));
});
