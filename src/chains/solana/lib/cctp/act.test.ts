// B52 step 3 (A6): panel actions dispatch by wallet kind. Network and wallets mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Owner } from "./owner";

const calls: string[] = [];
// Home-wallet USDC (6 decimals on Ethereum, 7 on Stellar), plenty unless a test says otherwise.
const balance = vi.hoisted(() => ({ evm: 10n ** 12n, xlm: 10n ** 13n }));
const log = (name: string) => (...args: unknown[]) => (calls.push(`${name}:${JSON.stringify(args, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`), Promise.resolve(name));

vi.mock("../actions", () => ({
  stake: log("direct.stake"), withdraw: log("direct.withdraw"), approveClaim: log("direct.approve"),
  matureBacking: (_c: unknown, _p: unknown) => log("direct.mature")(),
  releaseQueuedClaim: (_c: unknown, _p: unknown, address: string) => log("direct.release")(address),
  unlockPendingClaim: (_c: unknown, _p: unknown, address: string) => log("direct.unlock")(address),
}));
vi.mock("./burn", () => ({
  burnFromEthereum: (_s: unknown, amount: bigint, mode: string) => log("burnEth")(amount, mode),
  burnFromStellar: (_s: unknown, amount: bigint, mode: string) => log("burnXlm")(amount, mode),
  stellarBurnFor: async (want: bigint) => want + 7n,
  STELLAR_PER_CCTP_UNIT: 10n,
  ethereumUsdc: async () => balance.evm,
  stellarUsdc: async () => balance.xlm,
}));
vi.mock("./relay", () => ({
  waitDeposit: (kind: string, tx: string) => log("wait")(kind, tx),
  relayAction: async (_o: unknown, action: string, mode: string, extra: unknown) => (log("relay")(action, mode, extra), { tx_signature: "t" }),
  relayCrank: (owner: string, action: string, extra: unknown) => log("crank")(owner, action, extra),
}));
vi.mock("./home", () => ({
  sendHome: (_o: unknown, _e: unknown, mode: string) => log("home")(mode),
  canReceive: async () => {}, // the ETH check: claimJourney.test.tsx
  HOME_SIGNATURES: 2,
  signatureOf: (n: number, total: number) => `Signature ${n} of ${total}`,
}));

const act = await import("./act");
const POOL = { settings: [] } as never;
vi.mock("../reads", () => ({ stakeBounds: () => ({ min: 1_000_000n, max: 10_000_000n }) }));

const client = { signMessage: async () => "", evmRequest: async () => null, stellarSign: async () => "" } as never;
const evm: Owner = { kind: "evm", address: "0xabc", stakeKey: "S", backKey: "B", stake: { identity: "S", account: "", held: "" }, back: { identity: "B", account: "", held: "" } };
const xlm: Owner = { ...evm, kind: "stellar", address: "GABC" } as Owner;
const sol: Owner = { kind: "solana", address: "So1", stakeKey: "So1", backKey: "So1" };

beforeEach(() => { calls.length = 0; balance.evm = 10n ** 12n; balance.xlm = 10n ** 13n; });

describe("act dispatch", () => {
  it("Solana stakes directly, with the memo", async () => {
    await act.stake({ client, owner: sol, pool: POOL }, 5_000_000n, "memo");
    expect(calls).toEqual(['direct.stake:[{},{"settings":[]},"5000000","memo"]']);
  });

  it("Ethereum burns the stake plus Circle's 1 bp on top, then waits for the relayer", async () => {
    await act.stake({ client, owner: evm, pool: POOL }, 5_000_000n);
    expect(calls[0]).toBe('burnEth:["5000501","stake"]');
    expect(calls[1]).toBe('wait:["evm","burnEth"]');
  });

  it("Stellar burns what lands the stake after Circle's minimum fee", async () => {
    await act.back({ client, owner: xlm, pool: POOL }, 2_000_000n);
    expect(calls[0]).toBe('burnXlm:["2000007","back"]');
    expect(calls[1]).toBe('wait:["stellar","burnXlm"]');
  });

  it("a home wallet without enough USDC stops before any wallet prompt (B52 18 Dec)", async () => {
    balance.evm = 0n;
    await expect(act.stake({ client, owner: evm, pool: POOL }, 5_000_000n)).rejects.toThrow(/insufficient USDC/);
    balance.xlm = 2_000_006n * 10n; // one unit short of the 2_000_007 burn, in Stellar's 7 decimals
    await expect(act.back({ client, owner: xlm, pool: POOL }, 2_000_000n)).rejects.toThrow(/insufficient USDC/);
    expect(calls).toEqual([]);
  });

  it("money out from a home wallet: relayed call, then sent home", async () => {
    await act.withdraw({ client, owner: evm, pool: POOL }, 3n);
    expect(calls).toEqual(['relay:["withdraw","stake",{"amount":"3"}]', 'home:["stake"]']);
  });

  it("says how many signatures a withdrawal takes: 3 from Stellar and from Ethereum (B63)", async () => {
    const steps: string[] = [];
    await act.withdraw({ client, owner: xlm, pool: POOL, onStep: (m) => steps.push(m) }, 3n);
    await act.withdraw({ client, owner: evm, pool: POOL, onStep: (m) => steps.push(m) }, 3n);
    expect(steps.map((m) => m.split(":")[0])).toEqual(
      ["Signature 1 of 3", "Signature 2 of 3", "Signature 1 of 3", "Signature 2 of 3"]);
  });

  it("no money out: the relayed call alone", async () => {
    await act.requestBackerWithdrawal({ client, owner: xlm, pool: POOL }, 9n);
    expect(calls).toEqual(['relay:["request_backer_withdrawal","back",{"amount":"9"}]']);
  });

  it("a claim is named by its transaction hash", async () => {
    const claim = { address: "C", data: { tx_hash: Array.from({ length: 32 }, () => 171) } } as never;
    await act.collectClaim({ client, owner: evm, pool: POOL }, claim);
    expect(calls[0]).toBe(`relay:["claim_stream","stake",{"claim_id":"${"ab".repeat(32)}"}]`);
    expect(calls[1]).toBe('home:["stake"]');
  });

  it("the permissionless steps: a home wallet's go to the relayer with no prompt, by owner", async () => {
    const claim = { address: "C", data: { tx_hash: Array.from({ length: 32 }, () => 171) } } as never;
    await act.matureBacking({ client, owner: evm, pool: POOL });
    await act.releaseQueuedClaim({ client, owner: xlm, pool: POOL }, claim);
    await act.unlockPendingClaim({ client, owner: evm, pool: POOL }, claim);
    expect(calls).toEqual([
      'crank:["0xabc","mature_backing",{"mode":"back"}]',
      `crank:["GABC","try_release_queued_claim",{"claim_id":"${"ab".repeat(32)}"}]`,
      `crank:["0xabc","unlock_pending_claim",{"claim_id":"${"ab".repeat(32)}"}]`,
    ]);
  });

  it("the permissionless steps: a Solana wallet sends them itself", async () => {
    const claim = { address: "C", data: {} } as never;
    await act.matureBacking({ client, owner: sol, pool: POOL });
    await act.releaseQueuedClaim({ client, owner: sol, pool: POOL }, claim);
    await act.unlockPendingClaim({ client, owner: sol, pool: POOL }, claim);
    expect(calls).toEqual(["direct.mature:[]", 'direct.release:["C"]', 'direct.unlock:["C"]']);
  });
});
