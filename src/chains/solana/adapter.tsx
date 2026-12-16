import type { ChainAdapter } from "../types";
import { SITE } from "../../shell/lib/site";
import { PROOF_API_BASE, PROOF_NET } from "./lib/proofNet";
import { BackPanel } from "./components/BackPanel";
import { ClaimFilePanel } from "./components/ClaimFilePanel";
import { ClaimsPanel } from "./components/ClaimsPanel";
import { StakePanel } from "./components/StakePanel";
import { WalletButton } from "./components/WalletButton";
import { ClientProvider, useClient } from "./lib/client";
import { POOL } from "./lib/pool";
import { fmtUsdc, stakeBounds } from "./lib/reads";
import { usePool } from "./lib/usePool";

// The Solana pool (B42 one site, B52 16 Dec): the Solana USDC pool under audit (safu_solana tag
// audit-freeze-2026-11-18, program in config/solana.idl.json) on devnet, with B54's live values and B52's
// shared covered-wallet flow. Replaces the Colosseum SOL pool that solana.safustaking.com served (founder 16 Dec).

const NET = POOL.cluster === "devnet" ? "Solana devnet" : "a local Solana test chain";

function Wallet() {
  return <WalletButton client={useClient()} />;
}

/** Shown only when the pool can't be read (founder, 2026-10-01: no standing devnet/demo banner). */
function Badge() {
  const { error } = usePool();
  return error ? <div className="devnet-badge">The pool isn't reachable on {NET} right now</div> : null;
}

function Hero() {
  return (
    <p>
      A shared USDC pool on Solana. Cover wallets on Solana, Ethereum or Stellar. If crypto is stolen through
      phishing, a bad approval or a stolen key, the payout lands automatically, up to {SITE.hero.max_multiple} your stake. While it
      waits, most of the pool's USDC is lent on Kamino, and stakers share the yield.
    </p>
  );
}

function FilePanel() {
  return (
    <div className="panel">
      <ClaimFilePanel />
      <div />
    </div>
  );
}

function Numbers() {
  const { pool } = usePool();
  const stats = [
    { v: pool ? fmtUsdc(pool.total_staked) : "--", k: "USDC staked" },
    { v: pool ? pool.total_stakers.toString() : "--", k: "Stakers" },
    { v: pool ? fmtUsdc(pool.total_backed) : "--", k: "USDC backing" },
    { v: pool ? fmtUsdc(stakeBounds(pool).max) : "--", k: "Max stake (USDC)" },
  ];
  return (
    <section className="numbers">
      <div className="wrap">
        <h2>The pool</h2>
        <div className="sub">Live numbers, read straight from the pool on {NET}.</div>
        <div className="stat-grid">
          {stats.map((s) => (
            <div className="stat-card" key={s.k}>
              <div className="v">{s.v}</div>
              <div className="k">{s.k}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The Solana USDC pool (devnet, Kamino yield). */
export const solana: ChainAdapter = {
  id: "solana",
  Provider: ClientProvider,
  Wallet,
  Badge,
  Hero,
  panels: { stake: StakePanel, back: BackPanel, file: FilePanel, collect: ClaimsPanel },
  Numbers,
  proof: { apiBase: PROOF_API_BASE, net: PROOF_NET },
};
