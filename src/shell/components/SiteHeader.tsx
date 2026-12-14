import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { LinkedInIcon, TelegramIcon, XIcon } from "./Icons";
import { HOME_PATH, LINKS, LIQUIDITY_HREF, PAGE_PATH, homeSectionHref } from "../lib/links";
import type { View } from "../lib/links";

const NAV: { label: string; href: string; view?: View; external?: boolean }[] = [
  { label: "FAQ", href: PAGE_PATH.faq, view: "faq" },
  { label: "Whitepaper", href: PAGE_PATH.whitepaper, view: "whitepaper" },
  { label: "Liquidity", href: LIQUIDITY_HREF, view: "liquidity" },
  { label: "About", href: homeSectionHref("about") },
  { label: "For protocols", href: PAGE_PATH.protocols, view: "protocols" },
  { label: "Partners", href: homeSectionHref("partners") },
  { label: "Feedback", href: LINKS.feedback, external: true },
];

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

  const links = NAV.map((n) => (
    <a
      key={n.label}
      href={n.href}
      className={n.view && n.view === view ? "active" : undefined}
      onClick={() => setMenuOpen(false)}
      {...(n.external ? EXT : {})}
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
