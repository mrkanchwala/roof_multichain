import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  canSignIn,
  connectSolanaWallet,
  signInSolanaWallet,
  onSolanaWalletRegistered,
  signSolanaMessage,
  signSolanaTransaction,
  solanaWallets,
} from "../../shared/solana-wallet";
import type { SolanaSession, SolanaWalletOption } from "../../shared/solana-wallet";
import { clearConnectSignIn, holdConnectSignIn, usableUntil } from "../../../shell/lib/connectSignIn";
import { fetchNonce, signInFields } from "../../../shell/lib/signInMessage";
import { POOL, WALLET_CHAIN } from "./pool";
import { SOLANA_WC_CHAIN } from "../../shared/solana-ids";
import { WALLETCONNECT_ID } from "../../shared/walletconnect-id";
import type { WcSession } from "../../stellar/lib/walletconnect";
import { connectEvm, evmPersonalSign, forgetEvmSite } from "../../shared/evm-wallet";
import { isCoveredHere, notCovered } from "../../../shell/lib/coveredHere";
import type { EvmWalletOption } from "../../shared/evm-wallet";
import { evmWallets } from "../../shared/evm-wallet";
import { connectStellar, disconnectStellar, kitNetwork, stellarSignMessage, stellarSignTransaction } from "../../shared/stellar-wallet";
import type { StellarKitSetup } from "../../shared/stellar-wallet";
import { toHexString } from "../../shared/poll";
import { ownerFor } from "./cctp/owner";
import { LOCAL_NAME, openLocalWallet } from "../../shared/local-wallet";
import type { LocalWallet } from "../../shared/local-wallet";
import type { Owner, WalletKind } from "./cctp/owner";

export type { WalletKind };

// B52 step 3: Ethereum and Stellar wallets stake here too, through the relayer (lib/cctp/). Their networks
// are THIS pool's (Sepolia + Stellar testnet for devnet, A1). Stellar lists only wallets that can sign
// messages (A5): every later action on a Stellar owner's stake is a signed message.
const STELLAR_KIT: StellarKitSetup = { network: kitNetwork(POOL.stellar.passphrase), signMessageOnly: true };
const EVM_CHOICE = { chainId: POOL.evm.chain_id, label: POOL.evm.label };
const EVM_WC_CHAIN = `eip155:${POOL.evm.chain_id}`;

// Solana only, on this pool's cluster: any wallet-standard wallet (chains/shared/solana-wallet.ts), plus
// WalletConnect for phone wallets (founder 16 Dec: same as the Stellar page). WalletConnect is the Stellar
// page's own module (one copy, ~2 MB, dynamic import on first use); this page passes its cluster. A
// WalletConnect wallet connects without the one-prompt sign-in: the page asks for the sign-in when needed.
const loadWc = () => import("../../stellar/lib/walletconnect");

// The last wallet connected here, so a reload reconnects to it without a popup (silent connect).
const LAST_WALLET_KEY = "safu-solana:last-wallet";

function rememberWallet(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_WALLET_KEY, id);
    else localStorage.removeItem(LAST_WALLET_KEY);
  } catch {
    // storage blocked (private window): the user just reconnects by hand
  }
}

function lastWallet(): string | null {
  try {
    return localStorage.getItem(LAST_WALLET_KEY);
  } catch {
    return null;
  }
}

// B52 one-prompt connect (founder 15 Dec): a wallet with Sign In With Solana connects AND signs the
// readable sign-in in one prompt (shell/lib/connectSignIn.ts), so adding a covered wallet needs no
// second prompt. Other wallets, or no one-time code, connect as before. Silent reconnect never signs.
async function connectWithSignIn(opt: SolanaWalletOption) {
  if (!canSignIn(opt)) return connectSolanaWallet(opt);
  let fields;
  try {
    const { nonce, issuedAt } = await fetchNonce(POOL.apiBase);
    fields = signInFields(nonce, issuedAt);
  } catch {
    return connectSolanaWallet(opt);
  }
  const until = usableUntil();
  const { account, message, signature } = await signInSolanaWallet(opt, fields);
  holdConnectSignIn({ apiBase: POOL.apiBase, kind: "solana", address: account.address, message, signature, usableUntil: until });
  return account;
}

export type AppClient = {
  /** Which chain family the connected wallet is on; null when nothing is connected. */
  kind: WalletKind | null;
  /** The connected wallet's own address (base58, 0x..., or G...); null when nothing is connected. */
  address: string | null;
  walletName: string | null;
  connecting: boolean;
  connect: (kind: WalletKind, walletId?: string) => Promise<void>;
  disconnect: () => void;
  /** B66: use the staking wallet the /stake page opened; it signs without a prompt. */
  adopt: (w: LocalWallet) => void;
  /** Sign a message. Solana signMessage / Ethereum personal_sign (bytes) / Stellar SEP-43 (text). Hex, no 0x. */
  signMessage: (message: string | Uint8Array) => Promise<string>;
  /** Solana only: the wallet signs a serialized (wire-format) transaction; returns the signed bytes. */
  solanaSignTransaction: (tx: Uint8Array) => Promise<Uint8Array>;
  /** Ethereum only: a raw EIP-1193 request through the connected wallet. */
  evmRequest: (method: string, params?: unknown[]) => Promise<unknown>;
  /** Stellar only: the wallet signs a transaction (XDR) on this pool's Stellar network. */
  stellarSign: (xdr: string, address: string) => Promise<string>;
};

const ClientContext = createContext<AppClient | null>(null);

export function ClientProvider({ children }: { children: ReactNode }) {
  const [kind, setKind] = useState<WalletKind | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const solRef = useRef<SolanaSession | null>(null);
  const wcRef = useRef<WcSession | null>(null);
  const evmRef = useRef<EvmWalletOption | null>(null);
  const localRef = useRef<LocalWallet | null>(null);

  const connectSolana = useCallback(async (walletId?: string) => {
    if (walletId === WALLETCONNECT_ID) {
      const chain = SOLANA_WC_CHAIN[WALLET_CHAIN];
      if (!chain) throw new Error("This Solana network can't be reached over WalletConnect.");
      const session = await (await loadWc()).connect("solana", chain);
      wcRef.current = session;
      solRef.current = null;
      setAddress(notCovered(session.address, "your phone wallet"));
      setWalletName("WalletConnect");
      rememberWallet(null); // no silent reconnect for a phone session
      return;
    }
    const opt = solanaWallets().find((w) => w.id === walletId) ?? solanaWallets()[0];
    if (!opt) throw new Error("No Solana wallet found. Install Phantom, Solflare or Backpack.");
    const account = await connectWithSignIn(opt);
    notCovered(account.address, opt.name);
    wcRef.current = null;
    solRef.current = { opt, account };
    setAddress(account.address);
    setWalletName(opt.name);
    rememberWallet(opt.id);
  }, []);

  const connectHome = useCallback(async (k: "evm" | "stellar", walletId?: string) => {
    rememberWallet(null); // silent reconnect is for Solana wallets only
    if (k === "stellar") {
      setAddress(notCovered(await connectStellar(STELLAR_KIT), "your Stellar wallet"));
      setWalletName("Stellar wallet");
    } else if (walletId === WALLETCONNECT_ID) {
      const session = await (await loadWc()).connect("evm", EVM_WC_CHAIN);
      wcRef.current = session;
      setAddress(notCovered(session.address, "your phone wallet"));
      setWalletName("WalletConnect");
    } else {
      const opt = evmWallets().find((w) => w.id === walletId) ?? evmWallets()[0];
      if (!opt) throw new Error("No Ethereum wallet found. Install MetaMask, Rabby or another browser wallet.");
      setAddress(notCovered(await connectEvm(opt, EVM_CHOICE), opt.name));
      evmRef.current = opt;
      setWalletName(opt.name);
    }
  }, []);

  const connect = useCallback(async (k: WalletKind, walletId?: string) => {
    setConnecting(true);
    clearConnectSignIn();
    localRef.current = null;
    openLocalWallet(null);
    wcRef.current = null;
    solRef.current = null;
    evmRef.current = null;
    try {
      if (k === "solana") await connectSolana(walletId);
      else await connectHome(k, walletId);
      setKind(k);
    } finally {
      setConnecting(false);
    }
  }, [connectSolana, connectHome]);

  // After a reload: reconnect to the remembered wallet silently once its extension registers.
  // A wallet that no longer trusts this site returns no account; then the user connects by hand.
  useEffect(() => {
    const id = lastWallet();
    if (!id) return;
    let done = false;
    const tryReconnect = () => {
      const opt = solanaWallets().find((w) => w.id === id);
      if (!opt || done) return;
      done = true;
      connectSolanaWallet(opt, true)
        .then((account) => {
          if (solRef.current || wcRef.current || localRef.current) return; // the user connected by hand meanwhile
          if (isCoveredHere(account.address)) return rememberWallet(null); // never sign in as a covered wallet
          solRef.current = { opt, account };
          setKind("solana");
          setAddress(account.address);
          setWalletName(opt.name);
        })
        .catch(() => rememberWallet(null));
    };
    tryReconnect();
    const off = onSolanaWalletRegistered(tryReconnect);
    return () => {
      done = true;
      off();
    };
  }, []);

  const adopt = useCallback((w: LocalWallet) => {
    clearConnectSignIn();
    rememberWallet(null);
    wcRef.current = null;
    solRef.current = null;
    evmRef.current = null;
    localRef.current = w;
    openLocalWallet(w);
    setKind(w.kind);
    setAddress(w.address);
    setWalletName(LOCAL_NAME);
  }, []);

  const disconnect = useCallback(() => {
    if (kind === "stellar" && !localRef.current) disconnectStellar();
    localRef.current = null;
    openLocalWallet(null);
    if (evmRef.current) forgetEvmSite(evmRef.current.provider);
    evmRef.current = null;
    const dis = solRef.current?.opt.wallet.features["standard:disconnect"] as { disconnect?: () => Promise<void> } | undefined;
    if (dis?.disconnect) void dis.disconnect();
    const wc = wcRef.current;
    if (wc) void loadWc().then((m) => m.disconnect(wc));
    wcRef.current = null;
    rememberWallet(null);
    clearConnectSignIn();
    solRef.current = null;
    setKind(null);
    setAddress(null);
    setWalletName(null);
  }, [kind]);

  const signMessage = useCallback(async (message: string | Uint8Array): Promise<string> => {
    const bytes = typeof message === "string" ? new TextEncoder().encode(message) : message;
    if (localRef.current) return localRef.current.signMessage(bytes);
    if (wcRef.current) return (await loadWc()).signMessage(wcRef.current, bytes);
    if (kind === "evm" && evmRef.current && address) return evmPersonalSign(evmRef.current.provider, address, bytes);
    if (kind === "stellar" && address) {
      const text = typeof message === "string" ? message : new TextDecoder().decode(message);
      return toHexString(await stellarSignMessage(STELLAR_KIT, text, address));
    }
    const sol = solRef.current;
    if (!sol) throw new Error("Connect a wallet first.");
    return signSolanaMessage(sol, bytes);
  }, [kind, address]);

  const evmRequest = useCallback(async (method: string, params?: unknown[]) => {
    if (localRef.current) return localRef.current.evmRequest(method, params);
    if (wcRef.current?.kind === "evm") return (await loadWc()).evmRequest(wcRef.current, method, params);
    if (!evmRef.current) throw new Error("Connect an Ethereum wallet first.");
    return evmRef.current.provider.request({ method, params });
  }, []);

  const stellarSign = useCallback((xdr: string, signer: string) => stellarSignTransaction(STELLAR_KIT, xdr, signer), []);

  const solanaSignTransaction = useCallback(async (tx: Uint8Array): Promise<Uint8Array> => {
    if (localRef.current) return localRef.current.solanaSignTransaction(tx);
    if (wcRef.current?.kind === "solana") return (await loadWc()).solanaSignTransaction(wcRef.current, tx);
    const sol = solRef.current;
    if (!sol) throw new Error("Connect a wallet first.");
    return signSolanaTransaction(sol, tx, WALLET_CHAIN);
  }, []);

  const value = useMemo(
    () => ({ kind, address, walletName, connecting, connect, disconnect, adopt, signMessage, solanaSignTransaction, evmRequest, stellarSign }),
    [kind, address, walletName, connecting, connect, disconnect, adopt, signMessage, solanaSignTransaction, evmRequest, stellarSign],
  );

  return <ClientContext.Provider value={value}>{children}</ClientContext.Provider>;
}

export function useClient(): AppClient {
  const ctx = useContext(ClientContext);
  if (!ctx) throw new Error("useClient must be used inside ClientProvider");
  return ctx;
}

/** The connected wallet as panels use it (stakeKey/backKey per kind, lib/cctp/owner.ts); null until known. */
export function useOwner(client: AppClient): Owner | null {
  const [owner, setOwner] = useState<Owner | null>(null);
  useEffect(() => {
    let live = true;
    setOwner(null);
    if (client.kind && client.address) void ownerFor(client.kind, client.address).then((o) => live && setOwner(o)).catch(() => {});
    return () => {
      live = false;
    };
  }, [client.kind, client.address]);
  return owner;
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

/** Wraps any async function in running/error/success state. */
export function useAction<T = string>(fn: () => Promise<T>): ActionState<T> {
  const [isRunning, setIsRunning] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [data, setData] = useState<T | null>(null);

  const reset = useCallback(() => {
    setIsError(false);
    setIsSuccess(false);
    setError(null);
    setData(null);
  }, []);

  const dispatch = useCallback(() => {
    setIsRunning(true);
    setIsError(false);
    setIsSuccess(false);
    fn()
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
