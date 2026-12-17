import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { WalletConnectIcon } from "../components/Icons";
import { WALLETCONNECT_ID } from "../../chains/shared/walletconnect-id";

// The Connect dropdown, ONE copy for every pool (B52 step 3; moved from the Stellar page's WalletButton,
// redesigned 2026-09-25): step 1 picks the chain, step 2 lists that chain's wallets. A chain whose wallet
// kit has its own window (Stellar) skips step 2. Ethereum and Solana lists end with WalletConnect (phone).
// Each pool passes its chains (with its own networks) and its wallet lists.

export type PickerChain<K extends string> = { kind: K; name: string; net: string; icon: ReactNode; ownWindow?: boolean };
export type PickerWallet = { id: string; name: string; icon?: string };

function WalletRow({ icon, name, sub, onClick }: { icon: ReactNode; name: string; sub?: string; onClick: () => void }) {
  return (
    <button className="wallet-row" onClick={onClick}>
      <span className="wallet-row-icon">{icon}</span>
      <span className="wallet-row-text">
        <span className="wallet-row-name">{name}</span>
        {sub ? <span className="wallet-row-sub">{sub}</span> : null}
      </span>
    </button>
  );
}

type Props<K extends string> = {
  chains: PickerChain<K>[];
  wallets: (kind: K) => PickerWallet[];
  connecting: boolean;
  connect: (kind: K, walletId?: string) => Promise<void>;
  /** Plain words for a failed connect; `cancelled` = the user closed the wallet, say nothing. */
  friendly: (e: unknown) => { message: string; cancelled?: boolean };
};

function useCloseOnOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

export function WalletPicker<K extends string>({ chains, wallets, connecting, connect, friendly }: Props<K>) {
  const [open, setOpen] = useState(false);
  const [chain, setChain] = useState<K | null>(null);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useCloseOnOutside(open, () => setOpen(false));
  const current = chains.find((c) => c.kind === chain);

  async function go(c: PickerChain<K>, id?: string) {
    setError(null);
    setOpen(false);
    try {
      await connect(c.kind, id);
    } catch (e) {
      const f = friendly(e);
      if (!f.cancelled) {
        setError(f.message);
        setChain(c.ownWindow ? null : c.kind);
        setOpen(true);
      }
    }
  }

  const toggle = () => {
    setError(null);
    setChain(chains.length === 1 && !chains[0].ownWindow ? chains[0].kind : null);
    setOpen((v) => !v);
  };
  const pick = (c: PickerChain<K>) => {
    setError(null);
    if (c.ownWindow) void go(c);
    else setChain(c.kind);
  };
  const list = current ? wallets(current.kind) : [];

  return (
    <div className="wallet-menu" ref={menuRef}>
      <button className="connect-btn" disabled={connecting} onClick={toggle} aria-expanded={open}>
        {connecting ? "Connecting..." : "Connect Wallet"}
      </button>
      {open ? (
        <div className="wallet-dropdown" role="menu">
          {current ? (
            <>
              <button className="wallet-head wallet-back" onClick={() => { setError(null); setChain(null); }}>
                <span aria-hidden="true">‹</span> {current.name} <span className="wallet-net">{current.net}</span>
              </button>
              {list.length ? (
                list.map((w) => (
                  <WalletRow key={w.id} name={w.name} icon={w.icon ? <img src={w.icon} alt="" /> : current.icon} onClick={() => go(current, w.id)} />
                ))
              ) : (
                <div className="wallet-empty">No browser wallet found</div>
              )}
              <div className="wallet-divider" />
              <WalletRow icon={<WalletConnectIcon />} name="WalletConnect" sub="Scan with your phone" onClick={() => go(current, WALLETCONNECT_ID)} />
            </>
          ) : (
            <>
              <div className="wallet-head">Choose a network</div>
              {chains.map((c) => (
                <button key={c.kind} className="wallet-row" onClick={() => pick(c)}>
                  <span className="wallet-row-icon">{c.icon}</span>
                  <span className="wallet-row-text">
                    <span className="wallet-row-name">{c.name}</span>
                  </span>
                  <span className="wallet-net">{c.net}</span>
                  <span className="wallet-chevron" aria-hidden="true">›</span>
                </button>
              ))}
            </>
          )}
          {error ? <div className="wallet-error">{error}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
