import { SITE } from "../lib/site";
import type { Wallet } from "../lib/site";
import type { ProofChain, ProofNet, ProofTarget } from "./types";
import { isEvm } from "./types";
import { baseUnits } from "./units";

// B52 (spec §9, founder 16 Dec): the covered wallet's send options come from ONE list (hq/site.toml
// [[wallets]]), in its order. No in-app wallet browsers: a phone button opens the wallet's own send
// screen (send link), WalletConnect, or the wallet's own deeplink (shell/wallet/).

/** A phone or tablet: no browser extensions, so the send happens in a wallet app. */
export function isPhone(ua: string = navigator.userAgent): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/** The proof page for this check. `pool` is the page's ?chain= (which pool's API holds the check). */
export function proveUrl(code: string, pool?: string | null): string {
  const base = `${SITE.site.url.replace(/\/$/, "")}${SITE.proof.path}/${code}`;
  return pool ? `${base}?chain=${encodeURIComponent(pool)}` : base;
}

/** The registry's wallets for this chain, in its order. */
export function walletsFor(chain: ProofChain, wallets: Wallet[] = SITE.wallets): Wallet[] {
  return wallets.filter((w) => w.chains.includes(chain));
}

/** A `send_link` wallet's pre-filled send (MetaMask EIP-681: to@chainId, value in wei). */
export function sendLink(w: Wallet, target: ProofTarget, net: ProofNet): string | null {
  if (w.phone !== "send_link" || !isEvm(target.chain)) return null;
  return w.link
    .replace("{to}", target.wallet)
    .replace("{chain_id}", String(net.evmChainId[target.chain]))
    .replace("{value}", baseUnits(target.chain, target.amount).toString());
}

/** The chain's standard payment link for the self-send, shown as the desktop QR code (a phone wallet that
 *  scans it opens a pre-filled send): EIP-681, Solana Pay, SEP-7. */
export function payUri(target: ProofTarget, net: ProofNet): string {
  if (isEvm(target.chain)) {
    return `ethereum:${target.wallet}@${net.evmChainId[target.chain]}?value=${baseUnits(target.chain, target.amount).toString()}`;
  }
  if (target.chain === "solana") return `solana:${target.wallet}?amount=${encodeURIComponent(target.amount)}`;
  const q = new URLSearchParams({ destination: target.wallet, amount: target.amount });
  if (net.stellar) q.set("network_passphrase", net.stellar.passphrase);
  return `web+stellar:pay?${q.toString()}`;
}

/** The code in a /prove/<code> address, or null. */
export function codeFromPath(pathname: string): string | null {
  const m = pathname.match(new RegExp(`^${SITE.proof.path}/([0-9a-f]{32})/?$`));
  return m ? m[1] : null;
}

/** Desktop buttons in registry order: the listed wallets first, then any other extension the browser has. */
export function byRegistry<T extends { name: string }>(found: T[], chain: ProofChain, wallets: Wallet[] = SITE.wallets): T[] {
  const order = walletsFor(chain, wallets).map((w) => w.desktop.toLowerCase());
  const rank = (t: T) => {
    const i = order.findIndex((d) => t.name.toLowerCase().startsWith(d));
    return i < 0 ? order.length : i;
  };
  return [...found].sort((a, b) => rank(a) - rank(b));
}
