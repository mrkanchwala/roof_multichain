import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { canSignIn, connectSolanaWallet, letGoSolana, signInSolanaWallet, signSolanaMessage, signSolanaTransaction, solanaWallets } from "../../shared/solana-wallet";
import type { SolanaWalletOption } from "../../shared/solana-wallet";
import { clearConnectSignIn, holdConnectSignIn, usableUntil } from "../../../shell/lib/connectSignIn";
import { fetchNonce, signInFields } from "../../../shell/lib/signInMessage";
import type { SolanaSession } from "../../shared/solana-wallet";
import { EVM_CHAIN_ID } from "./network";
import { IS_MAINNET, POOL } from "./pool";
import { openLocalWallet } from "../../shared/local-wallet";
import { LOCAL_NAME } from "../../shared/local-wallet";
import type { LocalWallet } from "../../shared/local-wallet";
import { connectStellar, disconnectStellar, STELLAR_NAME, stellarIdToRemember, stellarWalletId, useKit, useStellarWallet } from "../../shared/stellar-wallet";
import { rememberWallet, useReconnect } from "../../shared/reconnect";
import type { StellarKitSetup } from "../../shared/stellar-wallet";

// Stellar wallet network follows the pool file (C1, 2026-09-29). The kit itself (wallet list,
// WalletConnect module, re-init when another pool used it) lives in chains/shared/stellar-wallet.ts.
export const STELLAR_KIT: StellarKitSetup = { network: IS_MAINNET ? "public" : "testnet", signMessageOnly: false };
useKit(STELLAR_KIT); // shell/proof/stellarSend.ts relies on the kit being set up once this module loads
import type { WcSession } from "./walletconnect";

// Wallet scope, 2026-09-25: WalletConnect on all 3 chains plus extension wallets.
// WalletConnect had been kept out because safustaking.com's project id is domain-allowlisted to
// safustaking.com and this app lived elsewhere. It moved to the safustaking.com root on 2026-09-25,
// and the same project id was verified live on /t3 (QR + relay pairing, Ethereum and Stellar).
// Stellar WalletConnect = the kit's own module (loaded on first use, below); Ethereum + Solana
// WalletConnect = lib/walletconnect.ts. Both are dynamic imports: ~2 MB each, only on demand.
// Extensions added: xBull, LOBSTR, Rabet, Hana (Stellar); any wallet-standard Solana wallet.
//
// HOT Wallet added 2026-09-20 (requested: Freighter only supports one active account per
// browser profile, so testing two payout wallets meant re-importing a seed each time).
// CONFIRMED NON-FUNCTIONAL FOR THIS BUILD, same day: HOT Wallet's own Stellar adapter
// (node_modules/@hot-wallet/sdk/src/adapter/stellar.ts) hardcodes getNetwork() to
// "Public Global Stellar Network" with no testnet branch anywhere in the source -- not a default,
// the only value it can ever return. We independently confirmed HOT's own app shows no
// Stellar testnet option at all. Left in the module list anyway (harmless, clearly its own
// product, does not affect Freighter/Albedo) -- pull it before a public submission if an
// unexplained dead option in the connect modal is worse than the polish gain of leaving it.
//
// Albedo added same day as the real fix -- a web-popup signer, no extension install, so testing
// with a different secret key per session needs no profile-juggling. Verified in its own source
// (esm/sdk/modules/albedo.module.js) that it forwards `networkPassphrase` per-transaction to its
// own signing call rather than assuming a fixed network like HOT does, and our own signing call
// (soroban.ts) already always passes NETWORK_PASSPHRASE (testnet) on every request -- confirmed
// end to end, not assumed from the type signature alone.
//
// Real API verified against the published package (unpkg @creit.tech/stellar-wallets-kit@2.6.0,
// esm/sdk/kit.js + esm/sdk/modules/freighter.module.js) 2026-09-17, not written from memory:
// every method on StellarWalletsKit is STATIC (`StellarWalletsKit.init(...)`, not
// `new StellarWalletsKit(...)`), `authModal()` returns `Promise<{ address }>` directly (no
// onWalletSelected callback), and FreighterModule/FREIGHTER_ID live at the
// `/modules/freighter` subpath, not the package root.
// --- EVM + Solana, added 2026-09-24 (multichain build) -------------------------------------------------
// EVM: EIP-6963 extension discovery + legacy window.ethereum, the same connection model as
// safustaking.com (website/js/connector-evm.js), plus WalletConnect (lib/walletconnect.ts).
// Solana: any wallet-standard extension that can sign Solana transactions (was limited to
// Phantom/Solflare/Backpack until 2026-09-25), plus WalletConnect (lib/walletconnect.ts).

export type WalletKind = "stellar" | "evm" | "solana";

import { askEvm, connectEvm, evmPersonalSign, evmWallets, forgetEvmSite } from "../../shared/evm-wallet";
import { notCovered } from "../../../shell/lib/coveredHere";
import { sameWallet } from "../../../shell/quickstake/same";
import type { EvmWalletOption } from "../../shared/evm-wallet";
export { evmWallets };
export type { EvmWalletOption };
import { WALLETCONNECT_ID } from "../../shared/walletconnect-id";
export { WALLETCONNECT_ID };
const EVM_CHOICE = { chainId: EVM_CHAIN_ID, label: POOL.evm.label };

// B52 one-prompt connect (founder 15 Dec): where the wallet can, connecting also signs the readable
// sign-in (shell/lib/connectSignIn.ts), so adding a covered wallet needs no second prompt. If the
// one-time code can't be fetched, the wallet just connects as before.
const API_BASE = ""; // this pool's claim API is the site itself

async function codeOrNull(): Promise<ReturnType<typeof signInFields> | null> {
  try {
    const { nonce, issuedAt } = await fetchNonce(API_BASE);
    return signInFields(nonce, issuedAt);
  } catch {
    return null;
  }
}

/** Ends a phone session the page doesn't use. */
function dropWc(wc: WcSession | undefined): void {
  if (wc) void import("./walletconnect").then((m) => m.disconnect(wc));
}

async function connectEvmWalletConnect(): Promise<WcSession> {
  const wc = await import("./walletconnect");
  const fields = await codeOrNull();
  if (!fields) return wc.connect("evm");
  const until = usableUntil();
  const { session, signIn } = await wc.connectWithSignIn(fields);
  if (signIn) holdConnectSignIn({ apiBase: API_BASE, kind: "evm", address: session.address, ...signIn, usableUntil: until });
  return session;
}

async function connectSolana(opt: SolanaWalletOption) {
  const fields = canSignIn(opt) ? await codeOrNull() : null;
  if (!fields) return connectSolanaWallet(opt);
  const until = usableUntil();
  const { account, message, signature } = await signInSolanaWallet(opt, fields);
  holdConnectSignIn({ apiBase: API_BASE, kind: "solana", address: account.address, message, signature, usableUntil: until });
  return account;
}

export type AppClient = {
  /** Which chain family the connected wallet is on; null when nothing is connected. */
  kind: WalletKind | null;
  /** The wallet's own address on its chain (G..., 0x..., or a base58 Solana key). */
  address: string | null;
  walletName: string | null;
  connecting: boolean;
  /** Resolves to the address the wallet gave. A refused or failed connect leaves the wallet that was connected.
   *  `only`: wait for this address; any other one is returned but NOT connected. A newer connect wins over one
   *  that is still open. */
  connect: (kind: WalletKind, walletId?: string, only?: string) => Promise<string>;
  disconnect: () => void;
  /** B66: use the staking wallet the /stake page opened; it signs without a prompt. */
  adopt: (w: LocalWallet) => void;
  /** Sign a UTF-8 message (EVM personal_sign / Solana signMessage). Returns hex, no 0x. */
  signMessage: (message: string | Uint8Array) => Promise<string>;
  /** EVM only: a raw EIP-1193 request through the connected wallet. */
  evmRequest: (method: string, params?: unknown[]) => Promise<unknown>;
  /** Solana only: the wallet signs a serialized (wire-format) transaction; returns the signed bytes. */
  solanaSignTransaction: (tx: Uint8Array) => Promise<Uint8Array>;
};

const NETS = { evm: EVM_CHOICE, stellar: STELLAR_KIT };
const ClientContext = createContext<AppClient | null>(null);

const PAGE = "stellar"; // this page's own remembered wallet (shared/reconnect.ts)

export function ClientProvider({ children }: { children: ReactNode }) {
  const [kind, setKind] = useState<WalletKind | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const evmRef = useRef<EvmWalletOption | null>(null);
  const solRef = useRef<SolanaSession | null>(null);
  const wcRef = useRef<WcSession | null>(null);
  const localRef = useRef<LocalWallet | null>(null);

  /** Set once the user chose a wallet by hand: a silent reconnect still under way must not replace it. */
  const chosen = useRef(false);
  /** The latest connect. A wallet that answers an older one is ignored. */
  const turn = useRef(0);

  const connect = useCallback(async (k: WalletKind, walletId?: string, only?: string): Promise<string> => {
    const mine = ++turn.current;
    const late = () => mine !== turn.current;
    chosen.current = true;
    setConnecting(true);
    clearConnectSignIn();
    const kitBefore = stellarWalletId();
    const allowed = (addr: string, wallet: string) => (only ? addr : notCovered(addr, wallet));
    const kitBack = () => { if (kitBefore && !late()) useStellarWallet(STELLAR_KIT, kitBefore); };
    const use = (to: { evm?: EvmWalletOption; sol?: SolanaSession; wc?: WcSession }, addr: string, name: string, remember: string | null) => {
      if (late() || (only && !sameWallet(addr, only))) {
        dropWc(to.wc);
        kitBack();
        return addr;
      }
      evmRef.current = to.evm ?? null;
      solRef.current = to.sol ?? null;
      wcRef.current = to.wc ?? null;
      localRef.current = null;
      openLocalWallet(null);
      setKind(k);
      setAddress(addr);
      setWalletName(name);
      rememberWallet(PAGE, remember ? { kind: k, id: remember, address: addr } : null);
      return addr;
    };
    try {
      if (k !== "stellar" && walletId === WALLETCONNECT_ID) {
        const session = k === "evm" && !only ? await connectEvmWalletConnect() : await (await import("./walletconnect")).connect(k);
        return use({ wc: session }, allowed(session.address, "your phone wallet"), "WalletConnect", null);
      }
      if (k === "stellar") {
        const addr = allowed(await connectStellar(STELLAR_KIT), "your Stellar wallet");
        return use({}, addr, STELLAR_NAME, stellarIdToRemember());
      }
      if (k === "evm") {
        const opt = evmWallets().find((w) => w.id === walletId) ?? evmWallets()[0];
        if (!opt) throw new Error("No EVM wallet found. Install MetaMask, Rabby or another browser wallet.");
        return use({ evm: opt }, allowed(await connectEvm(opt, EVM_CHOICE, only), opt.name), opt.name, opt.name);
      }
      const opt = solanaWallets().find((w) => w.id === walletId) ?? solanaWallets()[0];
      if (!opt) throw new Error("No Solana wallet found. Install Phantom, Solflare or Backpack.");
      const account = only ? (await letGoSolana(opt), await connectSolanaWallet(opt)) : await connectSolana(opt);
      return use({ sol: { opt, account } }, allowed(account.address, opt.name), opt.name, opt.name);
    } catch (e) {
      // Still on the wallet from before: the kit may already point at the one just looked at.
      kitBack();
      throw e;
    } finally {
      if (!late()) setConnecting(false);
    }
  }, []);

  useReconnect(PAGE, NETS, chosen, useCallback((w) => {
    evmRef.current = w.evm ?? null;
    solRef.current = w.sol ?? null;
    setKind(w.kind);
    setAddress(w.address);
    setWalletName(w.name);
  }, []));

  const adopt = useCallback((w: LocalWallet) => {
    chosen.current = true;
    turn.current++;
    setConnecting(false);
    clearConnectSignIn();
    rememberWallet(PAGE, null);
    wcRef.current = null;
    evmRef.current = null;
    solRef.current = null;
    localRef.current = w;
    openLocalWallet(w);
    setKind(w.kind);
    setAddress(w.address);
    setWalletName(LOCAL_NAME);
  }, []);

  const disconnect = useCallback(() => {
    chosen.current = true;
    rememberWallet(PAGE, null);
    if (kind === "stellar" && !localRef.current) disconnectStellar();
    localRef.current = null;
    openLocalWallet(null);
    if (evmRef.current) forgetEvmSite(evmRef.current.provider);
    const sol = solRef.current;
    const dis = sol?.opt.wallet.features["standard:disconnect"] as { disconnect?: () => Promise<void> } | undefined;
    if (dis?.disconnect) void dis.disconnect();
    dropWc(wcRef.current ?? undefined);
    clearConnectSignIn();
    wcRef.current = null;
    evmRef.current = null;
    solRef.current = null;
    setKind(null);
    setAddress(null);
    setWalletName(null);
  }, [kind]);

  const signMessage = useCallback(
    async (message: string | Uint8Array): Promise<string> => {
      const bytes = typeof message === "string" ? new TextEncoder().encode(message) : message;
      if (localRef.current) return localRef.current.signMessage(bytes);
      if (wcRef.current) return (await import("./walletconnect")).signMessage(wcRef.current, bytes);
      if (kind === "evm" && evmRef.current && address) {
        return evmPersonalSign(evmRef.current.provider, address, bytes);
      }
      if (kind === "solana" && solRef.current) {
        return signSolanaMessage(solRef.current, bytes);
      }
      throw new Error("Message signing is only used for EVM and Solana wallets here.");
    },
    [kind, address],
  );

  const evmRequest = useCallback(async (method: string, params?: unknown[]) => {
    if (localRef.current) return localRef.current.evmRequest(method, params);
    if (wcRef.current?.kind === "evm") return (await import("./walletconnect")).evmRequest(wcRef.current, method, params);
    if (!evmRef.current) throw new Error("Connect an Ethereum wallet first.");
    return askEvm(evmRef.current.provider, method, params);
  }, []);

  const solanaSignTransaction = useCallback(async (tx: Uint8Array): Promise<Uint8Array> => {
    if (localRef.current) return localRef.current.solanaSignTransaction(tx);
    if (wcRef.current?.kind === "solana") return (await import("./walletconnect")).solanaSignTransaction(wcRef.current, tx);
    const sol = solRef.current;
    if (!sol) throw new Error("Connect a Solana wallet first.");
    return signSolanaTransaction(sol, tx, POOL.solana.wallet_chain);
  }, []);

  const value = useMemo(
    () => ({ kind, address, walletName, connecting, connect, disconnect, adopt, signMessage, evmRequest, solanaSignTransaction }),
    [kind, address, walletName, connecting, connect, disconnect, adopt, signMessage, evmRequest, solanaSignTransaction],
  );

  return <ClientContext.Provider value={value}>{children}</ClientContext.Provider>;
}

export function useClient<T = AppClient>(): T {
  const ctx = useContext(ClientContext);
  if (!ctx) throw new Error("useClient must be used inside ClientProvider");
  return ctx as T;
}

/** The connected STELLAR wallet as `{ address }`, or null. The Stellar-direct panels sign with the
 *  wallet kit, so an EVM/Solana connection is deliberately not a "payer" here -- those users act
 *  through their safu-account and the relayer (Stage 2 Steps 3-6). */
export function usePayer(client: AppClient): { address: string } | null {
  return client.kind === "stellar" && client.address ? { address: client.address } : null;
}

type ActionState<T> = {
  isRunning: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: unknown;
  data: T | null;
  dispatch: () => void;
  reset: () => void;
};

/** Wraps any async function in running/error/success state. Stage 1 passes stubs
 *  (lib/actions.ts); Stage 6 swaps them for real Soroban calls without this hook or any component
 *  needing to change. */
export function useAction<T = string>(fn: (signal?: AbortSignal) => Promise<T>): ActionState<T> {
  const [isRunning, setIsRunning] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [data, setData] = useState<T | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    setIsError(false);
    setIsSuccess(false);
    setError(null);
    setData(null);
  }, []);

  const dispatch = useCallback(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    setIsError(false);
    setIsSuccess(false);
    fn(controller.signal)
      .then((result) => {
        setData(result);
        setIsSuccess(true);
      })
      .catch((err) => {
        setError(err);
        setIsError(true);
      })
      .finally(() => setIsRunning(false));
  }, [fn]);

  return { isRunning, isError, isSuccess, error, data, dispatch, reset };
}
