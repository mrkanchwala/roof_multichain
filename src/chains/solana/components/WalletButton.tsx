import type { AppClient, WalletKind } from "../lib/client";
import { solanaWallets } from "../../shared/solana-wallet";
import { evmWallets } from "../../shared/evm-wallet";
import { toFriendlyError } from "../lib/friendly-error";
import { POOL } from "../lib/pool";
import { EthereumIcon, SolanaIcon, StellarIcon } from "../../../shell/components/Icons";
import { WalletPicker } from "../../../shell/wallet/WalletPicker";
import type { PickerChain } from "../../../shell/wallet/WalletPicker";

// One Connect button, same as the Stellar page (shell/wallet/WalletPicker.tsx, one copy): pick a network,
// then a wallet. Solana wallets stake directly; Ethereum and Stellar wallets stake through the relayer
// on this pool's own networks (B52 step 3). Stellar opens its kit's window (message-signing wallets only).

const CHAINS: PickerChain<WalletKind>[] = [
  { kind: "solana", name: "Solana", net: POOL.cluster === "devnet" ? "Devnet" : "Local", icon: <SolanaIcon /> },
  { kind: "evm", name: "Ethereum", net: POOL.evm.short, icon: <EthereumIcon /> },
  { kind: "stellar", name: "Stellar", net: POOL.stellar.short, icon: <StellarIcon />, ownWindow: true },
];

const walletsFor = (kind: WalletKind) =>
  (kind === "evm" ? evmWallets() : kind === "solana" ? solanaWallets() : []).map((w) => ({ id: w.id, name: w.name, icon: w.icon }));

function short(addr: string): string {
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

export function WalletButton({ client }: { client: AppClient }) {
  if (client.address) {
    return (
      <div className="wallet-menu">
        <button
          className="connect-btn"
          onClick={() => client.disconnect()}
          aria-label={`Disconnect wallet ${client.address}`}
          title="Disconnect"
        >
          {short(client.address)}
          <span className="disc-word"> · Disconnect</span>
          <span className="disc-x" aria-hidden="true"> ✕</span>
        </button>
      </div>
    );
  }

  return <WalletPicker chains={CHAINS} wallets={walletsFor} connecting={client.connecting} connect={client.connect} friendly={toFriendlyError} />;
}
