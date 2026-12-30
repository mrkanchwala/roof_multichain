import { useEffect, useRef, useState } from "react";

import { faqAnswerHref, FAQ_ANSWER } from "../lib/links";
import type { Wallet } from "../lib/site";
import { shortAddr } from "../components/StakeSteps";
import { byRegistry, isPhone, payUri, sendLink, walletsFor } from "./phoneLinks";
import { proofWallets, proofWalletsSettled, sendProof } from "./send";
import { sendFailureText, waitingText, wrongAccountText } from "./sendError";
import type { ProofNet, ProofTarget, ProofWallet } from "./types";
import { WrongAccount } from "./types";
import { usePoll } from "./usePoll";

type Props = {
  target: ProofTarget;
  net: ProofNet;
  /** The page's ?chain= (which pool holds the check), for the proof page link. */
  pool?: string | null;
  /** Asks the backend once; true when the wallet is now registered. */
  confirm: (proofTx?: string | null) => Promise<boolean>;
  /** Absent in the B52 flow: a row that needs proof stays listed until it's covered or expires. */
  onCancel?: () => void;
  /** The wallet sent it (its tx id): the row shows "Checking your send…" (B52). */
  onSent?: (proofTx: string) => void;
  /** A send that already happened (a Phantom/Solflare deeplink return), or its error. */
  resumed?: { tx: string } | { error: string } | null;
};

const CHAIN_NAME: Record<ProofTarget["chain"], string> = { solana: "Solana", eth: "Ethereum", sepolia: "Ethereum", stellar: "Stellar" };
const go = (href: string) => window.location.assign(href);

/**
 * The covered wallet sends the tiny amount to itself (B52 spec §9): on a computer, its extension in one click
 * (registry order), then a QR code, then copy; on a phone, the registry's buttons open the wallet itself
 * (send link, WalletConnect or its own deeplink). Never an in-app wallet browser.
 */
export function ProofBox({ target, net, pool, confirm, onCancel, onSent, resumed }: Props) {
  const phone = isPhone();
  const [wallets, setWallets] = useState<ProofWallet[]>(() => byRegistry(proofWallets(target.chain), target.chain));
  const [tx, setTx] = useState<string | null>(resumed && "tx" in resumed ? resumed.tx : null);
  const [sending, setSending] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(resumed ? ("tx" in resumed ? "Sent. Checking your send…" : resumed.error) : null);
  const [more, setMore] = useState(false);
  // Extensions announce themselves a moment after load: list them again once.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      proofWalletsSettled(target.chain, net).then((found) => {
        if (live) setWallets(byRegistry(found, target.chain));
      }).catch(() => undefined);
    }, 600);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [target.chain]);
  usePoll(true, tx !== null, target.expiresAt, () => confirm(tx));
  // Wrong account in the wallet: wait for the switch, then send by itself (one watcher at a time).
  const stopWatch = useRef<(() => void) | null>(null);
  const unwatch = () => {
    stopWatch.current?.();
    stopWatch.current = null;
  };
  useEffect(() => unwatch, []);
  useEffect(() => {
    if (resumed && "tx" in resumed) {
      onSent?.(resumed.tx);
      confirm(resumed.tx).catch(() => false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the send the page came back with
  }, []);

  async function run(id: string, name: string, send: () => Promise<string | null>) {
    unwatch();
    setMsg(null);
    setSending(id);
    try {
      const sent = await send();
      if (!sent) return; // the page is opening the wallet (deeplink): it comes back here
      setTx(sent);
      onSent?.(sent);
      setMsg("Sent. Checking your send…");
      await confirm(sent).catch(() => false);
    } catch (e) {
      console.warn("proof send failed", e);
      if (e instanceof WrongAccount) {
        setMsg(wrongAccountText(e, name, shortAddr));
        if (e.watch) stopWatch.current = e.watch(() => void run(id, name, send));
      } else {
        setMsg(sendFailureText(e));
      }
    } finally {
      setSending(null);
    }
  }

  const extension = (w: ProofWallet) => run(w.id, w.name, () => sendProof(w.id, target, net));
  const appSend = (w: Wallet) =>
    run(w.id, w.name, async () => {
      if (w.phone === "walletconnect") {
        const { sendOverWalletConnect } = await import("../wallet/wcSend");
        return sendOverWalletConnect(w, target, net, go);
      }
      const { startDeeplink } = await import("../wallet/deeplinkSession");
      startDeeplink(w, target, net, pool ?? null, go);
      return null;
    });

  const name = CHAIN_NAME[target.chain];
  const onPhoneApps = phone && wallets.length === 0;
  return (
    <div className="step-pending">
      <div className="k">Prove this {name} wallet is yours</div>
      <b>{shortAddr(target.wallet)}</b> sends <b>{target.amount} {target.asset}</b> to itself. Only the network fee
      leaves it. <a href={faqAnswerHref(FAQ_ANSWER.addCovered)}>Why?</a>
      {wallets.map((w) => (
        <button key={w.id} className="primary-action proof-wallet" disabled={sending !== null} onClick={() => extension(w)}>
          {w.icon ? <img src={w.icon} alt="" width={18} height={18} /> : null}
          {sending === w.id ? `Confirm in ${w.name}…` : `Send from ${w.name}`}
        </button>
      ))}
      {onPhoneApps ? <AppButtons target={target} net={net} sending={sending} onSend={appSend} onLink={(w) => setMsg(`Approve the send in ${w.name}, then come back. This page checks by itself.`)} /> : null}
      {sending !== null && !msg ? <div className="step-hint">{waitingText(wallets.find((w) => w.id === sending)?.name)}</div> : null}
      {msg ? <div className="step-hint">{msg}</div> : null}
      {!phone ? <Qr target={target} net={net} /> : null}
      <ManualSend target={target} open={more || (wallets.length === 0 && !onPhoneApps)} onOpen={() => setMore(true)} />
      <div className="step-hint">This page checks by itself every few seconds.{expiry(target.expiresAt)}</div>
      {onCancel ? <button className="secondary-action proof-wallet" onClick={onCancel}>Cancel</button> : null}
    </div>
  );
}

function expiry(at?: number | null): string {
  return at ? ` Expires ${new Date(at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}.` : "";
}

/** A phone with no wallet in this browser: one button per registry wallet of the chain, each opening that app. */
function AppButtons({ target, net, sending, onSend, onLink }: {
  target: ProofTarget; net: ProofNet; sending: string | null; onSend: (w: Wallet) => void; onLink: (w: Wallet) => void;
}) {
  return (
    <>
      {walletsFor(target.chain).map((w) => {
        const link = sendLink(w, target, net);
        if (link) {
          return <a key={w.id} className="primary-action proof-wallet" href={link} onClick={() => onLink(w)}>Send from {w.name}</a>;
        }
        if (w.phone === "deeplink" && !target.code) return null;
        return (
          <button key={w.id} className="primary-action proof-wallet" disabled={sending !== null} onClick={() => onSend(w)}>
            {sending === w.id ? `Approve in ${w.name}…` : `Send from ${w.name}`}
          </button>
        );
      })}
    </>
  );
}

/** Desktop: the chain's payment link as a QR code, for a phone wallet to scan (a pre-filled send). */
function Qr({ target, net }: { target: ProofTarget; net: ProofNet }) {
  const [src, setSrc] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || src) return;
    import("qrcode").then((q) => q.toDataURL(payUri(target, net), { margin: 1, width: 180 })).then(setSrc, () => setSrc(null));
  }, [open, src, target, net]);
  if (!open) return <div className="step-hint"><button className="step-link inline" onClick={() => setOpen(true)}>Scan with your phone</button></div>;
  return (
    <div className="proof-qr">
      {src ? <img src={src} alt="QR code of the send" width={180} height={180} /> : null}
      <div className="step-hint">Scan it with the wallet app that holds {shortAddr(target.wallet)}.</div>
    </div>
  );
}

/** The fallback for any wallet: copy the amount and the address. */
function ManualSend({ target, open, onOpen }: { target: ProofTarget; open: boolean; onOpen: () => void }) {
  if (!open) {
    return <div className="step-hint"><button className="step-link inline" onClick={onOpen}>Send it another way</button></div>;
  }
  return (
    <div className="step-hint">
      In your wallet, send exactly <b>{target.amount} {target.asset}</b> to <b>{shortAddr(target.wallet)}</b> (itself).{" "}
      <Copy label="Copy amount" text={target.amount} /> <Copy label="Copy address" text={target.wallet} />
    </div>
  );
}

function Copy({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => setDone(true), () => {});
  return <button type="button" className="step-link inline" onClick={copy}>{done ? "Copied" : label}</button>;
}
