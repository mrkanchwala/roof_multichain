// @vitest-environment happy-dom
// Quick stake in the Stake tab, on a real browser database: what the user sees and what stays saved (B66 review F3, F10).
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

await vi.hoisted(async () => { // Node's own AbortController, before @solana/kit loads (see claimJourney.test.tsx)
  const { transferableAbortController } = await import("node:util");
  const native = transferableAbortController();
  Object.assign(globalThis, { AbortController: native.constructor, AbortSignal: native.signal.constructor });
});
vi.mock("./screens/PhoneWallets", () => ({ PhoneWallets: () => null, phoneWalletsShown: () => false }));
vi.mock("./keys", () => import("../../keys/testkit"));
vi.mock("../../chains/otherStake", () => ({ otherPoolWithStake: async () => null }));

const purse = vi.hoisted(() => vi.fn());
vi.mock("./fund/purse", () => ({ purse }));
vi.mock("./flow", async (real) => {
  const flow = await real<typeof import("./flow")>();
  return { ...flow, fund: vi.fn(flow.fund) };
});

import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import type { LocalWallet } from "../../chains/shared/local-wallet";
import { shortAddr } from "../components/StakeSteps";
import { fill, Q, T } from "./hq";
import { walletNote } from "./link";
import type { StakeSeen } from "./open";
import type { Payer, QuickPool } from "./pool";
import { QuickStake } from "./QuickStake";
import { IMPORTED } from "../../keys/protocol";
import { addressOf } from "../../keys/sign";
import * as vault from "../../keys/vault";
import { ed25519Secret, newWords } from "../../keys/words";
import { onOpenWalletList } from "../wallet/openList";
import type { Ask } from "../wallet/openList";

/** A wallet app holding these words. */
const walletFromWords = async (_: "solana", words: string) => {
  const { Keypair } = await import("@stellar/stellar-sdk");
  const pair = Keypair.fromRawEd25519Seed(Buffer.from(ed25519Secret("solana", words)));
  return { kind: "solana", address: await addressOf("solana", words),
    signMessage: async (m: Uint8Array) => Buffer.from(pair.sign(Buffer.from(m))).toString("hex") } as LocalWallet;
};
const as = (w: LocalWallet, address = w.address) => ({ kind: "solana", address, name: "Phantom", adopt: () => {},
  signMessage: (m: string) => w.signMessage(new TextEncoder().encode(m)) }) as unknown as Payer;
const pool = (payer: Payer, more: Partial<QuickPool> = {}) => ({ id: "solana", net: { stellar: { passphrase: "x" } },
  usePayer: () => payer, toSend: async (_: unknown, n: bigint) => n, bounds: async () => ({ min6: 1n, max6: 2n, gateDays: 90 }), friendly: (e: Error) => ({ message: e.message }), ...more }) as unknown as QuickPool;

let root: Root;
const page = () => document.body.textContent ?? "";
async function until(what: () => unknown) {
  const deadline = Date.now() + 3000;
  while (!what() && Date.now() < deadline) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  expect(what(), page()).toBeTruthy();
}
const show = (p: QuickPool, first = "", stake: StakeSeen = "there", covered: number | null = null, onCovered: () => void = () => undefined) => act(async () => root.render(<QuickStake pool={p} back={null} first={first} pressed={!!first} own={<b>the pool's step</b>} stake={stake} covered={covered} onCovered={onCovered} />));
const press = (label: string) => act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === label)!.click());

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await new Promise((ok) => (indexedDB.deleteDatabase("roof-quickstake").onsuccess = ok));
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild as HTMLElement);
});
afterEach(() => act(async () => root.unmount()));

describe("the saved words", () => {
  const words = newWords();
  const staked = async () => {
    const own = await walletFromWords("solana", words);
    await vault.moveIn({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "1", stage: "added", backedUp: false, updatedAt: 1 }, words); // from before the check of the address
    return own;
  };
  /** The page with the wallet made here open, then what the user's app does once Connect is pressed. */
  const connected = async (own: LocalWallet) => {
    const asks: Ask[] = [];
    const off = onOpenWalletList((a) => asks.push(a));
    await show(pool({ ...as(own), name: LOCAL_NAME }));
    await until(() => page().includes(T.guide.save));
    await press(T.save.button);
    off();
    expect(asks).toMatchObject([{ kind: "solana", only: own.address }]);
    return asks[0];
  };
  const kept = (own: LocalWallet) => vault.readWords("solana", own.address);

  it("the right wallet: one press, one signature, and the words go", async () => {
    const own = await staked();
    const ask = await connected(own);
    await act(async () => ask.heard({ type: "asked" }));
    expect(page()).toContain(T.save.waiting);
    await act(async () => ask.heard({ type: "got", address: own.address }));
    expect(await kept(own)).toBe(words); // connecting alone deletes nothing
    await show(pool(as(own)));
    await until(() => page().includes(T.save.done));
    expect(await kept(own)).toBeNull();
  });
  it("another wallet: stays on the step, says so, and the next try works", async () => {
    const own = await staked();
    const ask = await connected(own);
    await act(async () => ask.heard({ type: "got", address: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU" }));
    expect(page()).toContain(fill(T.save.wrong, { address: shortAddr(own.address) }));
    expect(page()).toContain("2 approvals left");
    expect(await kept(own)).toBe(words);
    const again: Ask[] = [];
    const off = onOpenWalletList((a) => again.push(a));
    await press(T.save.again);
    off();
    await act(async () => ask.heard({ type: "refused" })); // the first ask, answering late
    expect(page()).not.toContain(T.save.refused);
    expect(again).toHaveLength(1);
  });
  it("refused, or no answer: says so, offers the button again, and a late yes still counts", async () => {
    const own = await staked();
    Q.save.answer_secs = 0.02;
    const ask = await connected(own);
    await act(async () => ask.heard({ type: "refused" }));
    expect(page()).toContain(T.save.refused);
    await act(async () => ask.heard({ type: "asked" }));
    await until(() => page().includes(T.save.silent));
    expect(page()).toContain(T.save.again);
    await act(async () => ask.heard({ type: "got", address: own.address }));
    await show(pool(as(own)));
    await until(() => page().includes(T.save.done));
    Q.save.answer_secs = 30;
  });
  it("stay when an app only shows the address or refuses to sign, and say why", async () => {
    const own = await staked();
    const watcher = await walletFromWords("solana", newWords());
    await show(pool(as(watcher, own.address)));
    await until(() => page().includes("1 approval left"));
    await press(T.save.sign_button);
    await until(() => page().includes(T.errors.KEY_NOT_HELD));
    const refuses = { ...as(own), signMessage: async () => { throw new Error("no"); } } as unknown as Payer;
    await show(pool(refuses, { friendly: () => ({ message: "", cancelled: true }) }));
    await press(T.save.again);
    await until(() => page().includes(T.save.refused));
    expect(await kept(own)).toBe(words);
  });
});

it("a pool that can't be read says so and is asked again by itself", async () => {
  Q.start.poll_secs = 0.02;
  let down = true;
  const bounds = vi.fn(async () => {
    if (down) throw new Error("down");
    return { min6: 5_000_000n, max6: 100_000_000n, gateDays: 90 };
  });
  const p = pool({ kind: null, address: null, name: "" } as unknown as Payer, { bounds });
  await show(p);
  await until(() => page().includes(T.start.no_pool));
  down = false;
  await until(() => page().includes("5–100 USDC"));
  expect(page()).not.toContain(T.start.no_pool);
});

it("never an empty box: waits aloud for the key page, and after a failure Try again goes on", async () => {
  const keys = await import("./keys");
  let fail: (e: Error) => void = () => undefined;
  const asked = vi.spyOn(keys, "open").mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
  purse.mockResolvedValue({ usdc6: 0n, coin: 0n, coinNeeded: 1n, fee: 1n });
  await show(pool({ kind: "solana", address: "PAYER", name: "Phantom" } as unknown as Payer), "2", "none");
  expect(page()).toContain(T.work.opening);
  await act(async () => fail(new Error("KEYS_DOWN")));
  expect(page()).toContain(T.errors.KEYS_DOWN);
  expect(document.querySelector("input")).toBeNull(); // nothing may start while a kept wallet could be missed
  await press(T.work.retry);
  await until(() => document.querySelector("input"));
  expect(asked).toHaveBeenCalledTimes(2);
  asked.mockRestore();
});
it("a pressed Stake goes on by itself, once, with the amount just typed", async () => {
  const own = await walletFromWords("solana", newWords());
  await vault.keep({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "1000000" }, newWords());
  await vault.markImported("solana", own.address);
  const canAdd = vi.fn(async () => true);
  purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n });
  await show(pool(as(own, "PAYER"), { canAdd, toSend: async () => 20_000_000n, bounds: async () => ({ min6: 5_000_000n, max6: 100_000_000n, gateDays: 90 }) }), "20", "none");
  await until(() => page().includes(T.fund.title));
  expect((await vault.kept("solana"))?.amount6).toBe("20000000");
  expect(canAdd).toHaveBeenCalledTimes(1);
});

it("right after staking, a network that still says 'no stake' never brings the empty form back", async () => {
  const words = newWords();
  const own = await walletFromWords("solana", words);
  await vault.moveIn({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "1", stage: "funded", backedUp: false, updatedAt: 1 }, words); // from before the check of the address
  const p = pool({ ...as(own), name: LOCAL_NAME }, { native: "solana", isStaked: async () => true, addCovered: async () => true });
  await show(p, "", "none");
  await until(() => page().includes(T.start.reading));
  expect(page()).not.toContain("✓"); // not known yet
  expect(page()).not.toContain("the pool's step");
  await show(p, "", "there");
  await until(() => page().includes("the pool's step"));
  await show(p, "", "none"); // withdrawn later: the pool's own form again
  await until(() => page().includes("the pool's step"));
});
describe("the stake is in, but the wallet that paid couldn't be covered (30 Dec)", () => {
  const open = async (addCovered: QuickPool["addCovered"]) => {
    const words = newWords();
    const own = await walletFromWords("solana", words);
    await vault.keep({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "1" }, words);
    await vault.markImported("solana", own.address);
    await vault.update("solana", own.address, { stage: "funded" });
    return pool({ ...as(own), name: LOCAL_NAME }, { native: "solana", isStaked: async () => true, addCovered });
  };
  const said = fill(T.cover.failed, { address: shortAddr("PAYER") });

  it("says so with the reason, and one press covers it", async () => {
    const addCovered = vi.fn(async () => true).mockRejectedValueOnce(new Error("KEYS_REFUSED"));
    const recount = vi.fn();
    await show(await open(addCovered), "", "there", 0, recount);
    await until(() => page().includes(said));
    expect(page()).toContain(T.errors.KEYS_REFUSED);
    expect(page()).toContain("the pool's step"); // never looks like a failed stake
    expect(recount).not.toHaveBeenCalled();
    await press(T.cover.failed_again);
    await until(() => !page().includes(said));
    expect(recount).toHaveBeenCalledTimes(1); // or step 2 still says 0/3 until a reload
    expect((await vault.kept("solana"))?.stage).toBe("added");
  });
  it("covered by hand instead: the warning goes by itself", async () => {
    const p = await open(vi.fn(async () => true).mockRejectedValueOnce(new Error("down")));
    await show(p, "", "there", 0);
    await until(() => page().includes(said));
    await show(p, "", "there", 1);
    await until(() => !page().includes(said));
  });
  it("another wallet that covers more is connected: nothing runs, and the page never switches back by itself", async () => {
    const addCovered = vi.fn(async () => { throw new Error("down"); });
    const adopt = vi.fn();
    const p = await open(addCovered);
    let payer = { ...p.usePayer(), adopt } as Payer;
    p.usePayer = () => payer;
    await show(p, "", "there", 0);
    await until(() => page().includes(said));
    const [adds, adopted] = [addCovered.mock.calls.length, adopt.mock.calls.length];
    payer = { ...payer, address: "ANOTHER", name: "Phantom" } as Payer;
    await show(p, "", "there", 2);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(addCovered).toHaveBeenCalledTimes(adds);
    expect(adopt).toHaveBeenCalledTimes(adopted);
  });
  it("another tab was busy, then another wallet is connected: the reason and the retry stay", async () => {
    const p = await open(vi.fn(async () => true));
    const own = p.usePayer().address!;
    await vault.update("solana", own, { stage: "staked" });
    let payer = as({ address: "PAYER" } as LocalWallet);
    p.usePayer = () => payer;
    Object.defineProperty(navigator, "locks", { configurable: true, value: { request: async (_: string, __: unknown, job: (l: null) => unknown) => job(null) } });
    try {
      await show(p, "", "none");
      await until(() => page().includes(T.errors.OTHER_TAB));
      payer = as({ address: "ANOTHER" } as LocalWallet);
      await show(p, "", "none");
      expect(page()).toContain(T.errors.OTHER_TAB);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
    }
  });
});
it("a refusal for one wallet isn't shown to the next one, and nothing starts by itself for it", async () => {
  purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n, fee: 1n });
  const canAdd = vi.fn(async () => false);
  const more = { canAdd, bounds: async () => ({ min6: 5_000_000n, max6: 100_000_000n, gateDays: 90 }) };
  const by = (address: string) => pool({ kind: "solana", address, name: "Phantom" } as unknown as Payer, more);
  await show(by("PAYER"), "20", "none");
  await until(() => page().includes(T.start.taken));
  await show(by("OTHER"), "20", "none");
  await until(() => !page().includes(T.start.taken));
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(canAdd).toHaveBeenCalledTimes(1);
});
it("another wallet while the last payout wallet isn't saved: says why it comes first, and names both wallets", async () => {
  const words = newWords();
  const own = await walletFromWords("solana", words);
  const payer = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
  await vault.moveIn({ pool: "solana", kind: "solana", address: own.address, covered: payer, amount6: "1", stage: "added", backedUp: false, updatedAt: 1 }, words); // from before the check of the address
  await show(pool(as(own, "ANOTHER")), "", "none");
  await until(() => page().includes(T.back.first));
  expect(page()).toContain(fill(T.back.why, { payer: shortAddr(payer) }));
  expect(page()).toContain(shortAddr(own.address));
  await show(pool({ kind: null, address: null, name: null } as unknown as Payer), "", "none");
  expect(page()).not.toContain(T.back.first); // nobody connected: just the way back
  expect(page()).toContain(T.back.button);
});
it("a start that failed waits for the user: it never tries again by itself", async () => {
  const canAdd = vi.fn(async () => false);
  purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n, fee: 1n });
  await show(pool({ kind: "solana", address: "PAYER", name: "Phantom" } as unknown as Payer, { canAdd, bounds: async () => ({ min6: 5_000_000n, max6: 100_000_000n, gateDays: 90 }) }), "20", "none");
  await until(() => page().includes(T.start.taken));
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(canAdd).toHaveBeenCalledTimes(1);
  expect(document.querySelector("input")?.value).toBe("20");
});

describe("the payout wallet goes into the user's app before any money moves", () => {
  const START = { bounds: async () => ({ min6: 5_000_000n, max6: 100_000_000n, gateDays: 90 }), canAdd: async () => true, toSend: async () => 20_000_000n };
  const payer = (more: object = {}) => ({ kind: "solana", address: "PAYER", name: "Phantom", adopt: () => {}, ...more }) as unknown as Payer;
  const checked = async (own: LocalWallet) => { // the key page's box found the right address and says so
    await vault.markImported("solana", own.address);
    const frame = document.querySelector<HTMLIFrameElement>(".quick-check")!;
    await act(async () => { window.dispatchEvent(new MessageEvent("message", { origin: __KEYS__.url, source: frame.contentWindow, data: IMPORTED })); });
  };
  const keep = async (stage?: "funding" | "funded" | "staked" | "added") => {
    const words = newWords();
    const own = await walletFromWords("solana", words);
    await vault.keep({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "20000000" }, words);
    if (stage) { await vault.markImported("solana", own.address); await vault.update("solana", own.address, { stage }); }
    return own;
  };

  it("Stake leads to the import, no Send and no address on screen; the right address leads to Send", async () => {
    purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n });
    await show(pool(payer(), START), "20", "none");
    await until(() => page().includes(T.import.title));
    expect(page()).toContain("the end of its Solana address"); // an app with one wallet on many chains shows several
    const { address } = (await vault.kept("solana"))!;
    expect(page()).not.toContain("Send from");
    expect(page()).not.toMatch(new RegExp(`${address.slice(-4)}|${address.slice(0, 4)}`));
    await checked({ address } as LocalWallet);
    await until(() => page().includes(T.fund.title));
    expect(page()).not.toMatch(/switch/i); // only a send from the wrong account says so (other-account.test.ts)
    expect(page()).toContain("Send from PAYER");
  });
  it("nobody connected: the Stake button stays, greyed out", async () => {
    await show(pool({ kind: null, address: null, name: null } as unknown as Payer, START), "", "none");
    await until(() => page().includes(T.guide.connect));
    expect(document.querySelector<HTMLButtonElement>(".primary-action")).toMatchObject({ textContent: T.start.stake, disabled: true });
  });
  it("the bridge fee counts before anything is made: 20 of 20 USDC is not enough for a stake that sends 20.002", async () => {
    purse.mockResolvedValue({ usdc6: 20_000_000n, coin: 10n ** 12n, coinNeeded: 1n });
    const canAdd = vi.fn(async () => true);
    await show(pool(payer(), { ...START, canAdd, toSend: async () => 20_002_000n }), "20", "none");
    await until(() => page().includes("You need 20.002 USDC (bridge fee included)"));
    expect(document.querySelector<HTMLButtonElement>(".primary-action")!.disabled).toBe(true);
    expect([canAdd.mock.calls.length, await vault.kept("solana")]).toEqual([0, null]);
    purse.mockResolvedValue({ usdc6: 20_002_000n, coin: 10n ** 12n, coinNeeded: 1n }); // the fee was added: goes on by itself
    await until(() => page().includes(T.import.title));
  });
  it("a bridge fee that can't be read stops the start aloud", async () => {
    purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n });
    await show(pool(payer(), { ...START, toSend: async () => { throw new Error("down"); } }), "20", "none");
    await until(() => page().includes(T.fund.no_fee));
    expect(document.querySelector<HTMLButtonElement>(".primary-action")!.disabled).toBe(true);
  });
  it("says 'approve' only while the wallet is asking", async () => {
    purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n });
    const own = await keep();
    await vault.markImported("solana", own.address);
    const { fund } = await import("./flow");
    let step: () => void = () => undefined;
    const wait = () => new Promise<void>((ok) => { step = ok; });
    let answer: () => void = () => undefined;
    vi.mocked(fund).mockImplementationOnce(async (_p, from, k) => {
      await wait();
      await from.solanaSignTransaction(new Uint8Array());
      await wait();
      return k;
    });
    const p = payer({ solanaSignTransaction: () => new Promise<Uint8Array>((ok) => { answer = () => ok(new Uint8Array()); }) });
    await show(pool(p, START), "", "none");
    await until(() => page().includes("Send from PAYER"));
    await press("Send from PAYER");
    await until(() => page().includes(T.fund.checking));
    expect(page()).not.toMatch(/approve in/i);
    await act(async () => step());
    await until(() => page().includes(T.fund.busy));
    expect(page()).toContain(T.guide.approve);
    await act(async () => answer());
    await until(() => page().includes(T.fund.sending));
    expect(page()).toContain(T.guide.wait);
    expect(page()).not.toMatch(/approve in/i);
    await act(async () => step());
  });
  it("a failed send says so and keeps Back", async () => {
    purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n });
    const own = await keep();
    await vault.markImported("solana", own.address);
    await show(pool(payer(), START), "", "none");
    await until(() => page().includes("Send from PAYER"));
    await press("Send from PAYER");
    await until(() => document.querySelector(".step-warn-box") && !document.querySelector(".step-link:disabled")); // Back unlocks right after the message
    await press(T.close);
    await until(() => document.querySelector("input"));
  });
  it("the box takes the height its frame says, within limits, and from the key page only", async () => {
    await keep();
    await show(pool(payer(), START), "", "none");
    await until(() => document.querySelector(".quick-check"));
    const frame = document.querySelector<HTMLIFrameElement>(".quick-check")!;
    const say = (height: unknown, origin = __KEYS__.url) => act(async () => { window.dispatchEvent(new MessageEvent("message", { origin, source: frame.contentWindow, data: { height } })); });
    await say(130.2);
    expect(frame.style.height).toBe("131px");
    await say(99, "https://evil.example");
    await say("50px");
    expect(frame.style.height).toBe("131px");
    await say(99_999);
    expect(frame.style.height).toBe("260px");
  });
  it("while the stake runs: how long it takes, longer from another chain", async () => {
    await keep("funded");
    const never = { isStaked: () => new Promise<boolean>(() => {}) };
    await show(pool(payer(), { ...START, ...never, native: "solana" }), "", "none");
    await until(() => page().includes(T.work.wait));
    await show(pool(payer(), { ...START, ...never, native: "stellar" }), "", "none");
    await until(() => page().includes(T.work.wait_bridge));
  });
  it("a message from anywhere else changes nothing", async () => {
    await keep();
    await show(pool(payer(), START), "", "none");
    await until(() => page().includes(T.import.title));
    await act(async () => { window.dispatchEvent(new MessageEvent("message", { origin: "https://evil.example", data: IMPORTED })); });
    expect(page()).toContain(T.import.title);
  });
  it("coming back from the wallet app after a reload: the import again, not an empty form", async () => {
    await keep();
    await show(pool(payer(), START), "", "none");
    await until(() => page().includes(T.import.title));
    expect(walletNote("solana")?.say).toBe("quiet");
    await press(T.close);
    await until(() => document.querySelector("input"));
    expect(walletNote("solana")).toBeNull();
  });
  it("after staking nothing is left to save: no Save card, one line on what the payout wallet is for", async () => {
    const own = await keep("funded");
    const p = pool({ ...as(own), name: LOCAL_NAME }, { native: "solana", isStaked: async () => true, addCovered: async () => true });
    await show(p, "", "there");
    await until(() => page().includes(fill(T.import.later, { address: shortAddr(own.address) })));
    expect(page()).toContain("the pool's step");
    expect(page()).not.toContain(T.backup.title);
    expect(await vault.readWords("solana", own.address)).toBeTruthy(); // still signs for wallets 2 and 3 in this visit
  });
  it("staked but not covered yet: the next visit tries once more, and never says 'save your last wallet first'", async () => {
    const own = await keep("staked");
    const addCovered = vi.fn(async () => false);
    await show(pool(payer(), { ...START, addCovered }), "", "none");
    await until(() => addCovered.mock.calls.length);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(addCovered).toHaveBeenCalledTimes(1);
    expect(page()).not.toContain(T.back.first);
    expect(page()).not.toContain(T.start.reading);
    expect((await vault.kept("solana"))?.address).toBe(own.address);
  });
  it("covered, next visit: our copy is gone and a new stake may start", async () => {
    const own = await keep("added");
    await show(pool(payer(), START), "", "none");
    await until(() => document.querySelector("input"));
    expect(await vault.readWords("solana", own.address)).toBeNull();
    expect(walletNote("solana")).toBeNull();
  });
});
