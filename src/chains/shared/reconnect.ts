// The last wallet connected on a pool's page, so a reload brings it back without a popup. ONE copy for both pools.
// Phone (WalletConnect) sessions and wallets made here are never remembered.
import { useEffect } from "react";
import type { RefObject } from "react";
import { isCoveredHere } from "../../shell/lib/coveredHere";
import type { LocalKind } from "./local-wallet";
import type { SolanaSession } from "./solana-wallet";
import { connectSolanaWallet, onSolanaWalletRegistered, solanaWallets } from "./solana-wallet";
import type { EvmChoice, EvmWalletOption } from "./evm-wallet";
import { evmStillConnected, evmWallets, onEvmWallet } from "./evm-wallet";
import { STELLAR_NAME, stellarStillThere } from "./stellar-wallet";
import type { StellarKitSetup } from "./stellar-wallet";

/** `id`: the wallet's own name (Solana, Ethereum: its page id changes on every load) or the kit's wallet id (Stellar). */
export type LastWallet = { kind: LocalKind; id: string; address: string };

const KEY = (pool: string) => `roof-last-wallet:${pool}`;

export function rememberWallet(pool: string, w: LastWallet | null): void {
  try {
    if (w) localStorage.setItem(KEY(pool), JSON.stringify(w));
    else localStorage.removeItem(KEY(pool));
  } catch {
    // storage blocked (private window): the user just reconnects by hand
  }
}

export function lastWallet(pool: string): LastWallet | null {
  try {
    const w = JSON.parse(localStorage.getItem(KEY(pool)) ?? "null") as Partial<LastWallet> | null;
    return w && typeof w.id === "string" && typeof w.address === "string" && (w.kind === "solana" || w.kind === "evm" || w.kind === "stellar")
      ? (w as LastWallet) : null;
  } catch {
    return null;
  }
}

export type Reconnected = { kind: LastWallet["kind"]; address: string; name: string; sol?: SolanaSession; evm?: EvmWalletOption };

/** Brings `last` back silently once its extension is there. `found` gets the wallet, or null when it no longer
 *  answers for this site. Never opens a popup, never switches a network. Returns the stop. */
export function reconnect(last: LastWallet, nets: { evm: EvmChoice; stellar: StellarKitSetup }, found: (w: Reconnected | null) => void): () => void {
  let stopped = false;
  let tried = false;
  const answer = (p: Promise<Reconnected | null>) => {
    tried = true;
    p.catch(() => null).then((w) => {
      if (!stopped) found(w);
    });
  };
  const attempt = () => {
    if (tried || stopped) return;
    if (last.kind === "solana") {
      const opt = solanaWallets().find((w) => w.name === last.id);
      if (opt) answer(connectSolanaWallet(opt, true).then((account) => ({ kind: "solana", address: account.address, name: opt.name, sol: { opt, account } })));
    } else if (last.kind === "evm") {
      const opt = evmWallets().find((w) => w.name === last.id);
      if (opt) answer(evmStillConnected(opt, nets.evm, last.address).then((ok) => (ok ? { kind: "evm", address: last.address, name: opt.name, evm: opt } : null)));
    } else {
      answer(stellarStillThere(nets.stellar, last.id).then((ok) => (ok ? { kind: "stellar", address: last.address, name: STELLAR_NAME } : null)));
    }
  };
  attempt();
  const offs = last.kind === "solana" ? [onSolanaWalletRegistered(attempt)] : last.kind === "evm" ? [onEvmWallet(attempt)] : [];
  return () => {
    stopped = true;
    offs.forEach((off) => off());
  };
}

/** After a reload: `pool`'s remembered wallet comes back, unless the user picked one meanwhile (`chosen`).
 *  `nets` and `apply` must be stable. */
export function useReconnect(pool: string, nets: Parameters<typeof reconnect>[1], chosen: RefObject<boolean>, apply: (w: Reconnected) => void): void {
  useEffect(() => {
    const last = lastWallet(pool);
    if (!last) return;
    return reconnect(last, nets, (w) => {
      if (chosen.current) return;
      if (!w || isCoveredHere(w.address)) return rememberWallet(pool, null); // never sign in as a covered wallet
      apply(w);
    });
  }, [pool, nets, chosen, apply]);
}
