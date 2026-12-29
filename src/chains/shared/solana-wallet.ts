import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { otherAccount } from "./other-account";

// Solana wallet-standard, ONE copy for every pool that talks to a Solana wallet (CIE H3, B42): the Stellar
// pool for CCTP stakes, the Solana pool for everything. Any extension (or phone wallet's in-app browser)
// that can connect and sign Solana transactions shows up. Which cluster a transaction is for is the
// caller's: it passes its own wallet chain id.

export type SolanaWalletOption = { id: string; name: string; icon?: string; wallet: Wallet };
/** A connected wallet: the option picked and the account it returned. */
export type SolanaSession = { opt: SolanaWalletOption; account: WalletAccount };

export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function solanaWallets(): SolanaWalletOption[] {
  return getWallets()
    .get()
    .filter((w) => "standard:connect" in w.features && "solana:signTransaction" in w.features)
    .filter((w) => w.chains.some((c) => c.startsWith("solana:")))
    .map((w) => ({ id: w.name, name: w.name, icon: w.icon, wallet: w }));
}

/** Calls `fn` whenever a wallet extension registers after page load (a silent reconnect waits for it). */
export function onSolanaWalletRegistered(fn: () => void): () => void {
  return getWallets().on("register", fn);
}

/** `silent`: reconnect a wallet the user already approved, without a popup. */
export async function connectSolanaWallet(opt: SolanaWalletOption, silent = false): Promise<WalletAccount> {
  const feature = opt.wallet.features["standard:connect"] as {
    connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }>;
  };
  const { accounts } = await feature.connect(silent ? { silent: true } : undefined);
  const acct = accounts.find((a) => a.chains.some((c) => c.startsWith("solana:"))) ?? accounts[0];
  if (!acct) throw new Error("The wallet returned no account.");
  return acct;
}

const LET_GO_MS = 2000;

/** Ends the wallet's session with this page, so the next connect gives the account selected NOW, not the one it
 *  connected with before. Best effort: a wallet without it, or one that doesn't answer, is just asked again. */
export async function letGoSolana(opt: SolanaWalletOption): Promise<void> {
  const f = opt.wallet.features["standard:disconnect"] as { disconnect?: () => Promise<void> } | undefined;
  if (!f?.disconnect) return;
  await Promise.race([f.disconnect().catch(() => undefined), new Promise((r) => setTimeout(r, LET_GO_MS))]);
}

type EventsFeature = {
  on: (event: "change", listener: (p: { accounts?: readonly WalletAccount[] }) => void) => () => void;
};

/** Calls `fn` when the wallet's active account (the first one listed) becomes `address` after a switch
 *  (wallet-standard `change`). Only the first counts: a wallet lists other approved accounts too, and
 *  signs with its active one.
 *  Null when the wallet does not announce switches. Returns the unsubscribe. */
export function onSolanaAccount(opt: SolanaWalletOption, address: string, fn: () => void): (() => void) | null {
  const events = opt.wallet.features["standard:events"] as EventsFeature | undefined;
  if (!events) return null;
  return events.on("change", ({ accounts }) => {
    if (accounts?.[0]?.address === address) fn();
  });
}

const ASK_AGAIN_MS = 3000;

/** The account to sign with, asked of the wallet again right before each signature. A wallet that was switched to
 *  another account and back has dropped the one it gave at connect, and refuses it without a word (Solflare, 29 Dec).
 *  No popup while the wallet still knows this page; else its own connect prompt. */
async function liveAccount({ opt, account }: SolanaSession): Promise<WalletAccount> {
  const { address } = account;
  const silent = await Promise.race([
    connectSolanaWallet(opt, true).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ASK_AGAIN_MS)),
  ]);
  const now = silent ?? opt.wallet.accounts.find((a) => a.address === address) ?? (await connectSolanaWallet(opt));
  if (now.address !== address) throw otherAccount(address);
  return now;
}

/** Signs a message; returns the signature as hex, no 0x. */
export async function signSolanaMessage(session: SolanaSession, message: Uint8Array): Promise<string> {
  const feature = session.opt.wallet.features["solana:signMessage"] as
    | { signMessage: (...i: { account: WalletAccount; message: Uint8Array }[]) => Promise<{ signature: Uint8Array }[]> }
    | undefined;
  if (!feature) throw new Error("This wallet can't sign ROOF requests. Use Phantom or Solflare.");
  const [out] = await feature.signMessage({ account: await liveAccount(session), message });
  return toHex(out.signature);
}

/** The wallet signs a serialized (wire-format) transaction for `chain` (e.g. "solana:devnet"). */
export async function signSolanaTransaction(session: SolanaSession, tx: Uint8Array, chain: string): Promise<Uint8Array> {
  const feature = session.opt.wallet.features["solana:signTransaction"] as
    | { signTransaction: (...i: { account: WalletAccount; transaction: Uint8Array; chain?: string }[]) => Promise<{ signedTransaction: Uint8Array }[]> }
    | undefined;
  if (!feature) throw new Error("This wallet can't sign Solana transactions. Use Phantom or Solflare.");
  const [out] = await feature.signTransaction({ account: await liveAccount(session), transaction: tx, chain });
  return out.signedTransaction;
}

/** Sign In With Solana input (wallet-standard `solana:signIn`): the wallet builds the readable sign-in
 *  from these fields and fills in its own address. */
export type SolanaSignInInput = {
  domain: string; uri: string; statement: string; version: string; nonce: string;
  issuedAt: string; expirationTime: string;
};

type SignInFeature = {
  signIn: (...i: SolanaSignInInput[]) => Promise<{ account: WalletAccount; signedMessage: Uint8Array; signature: Uint8Array }[]>;
};

/** True when the wallet can connect and sign in with one prompt (Phantom, Solflare, Backpack). */
export function canSignIn(opt: SolanaWalletOption): boolean {
  return "solana:signIn" in opt.wallet.features;
}

/** B52 one-prompt connect: connect + readable sign-in in ONE wallet prompt. Returns the account and
 *  exactly what the wallet signed (its own text, which the claim API parses), signature as hex. */
export async function signInSolanaWallet(
  opt: SolanaWalletOption, input: SolanaSignInInput,
): Promise<{ account: WalletAccount; message: string; signature: string }> {
  const feature = opt.wallet.features["solana:signIn"] as SignInFeature | undefined;
  if (!feature) throw new Error("This wallet can't sign in with one prompt.");
  const [out] = await feature.signIn(input);
  if (!out?.account) throw new Error("The wallet returned no account.");
  return { account: out.account, message: new TextDecoder().decode(out.signedMessage), signature: toHex(out.signature) };
}
