import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { LinkedInIcon, TelegramIcon, XIcon } from "./Icons";
import { HOME_PATH, LINKS, LIQUIDITY_HREF, PAGES_OFF, PAGE_PATH, homeSectionHref } from "../lib/links";
import type { PageView, View } from "../lib/links";

// Order: founder 23 Dec (B64). FAQ, Whitepaper and Feedback are in the footer of every page.
const NAV: { label: string; href: string; view?: PageView }[] = [
  { label: "About", href: homeSectionHref("about") },
  { label: "Liquidity", href: LIQUIDITY_HREF, view: "liquidity" },
  { label: "Real or fake?", href: PAGE_PATH.real_or_fake, view: "real_or_fake" },
  { label: "Protocols", href: PAGE_PATH.protocols, view: "protocols" },
  { label: "Partners", href: homeSectionHref("partners") },
];
const SHOWN = NAV.filter((n) => !n.view || !PAGES_OFF.includes(n.view));

const EXT = { target: "_blank", rel: "noopener noreferrer" } as const;

/** `wallet` is the active pool's wallet button (the chain adapter's), so the header holds no chain code. */
export function SiteHeader({ wallet, view }: { wallet: ReactNode; view: View }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the small-screen menu on any click outside it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const links = SHOWN.map((n) => (
    <a
      key={n.label}
      href={n.href}
      className={n.view && n.view === view ? "active" : undefined}
      onClick={() => setMenuOpen(false)}
    >
      {n.label}
    </a>
  ));

  return (
    <header>
      <div className="wrap">
        <a className="logo" href={HOME_PATH} aria-label="SAFU Staking home">
          <img src="/logo.png" alt="SAFU" />
          <span className="name">SAFU Staking</span>
          <span className="fam">Multichain</span>
        </a>
        <div className="header-right">
          <nav className="site-nav">{links}</nav>
          <div className="nav-menu" ref={menuRef}>
            <button className="secondary-action" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
              Menu
            </button>
            {menuOpen ? <div className="wallet-dropdown nav-dropdown">{links}</div> : null}
          </div>
          <div className="social">
            <a href={LINKS.x} aria-label="SAFU on X" title="X" {...EXT}>
              <XIcon />
            </a>
            <a href={LINKS.telegram} aria-label="SAFU on Telegram" title="Telegram" {...EXT}>
              <TelegramIcon />
            </a>
            <a href={LINKS.linkedin} aria-label="SAFU on LinkedIn" title="LinkedIn" {...EXT}>
              <LinkedInIcon />
            </a>
          </div>
          {wallet}
        </div>
      </div>
    </header>
  );
}
