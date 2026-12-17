import type { AppClient, WalletKind } from "../lib/client";
import { solanaWallets } from "../../shared/solana-wallet";
import { evmWallets } from "../lib/client";
import { toFriendlyError } from "../lib/friendly-error";
import { EthereumIcon, SolanaIcon, StellarIcon } from "../../../shell/components/Icons";
import { WalletPicker } from "../../../shell/wallet/WalletPicker";
import type { PickerChain } from "../../../shell/wallet/WalletPicker";
import { POOL } from "../lib/pool";

// One Connect button, two steps (redesigned 2026-09-25): the dropdown is shell/wallet/WalletPicker.tsx
// (one copy for both pools, B52 step 3). Stellar skips step 2: the wallet kit's own window already lists
// its extensions + WalletConnect.

const KIND_LABEL: Record<WalletKind, string> = { stellar: "Stellar", evm: "Ethereum", solana: "Solana" };

const CHAINS: PickerChain<WalletKind>[] = [
  { kind: "stellar", name: "Stellar", net: POOL.stellar.short, icon: <StellarIcon />, ownWindow: true },
  { kind: "evm", name: "Ethereum", net: POOL.evm.short, icon: <EthereumIcon /> },
  { kind: "solana", name: "Solana", net: POOL.solana.short, icon: <SolanaIcon /> },
];

const walletsFor = (kind: WalletKind) =>
  (kind === "evm" ? evmWallets() : kind === "solana" ? solanaWallets() : []).map((w) => ({ id: w.id, name: w.name, icon: w.icon }));

function short(addr: string): string {
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

export function WalletButton({ client }: { client: AppClient }) {
  if (client.address && client.kind) {
    return (
      <div className="wallet-menu">
        <button className="connect-btn" onClick={() => client.disconnect()}>
          <span className="connect-kind">{KIND_LABEL[client.kind]} · </span>
          {short(client.address)} · Disconnect
        </button>
      </div>
    );
  }
  return <WalletPicker chains={CHAINS} wallets={walletsFor} connecting={client.connecting} connect={client.connect} friendly={toFriendlyError} />;
}
