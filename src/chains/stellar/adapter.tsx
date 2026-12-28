import type { ChainAdapter } from "../types";
import { PROOF_API_BASE, PROOF_NET } from "./lib/proofNet";
import { BackPanel } from "./components/BackPanel";
import { ClaimFilePanel } from "./components/ClaimFilePanel";
import { ClaimsPanel } from "./components/ClaimsPanel";
import { StakePanel } from "./components/StakePanel";
import { Unfinished } from "./components/Unfinished";
import { WalletButton } from "./components/WalletButton";
import { ClientProvider, useClient } from "./lib/client";
import type { AppClient } from "./lib/client";
import { isLive } from "./lib/soroban";

function Wallet() {
  return <WalletButton client={useClient<AppClient>()} />;
}

function Badge() {
  return isLive() ? null : <div className="devnet-badge">Testnet shell, contract not deployed yet</div>;
}

function FilePanel() {
  return (
    <div className="panel">
      <ClaimFilePanel />
      <div />
    </div>
  );
}

/** The Stellar pool (USDC on Stellar; Ethereum and Solana wallets stake in over CCTP). */
export const stellar: ChainAdapter = {
  id: "stellar",
  Provider: ClientProvider,
  Wallet,
  Badge,
  Unfinished,
  panels: { stake: StakePanel, back: BackPanel, file: FilePanel, collect: ClaimsPanel },
  proof: { apiBase: PROOF_API_BASE, net: PROOF_NET },
};
