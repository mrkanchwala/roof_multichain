// @vitest-environment happy-dom
// Quick stake in the Stake tab, on a real browser database: what the user sees and what stays saved (B66 review F3, F10).
import "fake-indexeddb/auto";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

await vi.hoisted(async () => { // Node's own AbortController, before @solana/kit loads (see claimJourney.test.tsx)
  const { transferableAbortController } = await import("node:util");
  const native = transferableAbortController();
  Object.assign(globalThis, { AbortController: native.constructor, AbortSignal: native.signal.constructor });
});
vi.mock("./screens/PhoneWallets", () => ({ PhoneWallets: ({ children }: { children: ReactNode }) => children }));

const purse = vi.hoisted(() => vi.fn());
vi.mock("./flow", async (real) => ({ ...(await real<object>()), purse }));

import type { ChainAdapter } from "../../chains/types";
import type { EvmNet } from "../../chains/shared/evm-cctp";
import { LOCAL_NAME } from "../../chains/shared/local-wallet";
import type { LocalWallet } from "../../chains/shared/local-wallet";
import { Q, T } from "./hq";
import type { StakeSeen } from "./open";
import type { Payer, QuickPool } from "./pool";
import { walletFromWords } from "./signer";
import { QuickStake } from "./QuickStake";
import * as vault from "./vault";
import { newWords } from "./words";

const none = () => null;
const adapter = { id: "solana", Wallet: none, Unfinished: none, panels: { stake: none, back: none, file: none, collect: none } } as unknown as ChainAdapter;
const as = (w: LocalWallet, address = w.address) => ({ kind: "solana", address, name: "Phantom", adopt: () => {},
  signMessage: (m: string) => w.signMessage(new TextEncoder().encode(m)) }) as unknown as Payer;
const pool = (payer: Payer, more: Partial<QuickPool> = {}) => ({ id: "solana", net: { stellar: { passphrase: "x" } },
  usePayer: () => payer, bounds: async () => ({ min6: 1n, max6: 2n, gateDays: 90 }), friendly: (e: Error) => ({ message: e.message }), ...more }) as unknown as QuickPool;

let root: Root;
const page = () => document.body.textContent ?? "";
async function until(what: () => unknown) {
  const deadline = Date.now() + 3000;
  while (!what() && Date.now() < deadline) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  expect(what(), page()).toBeTruthy();
}
const show = (p: QuickPool, first = "", stake: StakeSeen = "there") => act(async () => root.render(<QuickStake adapter={adapter} pool={p} back={null} first={first} pressed={!!first} own={<b>the pool's step</b>} stake={stake} />));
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
    const own = await walletFromWords("solana", words, {} as EvmNet);
    await vault.keep({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "1" }, words);
    await vault.update("solana", own.address, { stage: "added" });
    return own;
  };
  it("stay when an app only shows the address, and say why", async () => {
    const own = await staked();
    const watcher = await walletFromWords("solana", newWords(), {} as EvmNet);
    await show(pool(as(watcher, own.address)));
    await until(() => page().includes(T.prove.title));
    expect(await vault.readWords("solana", own.address)).toBe(words); // connecting alone deletes nothing
    await press(T.prove.button);
    await until(() => page().includes(T.errors.KEY_NOT_HELD));
    expect(await vault.readWords("solana", own.address)).toBe(words);
  });
  it("go once the user's own app has signed", async () => {
    const own = await staked();
    await show(pool(as(own)));
    await until(() => page().includes(T.prove.title));
    await press(T.prove.button);
    await until(() => !page().includes(T.prove.title));
    expect(await vault.readWords("solana", own.address)).toBeNull();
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

it("a pressed Stake goes on by itself, once, with the amount just typed", async () => {
  const own = await walletFromWords("solana", newWords(), {} as EvmNet);
  await vault.keep({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "1000000" }, newWords());
  const canAdd = vi.fn(async () => true);
  purse.mockResolvedValue({ usdc6: 50_000_000n, coin: 10n ** 12n, coinNeeded: 1n });
  await show(pool(as(own, "PAYER"), { canAdd, toSend: async () => 20_000_000n, bounds: async () => ({ min6: 5_000_000n, max6: 100_000_000n, gateDays: 90 }) }), "20");
  await until(() => page().includes(T.fund.title));
  expect((await vault.kept("solana"))?.amount6).toBe("20000000");
  expect(canAdd).toHaveBeenCalledTimes(1);
});

it("right after staking, a network that still says 'no stake' never brings the empty form back", async () => {
  const words = newWords();
  const own = await walletFromWords("solana", words, {} as EvmNet);
  await vault.keep({ pool: "solana", kind: "solana", address: own.address, covered: "PAYER", amount6: "1" }, words);
  await vault.update("solana", own.address, { stage: "funded" });
  const p = pool({ ...as(own), name: LOCAL_NAME }, { native: "solana", isStaked: async () => true, addCovered: async () => true });
  await show(p, "", "none");
  await until(() => page().includes(T.start.reading));
  expect(page()).not.toContain("the pool's step");
  await show(p, "", "there");
  await until(() => page().includes("the pool's step"));
  await show(p, "", "none"); // withdrawn later: the pool's own form again
  await until(() => page().includes("the pool's step"));
});
