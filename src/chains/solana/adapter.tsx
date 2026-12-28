import type { ChainAdapter } from "../types";
import { PROOF_API_BASE, PROOF_NET } from "./lib/proofNet";
import { BackPanel } from "./components/BackPanel";
import { ClaimFilePanel } from "./components/ClaimFilePanel";
import { ClaimsPanel } from "./components/ClaimsPanel";
import { StakePanel } from "./components/StakePanel";
import { Unfinished } from "./components/Unfinished";
import { WalletButton } from "./components/WalletButton";
import { ClientProvider, useClient } from "./lib/client";
import { POOL } from "./lib/pool";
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

function FilePanel() {
  return (
    <div className="panel">
      <ClaimFilePanel />
      <div />
    </div>
  );
}

/** The Solana USDC pool (devnet, Kamino yield). */
export const solana: ChainAdapter = {
  id: "solana",
  Provider: ClientProvider,
  Wallet,
  Badge,
  Unfinished,
  panels: { stake: StakePanel, back: BackPanel, file: FilePanel, collect: ClaimsPanel },
  proof: { apiBase: PROOF_API_BASE, net: PROOF_NET },
};
