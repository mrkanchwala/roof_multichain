import { SITE } from "../lib/site";
import type { PhoneWallet } from "../lib/site";
import type { ProofChain } from "./types";

/** A phone or tablet: no browser extensions, so the send happens in a wallet app. */
export function isPhone(ua: string = navigator.userAgent): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/** The proof page for this check. `pool` is the page's ?chain= (which pool's API holds the check). */
export function proveUrl(code: string, pool?: string | null): string {
  const base = `${SITE.site.url.replace(/\/$/, "")}${SITE.proof.path}/${code}`;
  return pool ? `${base}?chain=${encodeURIComponent(pool)}` : base;
}

/** One link per phone wallet that handles `chain`, each opening the proof page inside that app. */
export function phoneLinks(chain: ProofChain, url: string, wallets: PhoneWallet[] = SITE.proof.phone_wallets) {
  const fill = (link: string) =>
    link
      .replace("{url}", encodeURIComponent(url))
      .replace("{bare}", url.replace(/^https:\/\//, ""))
      .replace("{ref}", encodeURIComponent(SITE.site.url));
  return wallets.filter((w) => w.chains.includes(chain)).map((w) => ({ id: w.id, name: w.name, href: fill(w.link) }));
}

/** The code in a /prove/<code> address, or null. */
export function codeFromPath(pathname: string): string | null {
  const m = pathname.match(new RegExp(`^${SITE.proof.path}/([0-9a-f]{32})/?$`));
  return m ? m[1] : null;
}
