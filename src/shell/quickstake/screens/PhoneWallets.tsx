import { solanaWallets } from "../../../chains/shared/solana-wallet";
import { isPhone } from "../../proof/phoneLinks";
import { fill, Q, T } from "../hq";
import { linkWallets, openWallet } from "../phoneLink";
import type { QuickPool } from "../pool";

/** Solana wallets only, so only where Solana is the pool's own chain (founder 29 Dec: not on the Stellar pool). */
export const phoneWalletsShown = (pool: Pick<QuickPool, "native">): boolean => pool.native === "solana" && isPhone() && !solanaWallets().length;

/** On a phone, the wallet apps that open by link. Never a wallet's own browser. Everyone else connects at the top right. */
export function PhoneWallets({ pool, amount }: { pool: QuickPool; amount: string }) {
  if (!phoneWalletsShown(pool)) return null;
  const back = `${window.location.origin}${Q.page.path}?${new URLSearchParams({ chain: pool.id, amount })}`;
  return (
    <>
      {linkWallets().map((w) => (
        <button key={w.id} className="primary-action" onClick={() => openWallet(w, back, pool.net.solana.walletChain)}>
          {fill(T.start.phone, { wallet: w.name })}
        </button>
      ))}
    </>
  );
}
