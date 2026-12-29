import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { WalletConnectIcon } from "../components/Icons";
import { WALLETCONNECT_ID } from "../../chains/shared/walletconnect-id";
import { T } from "../quickstake/hq";
import { onOpenWalletList } from "./openList";
import type { Ask } from "./openList";

// The Connect dropdown, ONE copy for every pool (B52 step 3; moved from the Stellar page's WalletButton,
// redesigned 2026-09-25): step 1 picks the chain, step 2 lists that chain's wallets. A chain whose wallet
// kit has its own window (Stellar) skips step 2. Ethereum and Solana lists end with WalletConnect (phone).
// Each pool passes its chains (with its own networks) and its wallet lists.
// Connected, the same button opens a small menu: Change wallet or Disconnect. One press never disconnects (28 Dec).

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
  /** Resolves to the address the wallet gave; with `only`, any other address is not connected. */
  connect: (kind: K, walletId?: string, only?: string) => Promise<string>;
  /** The connected wallet; null = none. */
  connected: { kind: K; address: string } | null;
  disconnect: () => void;
  /** Plain words for a failed connect; `cancelled` = the user closed the wallet, say nothing. */
  friendly: (e: unknown) => { message: string; cancelled?: boolean; unknown?: boolean };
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

const short = (addr: string) => `${addr.slice(0, 4)}...${addr.slice(-4)}`;

const SAME = "Still the same address. Switch account in your wallet app, then try again.";

export function WalletPicker<K extends string>({ chains, wallets, connecting, connect, connected, disconnect, friendly }: Props<K>) {
  const [open, setOpen] = useState(false);
  /** The connected wallet's menu, before "Change wallet" was pressed. */
  const [menu, setMenu] = useState(false);
  /** "Change wallet" was pressed: the same address again means the switch didn't happen. */
  const [change, setChange] = useState(false);
  /** A box on the page opened the list for one address and hears the answer; the menu itself then says nothing. */
  const [ask, setAsk] = useState<Ask | null>(null);
  const [chain, setChain] = useState<K | null>(null);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useCloseOnOutside(open, () => setOpen(false));
  const current = chains.find((c) => c.kind === chain);

  async function goFor(a: Ask, c: PickerChain<K>, id?: string) {
    setError(null);
    setOpen(false);
    a.heard({ type: "asked" });
    try {
      a.heard({ type: "got", address: await connect(c.kind, id, a.only) });
    } catch (e) {
      const f = friendly(e);
      // Every wallet words a pressed Cancel its own way (Solflare, 29 Dec): an unknown error while connecting is a no.
      a.heard(f.cancelled || f.unknown ? { type: "refused" } : { type: "failed", message: f.message });
    }
  }

  async function go(c: PickerChain<K>, id?: string) {
    if (ask) return goFor(ask, c, id);
    setError(null);
    setOpen(false);
    try {
      const got = await connect(c.kind, id);
      if (!change || got !== connected?.address) return;
      setError(SAME);
      setMenu(true);
      setOpen(true);
    } catch (e) {
      const f = friendly(e);
      if (!f.cancelled) {
        setError(f.unknown ? T.save.refused : f.message);
        setMenu(false);
        setChain(c.ownWindow ? null : c.kind);
        setOpen(true);
      }
    }
  }

  const first = () => setChain(chains.length === 1 && !chains[0].ownWindow ? chains[0].kind : null);
  const toggle = () => {
    setError(null);
    setMenu(!!connected);
    setChange(false);
    setAsk(null);
    first();
    setOpen((v) => !v);
  };
  const openFor = (a: Ask) => {
    const c = chains.find((x) => x.kind === a.kind);
    if (!c) return;
    menuRef.current?.scrollIntoView({ block: "center" });
    setError(null);
    setMenu(false);
    setChange(false);
    setAsk(a);
    if (c.ownWindow) return void goFor(a, c);
    setChain(c.kind);
    setOpen(true);
  };
  const latest = useRef(openFor);
  latest.current = openFor;
  useEffect(() => onOpenWalletList((a) => latest.current(a)), []);
  const pick = (c: PickerChain<K>) => {
    setError(null);
    if (c.ownWindow) void go(c);
    else setChain(c.kind);
  };
  const list = current ? wallets(current.kind) : [];

  return (
    <div className="wallet-menu" ref={menuRef}>
      <button className="connect-btn" onClick={toggle} aria-expanded={open}>
        {connecting ? "Connecting..." : connected ? (
          <><span className="connect-kind">{chains.find((c) => c.kind === connected.kind)?.name} · </span>{short(connected.address)} <span aria-hidden="true">▾</span></>
        ) : "Connect Wallet"}
      </button>
      {open ? (
        <div className="wallet-dropdown" role="menu">
          {menu && connected ? (
            <>
              <button className="wallet-row" onClick={() => { setError(null); setMenu(false); setChange(true); }}>Change wallet</button>
              <button className="wallet-row" onClick={() => { setOpen(false); disconnect(); }}>Disconnect</button>
              <div className="wallet-empty">Wrong address? Switch account in your wallet app first.</div>
            </>
          ) : current ? (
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
