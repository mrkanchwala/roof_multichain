import type { ReactNode } from "react";
import { solanaWallets } from "../../../chains/shared/solana-wallet";
import { isPhone } from "../../proof/phoneLinks";
import { fill, Q, T } from "../hq";
import { linkWallets, openWallet } from "../phoneLink";
import type { QuickPool } from "../pool";

/** The Connect button, and on a phone the wallet apps that open by link. Never a wallet's own browser. */
export function PhoneWallets({ pool, amount, children }: { pool: QuickPool; amount: string; children: ReactNode }) {
  if (!isPhone() || solanaWallets().length) return <>{children}</>;
  const back = `${window.location.origin}${Q.page.path}?${new URLSearchParams({ chain: pool.id, amount })}`;
  return (
    <>
      {linkWallets().map((w) => (
        <button key={w.id} className="primary-action" onClick={() => openWallet(w, back, pool.net.solana.walletChain)}>
          {fill(T.start.phone, { wallet: w.name })}
        </button>
      ))}
      <div className="quick-gap">{children}</div>
    </>
  );
}
