import { lazy, Suspense, useEffect, useState } from "react";
import { SiteHeader } from "./shell/components/SiteHeader";
import { SiteFooter } from "./shell/components/SiteFooter";
import { AboutSection } from "./shell/components/AboutSection";
import { PartnersSection } from "./shell/components/PartnersSection";
import { Whitepaper } from "./shell/components/Whitepaper";
import { Protocols } from "./shell/components/Protocols";
import { Faq } from "./shell/components/Faq";
import { ScanBar } from "./shell/components/ScanBar";
import { SITE } from "./shell/lib/site";
import { HOME_PATH, PAGE_PATH, SCAN_ID, isAppPath, isHomePath, movedFromHash, scrollToFaqAnswer, setPageMeta, viewFromLocation } from "./shell/lib/links";
import type { View } from "./shell/lib/links";
import type { ChainAdapter, PoolTab } from "./chains/types";

// The Liquidity tab runs the pool model in web workers: its own chunk, loaded only when opened.
const Liquidity = lazy(() => import("./shell/liquidity/Liquidity"));
// The partner page (/integrate): its own chunk, loaded only when opened.
const Integrate = lazy(() => import("./shell/integrate/Integrate"));

// The four dapp tabs every pool has (2026-09-24); each adapter supplies the panel behind a tab.
const TABS: { id: PoolTab; label: string }[] = [
  { id: "stake", label: "Stake" },
  { id: "back", label: "Back the pool" },
  { id: "file", label: "File a claim" },
  { id: "collect", label: "Collect payout" },
];

// The home page title, as index.html sets it (read once, before any page changes it).
const HOME_TITLE = document.title;

// Sections of the main page that have their own nav link (the hash stays on the main view).
const MAIN_SECTIONS = ["about", "partners", SCAN_ID];

/** An old "#faq"-style address on the home page → its own page (B53), without adding a history entry. */
function redirectOldHash() {
  const { pathname, search, hash } = window.location;
  const moved = isHomePath(pathname) ? movedFromHash(hash) : null;
  if (moved) history.replaceState(null, "", moved.path + search + moved.hash);
}

function currentView(): View {
  return viewFromLocation(window.location.pathname);
}

/** A click on a link to this app's own page or section: no page load, the pool's ?chain= stays. */
function appLinkTarget(e: MouseEvent): URL | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = (e.target as Element | null)?.closest?.("a");
  if (!a || a.target || a.hasAttribute("download")) return null;
  const url = new URL(a.href, window.location.href);
  // A link that sets ?chain= (the pool switcher) must load that pool's code: leave it to the browser.
  if (url.origin !== window.location.origin || url.search || !isAppPath(url.pathname)) return null;
  return url;
}

/** Address → page (/faq, /whitepaper, /protocols, /integrate, /liquidity; old # links redirect), so each page can be
 *  linked and indexed and back works. `go` moves to another address inside the app. */
function useView(): [View, (href: string) => void] {
  const [nav, setNav] = useState(() => {
    redirectOldHash();
    return { view: currentView(), n: 0 };
  });

  useEffect(() => {
    const sync = () => {
      redirectOldHash();
      setNav((p) => ({ view: currentView(), n: p.n + 1 }));
    };
    const onClick = (e: MouseEvent) => {
      const url = appLinkTarget(e);
      if (!url) return;
      e.preventDefault();
      history.pushState(null, "", url.pathname + window.location.search + url.hash);
      sync();
    };
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
      document.removeEventListener("click", onClick);
    };
  }, []);

  // After each move: a home-page section link ("/#about") lands on it, "/faq#<id>" on that answer,
  // anything else starts at the top.
  useEffect(() => {
    setPageMeta(nav.view, SITE.pages, SITE.site.url, HOME_TITLE);
    const { hash } = window.location;
    const section = MAIN_SECTIONS.find((id) => hash === `#${id}`);
    if (nav.view === "main" && section) {
      document.getElementById(section)?.scrollIntoView();
    } else if (nav.view === "faq" && scrollToFaqAnswer(hash)) {
      // landed on that answer
    } else {
      window.scrollTo(0, 0);
    }
  }, [nav]);

  const go = (href: string) => {
    history.pushState(null, "", href + window.location.search);
    setNav((p) => ({ view: currentView(), n: p.n + 1 }));
  };

  return [nav.view, go];
}

/** Whitepaper, FAQ and For protocols are the same for every pool: no switcher, no pool-specific copy (founder 16 Nov). */
function ExplainerPage({ view, onBack }: { view: View; onBack: () => void }) {
  if (view === "whitepaper") return <Whitepaper onBack={onBack} />;
  if (view === "protocols") return <Protocols onBack={onBack} />;
  if (view === "integrate")
    return (
      <Suspense fallback={null}>
        <Integrate onBack={onBack} />
      </Suspense>
    );
  return <Faq onBack={onBack} />;
}

/** The pool switcher (B42): one button per enabled chain, hidden when only one is enabled. Switching loads
 *  the other pool's page (`?chain=`), so its own wallet code loads. Shown on the home page only, under the
 *  pool box (B52 spec §8). */
function ChainSwitcher({ current }: { current: string }) {
  if (SITE.chains.enabled.length < 2) return null;
  const href = (id: string) => `${HOME_PATH}?chain=${id}`;
  return (
    <div className="chain-switch" role="group" aria-label="Pool">
      {SITE.chains.enabled.map((id) => (
        <a key={id} href={href(id)} className={`chain-opt${id === current ? " active" : ""}`} aria-current={id === current}>
          {SITE.chains.labels[id]}
        </a>
      ))}
    </div>
  );
}

function Dapp({ adapter, tab, setTab }: { adapter: ChainAdapter; tab: PoolTab; setTab: (t: PoolTab) => void }) {
  const Panel = adapter.panels[tab];
  return (
    <section className="dapp">
      <div className="wrap">
        <div className="dapp-shell">
          <div className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={`tab${tab === t.id ? " active" : ""}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <Panel />
        </div>
      </div>
    </section>
  );
}

export default function App({ adapter }: { adapter: ChainAdapter }) {
  const [view, go] = useView();
  // Held here, not in Dapp, so the chosen tab survives a visit to the FAQ or whitepaper.
  const [tab, setTab] = useState<PoolTab>("stake");
  const { Badge, Wallet, Hero, Numbers } = adapter;

  const backToApp = () => go(HOME_PATH);

  const header = <SiteHeader wallet={<Wallet />} view={view} />;

  if (view === "liquidity") {
    return (
      <>
        <Badge />
        {header}
        <Suspense fallback={null}>
          <Liquidity />
        </Suspense>
        <PartnersSection />
        <SiteFooter />
      </>
    );
  }

  if (view !== "main") {
    return (
      <>
        <Badge />
        {header}
        <ExplainerPage view={view} onBack={backToApp} />
      </>
    );
  }

  return (
    <>
      <Badge />
      {header}

      {/* B52 spec §8: the pitch on the left, the scanner on the right; the pool box under them; the pool
          switcher and the reading links under the box; "What is SAFU?" after that. Stacked on a phone. */}
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-pitch">
            <h1>
              {SITE.hero.headline}
              <br />
              <em>{SITE.hero.accent}</em>
            </h1>
            <p className="hero-tagline">{SITE.hero.tagline}</p>
          </div>
          <div className="hero-scan">
            <ScanBar />
          </div>
        </div>
      </section>

      <Dapp adapter={adapter} tab={tab} setTab={setTab} />

      <div className="wrap pool-meta">
        <ChainSwitcher current={adapter.id} />
        <div className="hero-links">
          <a href={PAGE_PATH.faq}>
            Read the FAQ <span>→</span>
          </a>
          <a href={PAGE_PATH.whitepaper}>
            Read the whitepaper <span>→</span>
          </a>
        </div>
      </div>

      <section className="what-safu">
        <div className="wrap">
          <h2>What is SAFU?</h2>
          <Hero />
          <p className="what-who">
            <b>Who it covers:</b> private wallets · treasury wallets · AI agent wallets · smart contract exploits
            (in progress, after the audit)
          </p>
        </div>
      </section>

      <Numbers />

      <AboutSection />

      <PartnersSection />

      <SiteFooter />
    </>
  );
}
