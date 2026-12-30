// The wallet app was switched to another account after Connect, and maybe back (founder's Solflare, 29 Dec 2026).
import { Account, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import type { Wallet, WalletAccount } from "@wallet-standard/base";

const kit = vi.hoisted(() => ({ signTransaction: vi.fn() }));
vi.mock("@creit.tech/stellar-wallets-kit", () => ({ StellarWalletsKit: kit }));

import { toFriendlyError as solanaSays } from "../solana/lib/friendly-error";
import { toFriendlyError as stellarSays } from "../stellar/lib/friendly-error";
import { askEvm, evmPersonalSign } from "./evm-wallet";
import { signSolanaMessage, signSolanaTransaction, type SolanaWalletOption } from "./solana-wallet";
import { signStellar } from "./stellar-sign";
import { needSignatureOf } from "../../shell/quickstake/fund/stellar";

const PAYER = "Xc1L3DDke7LcimAD2LiczD8WArtRsTwFYYZ32fRWegH";
const PAYOUT = "GrV788xZe2jRXK8ym2GRzm5gkAgWWKRQss57a75BpvN1";
const TX = new Uint8Array(1);

/** Like Solflare: a switch drops the connected account, and a signature is refused for any account object but the live one. */
function solflare() {
  let open = PAYER;
  let live: WalletAccount | null = null;
  const connects: boolean[] = [];
  const signer = vi.fn(async ({ account }: { account: WalletAccount }) => {
    if (!live || account !== live) throw new Error("invalid account");
    return [{ signedTransaction: new Uint8Array([7]), signature: new Uint8Array([7]) }];
  });
  const wallet = {
    get accounts() { return live ? [live] : []; },
    features: {
      "standard:connect": { connect: async (i?: { silent?: boolean }) => {
        connects.push(!!i?.silent);
        if (live?.address !== open) live = { address: open, chains: ["solana:devnet"] } as unknown as WalletAccount;
        return { accounts: [live] };
      } },
      "solana:signTransaction": { signTransaction: signer },
      "solana:signMessage": { signMessage: signer },
    },
  } as unknown as Wallet;
  const opt = { id: "s", name: "Solflare", wallet } as SolanaWalletOption;
  return { opt, signer, connects, switchTo: (a: string) => { open = a; live = null; },
    connect: async () => (await (wallet.features["standard:connect"] as { connect: () => Promise<{ accounts: WalletAccount[] }> }).connect()).accounts[0] };
}

describe("Solana", () => {
  it("switched away and back: signs, without a popup", async () => {
    const w = solflare();
    const session = { opt: w.opt, account: await w.connect() };
    w.switchTo(PAYOUT);
    w.switchTo(PAYER);
    w.connects.length = 0;
    expect(await signSolanaTransaction(session, TX, "solana:devnet")).toEqual(new Uint8Array([7]));
    expect(await signSolanaMessage(session, TX)).toBe("07");
    expect(w.connects).toEqual([true, true]);
  });
  it("still on the other wallet: asks for no signature and names the right one, in both pools' own words", async () => {
    const w = solflare();
    const session = { opt: w.opt, account: await w.connect() };
    w.switchTo(PAYOUT);
    const e = await signSolanaTransaction(session, TX, "solana:devnet").catch((x: unknown) => x);
    expect(w.signer).not.toHaveBeenCalled();
    for (const say of [solanaSays, stellarSays]) expect(say(e)).toMatchObject({ message: "Your wallet app is on another wallet. Switch it back to Xc1L…WegH, then try again." });
  });
  it("a wallet that refuses the silent question: its own account is used, and only without one its connect prompt opens", async () => {
    const account = { address: PAYER, chains: ["solana:devnet"] } as unknown as WalletAccount;
    const asked: (boolean | undefined)[] = [];
    const accounts: WalletAccount[] = [account];
    const wallet = { accounts, features: {
      "standard:connect": { connect: async (i?: { silent?: boolean }) => { asked.push(i?.silent); if (i?.silent) throw new Error("no"); return { accounts: [account] }; } },
      "solana:signTransaction": { signTransaction: async () => [{ signedTransaction: TX }] },
    } } as unknown as Wallet;
    const session = { opt: { id: "p", name: "P", wallet }, account };
    await signSolanaTransaction(session, TX, "solana:devnet");
    expect(asked).toEqual([true]);
    accounts.length = 0;
    await signSolanaTransaction(session, TX, "solana:devnet");
    expect(asked).toEqual([true, true, undefined]);
  });
});

describe("Ethereum", () => {
  const FROM = "0x1567226ca05C4d2B0B87060e3FAA10B2E2F841b6";
  const wallet = (accounts: string[]) => {
    const request = vi.fn(async ({ method }: { method: string }): Promise<unknown> => (method === "eth_accounts" ? accounts : "0xok"));
    return { request, sent: () => request.mock.calls.map(([c]) => c.method).filter((m) => m !== "eth_accounts") };
  };
  it("sends and signs while the wallet shares the paying account, however it is capitalised", async () => {
    const w = wallet([FROM.toLowerCase()]);
    expect(await askEvm(w, "eth_sendTransaction", [{ from: FROM }])).toBe("0xok");
    expect(await evmPersonalSign(w, FROM, TX)).toBe("ok");
    expect(w.sent()).toEqual(["eth_sendTransaction", "personal_sign"]);
  });
  it("on another account: nothing is sent, and it names the right one", async () => {
    const w = wallet(["0x2f3C63878228DEb1b2fCDBd8215Ce5397991aED9"]);
    await expect(askEvm(w, "eth_sendTransaction", [{ from: FROM }])).rejects.toThrow("Switch it back to 0x15…41b6");
    await expect(evmPersonalSign(w, FROM, TX)).rejects.toThrow("Switch it back to 0x15…41b6");
    expect(w.sent()).toEqual([]);
  });
});

describe("Stellar", () => {
  it("a signature by another account is caught here, before anything is sent", () => {
    const [payer, other] = [Keypair.random(), Keypair.random()];
    const net = { horizon: "", passphrase: Networks.TESTNET, usdcIssuer: "" };
    const signed = (by: Keypair) => {
      const tx = new TransactionBuilder(new Account(payer.publicKey(), "1"), { fee: BASE_FEE, networkPassphrase: net.passphrase })
        .addOperation(Operation.bumpSequence({ bumpTo: "2" })).setTimeout(60).build();
      tx.sign(by);
      return tx.toXDR();
    };
    expect(() => needSignatureOf(net, payer.publicKey(), signed(payer))).not.toThrow();
    expect(() => needSignatureOf(net, payer.publicKey(), signed(other))).toThrow("on another wallet");
  });
  it("signed by another account: refused here, by name; no name from the wallet is no reason to refuse", async () => {
    kit.signTransaction.mockResolvedValueOnce({ signedTxXdr: "X", signerAddress: PAYOUT });
    await expect(signStellar("x", "p", "GAQB6O2FXCT5PRAVQGAYJ6ELEGTTWIXM65TS6NZH7GB6H4QOBGA2OF36")).rejects.toThrow("Switch it back to GAQB…OF36");
    kit.signTransaction.mockResolvedValueOnce({ signedTxXdr: "X" });
    expect(await signStellar("x", "p", "GAQB")).toBe("X");
  });
});
