// The site's own values from hq/site.toml, baked in at build time (vite.config.ts checks every key).
// Read site values from here, never type a domain, link or chain list anywhere else.
declare const __SITE__: SiteConfig;

export interface SiteConfig {
  site: { name: string; url: string; icon: string; walletconnect_project_id: string };
  hero: { headline: string; accent: string; tagline: string; max_multiple: string };
  links: { feedback: string; x: string; telegram: string; linkedin: string; github: string; bd_intake: string; calendly: string; telegram_bd: string; sandbox_web: string; api_docs: string; sdk_kit: string; sdk_widget: string };
  chains: { enabled: string[]; default: string; labels: Record<string, string>; names: Record<string, string> };
  scan: ScanCopy;
  /** Title of each page with its own address (hq/site.toml [pages]). */
  pages: { faq: string; whitepaper: string; protocols: string; integrate: string; liquidity: string; real_or_fake: string; };
  /** "Integrate ROOF" page rule values (hq/site.toml [integrate]). */
  integrate: {
    cover_after: string;
    max_covered: string;
    max_claim_txs: string;
    proof_window: string;
  };
  ethereum: { receive_gas: number };
  /** What a Stellar transaction may pay and how long it is tried (hq/site.toml [stellar]). */
  stellar: { max_fee: number; poll_secs: number; valid_secs: number; grace_secs: number };
  /** The covered wallet's send-to-yourself (hq/site.toml [proof], B52). */
  proof: { poll_secs: number; poll_secs_manual: number; path: string };
  /** The covered wallet's send options, in order (hq/site.toml [[wallets]], B52 locked v2 list). */
  wallets: Wallet[];
  /** The staker sign-in for covered wallets (hq/site.toml [signin], B52 15 Dec). */
  signin: {
    domain: string; uri: string; statement: string; nonce_seconds: number;
    stellar_memo: string; stellar_data_name: string; chain_words: Record<SignInKind, string>;
  };
  /** Shown partners only (vite.config.ts drops `show = false`), in hq/site.toml order. */
  partners: Partner[];
}

/** Hero scan bar copy (hq/site.toml [scan]). `errors` maps a backend refusal code to its line. */
export interface ScanCopy {
  label: string;
  placeholder: string;
  button: string;
  button_running: string;
  protocol_open: string;
  protocol_close: string;
  protocol_placeholder: string;
  small_print: string;
  yes: string;
  no: string;
  unsure: string;
  cover_line: string;
  protocol_note: string;
  protocol_link: string;
  errors: Record<string, string>;
}

/** Who signs a staker sign-in: a Stellar key, an EVM owner, or a Solana key (backend signer kinds). */
export type SignInKind = "evm" | "solana" | "stellar";

/** One wallet of the registry (hq/site.toml [[wallets]]): how it sends the proof on a phone, and its desktop name. */
export interface Wallet {
  id: string;
  name: string;
  chains: string[];
  phone: "send_link" | "walletconnect" | "deeplink";
  link: string;
  desktop: string;
}

export interface Partner {
  row: string;
  name: string;
  url: string;
  logo: string;
  logo_text: string;
}

export const SITE: SiteConfig = __SITE__;

/** What a wallet shows about the site when it connects (WalletConnect and the Stellar kit). */
export const WALLET_METADATA = {
  name: SITE.site.name,
  description: SITE.hero.tagline,
  url: SITE.site.url,
  icons: [SITE.site.icon],
};
