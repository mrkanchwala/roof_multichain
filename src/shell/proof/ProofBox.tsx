import { useEffect, useMemo, useState } from "react";

import { faqAnswerHref, FAQ_ANSWER } from "../lib/links";
import { shortAddr } from "../components/StakeSteps";
import { isPhone, phoneLinks, proveUrl } from "./phoneLinks";
import { proofWallets, sendProof } from "./send";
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
};

const CHAIN_NAME: Record<ProofTarget["chain"], string> = { solana: "Solana", eth: "Ethereum", sepolia: "Ethereum", stellar: "Stellar" };

/** The covered wallet sends the tiny amount to itself, from its own confirm, in one click. */
export function ProofBox({ target, net, pool, confirm, onCancel, onSent }: Props) {
  const [wallets, setWallets] = useState<ProofWallet[]>(() => proofWallets(target.chain));
  const [tx, setTx] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  // Extensions announce themselves a moment after load: list them again once.
  useEffect(() => {
    const t = setTimeout(() => setWallets(proofWallets(target.chain)), 600);
    return () => clearTimeout(t);
  }, [target.chain]);
  usePoll(true, tx !== null, target.expiresAt, () => confirm(tx));

  async function send(w: ProofWallet) {
    setMsg(null);
    setSending(w.id);
    try {
      const id = await sendProof(w.id, target, net);
      setTx(id);
      onSent?.(id);
      setMsg("Sent. Checking your send…");
      await confirm(id).catch(() => false);
    } catch (e) {
      setMsg(e instanceof WrongAccount
        ? `Switch to ${shortAddr(target.wallet)} in ${w.name}, then click again.`
        : "The wallet didn't send it. Try again, or send it another way below.");
    } finally {
      setSending(null);
    }
  }

  const name = CHAIN_NAME[target.chain];
  return (
    <div className="step-pending">
      <div className="k">Confirm this {name} wallet is yours</div>
      <b>{shortAddr(target.wallet)}</b> sends <b>{target.amount} {target.asset}</b> to itself. One confirm in your
      wallet; nothing leaves it except the network fee.{" "}
      <a href={faqAnswerHref(FAQ_ANSWER.addCovered)}>Why?</a>
      <WalletButtons wallets={wallets} sending={sending} onSend={send} />
      {wallets.length === 0 && target.code ? <PhoneButtons target={target} pool={pool} /> : null}
      {msg ? <div className="step-hint">{msg}</div> : null}
      <ManualSend target={target} open={manual || wallets.length === 0} onOpen={() => setManual(true)} />
      <div className="step-hint">This page checks by itself every few seconds.{expiry(target.expiresAt)}</div>
      {onCancel ? <button className="secondary-action" style={{ width: "100%", marginTop: 8 }} onClick={onCancel}>Cancel</button> : null}
    </div>
  );
}

function expiry(at?: number | null): string {
  return at ? ` Expires ${new Date(at * 1000).toLocaleTimeString()}.` : "";
}

function WalletButtons({ wallets, sending, onSend }: { wallets: ProofWallet[]; sending: string | null; onSend: (w: ProofWallet) => void }) {
  return (
    <>
      {wallets.map((w) => (
        <button key={w.id} className="primary-action proof-wallet" style={{ width: "100%", marginTop: 8 }}
          disabled={sending !== null} onClick={() => onSend(w)}>
          {w.icon ? <img src={w.icon} alt="" width={18} height={18} /> : null}
          {sending === w.id ? `Confirm in ${w.name}…` : `Send from ${w.name}`}
        </button>
      ))}
    </>
  );
}

/** A phone with no wallet in this browser: open the proof page inside the wallet app that holds it. */
function PhoneButtons({ target, pool }: { target: ProofTarget; pool?: string | null }) {
  const links = useMemo(() => (target.code ? phoneLinks(target.chain, proveUrl(target.code, pool)) : []), [target, pool]);
  if (!isPhone() || links.length === 0) return null;
  return (
    <>
      {links.map((l) => (
        <a key={l.id} className="primary-action proof-wallet" style={{ width: "100%", marginTop: 8 }} href={l.href}>
          Open in {l.name}
        </a>
      ))}
    </>
  );
}

/** The old way, kept for wallets the page can't reach: copy the amount and the address. */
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
