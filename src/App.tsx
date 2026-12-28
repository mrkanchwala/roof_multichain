import { lazy, Suspense, useEffect, useState } from "react";
import { SiteHeader } from "./shell/components/SiteHeader";
import { SiteFooter } from "./shell/components/SiteFooter";
import { AboutSection } from "./shell/components/AboutSection";
import { PartnersSection } from "./shell/components/PartnersSection";
import { Whitepaper } from "./shell/components/Whitepaper";
import { Protocols } from "./shell/components/Protocols";
import { Faq } from "./shell/components/Faq";
import { SITE } from "./shell/lib/site";
import { HOME_PATH, isAppPath, isHomePath, movedFromHash, scrollToFaqAnswer, setPageMeta, viewFromLocation } from "./shell/lib/links";
import type { View } from "./shell/lib/links";
import type { ChainAdapter, PoolTab } from "./chains/types";
import { CHAIN_LOGO } from "./shell/components/Icons";
import { QuickSlot } from "./shell/quickstake/QuickSlot";
import { PoolTabContext } from "./shell/lib/poolTab";
import { UnsavedLine } from "./shell/quickstake/UnsavedLine";

// The Liquidity tab runs the pool model in web workers: its own chunk, loaded only when opened.
const Liquidity = lazy(() => import("./shell/liquidity/Liquidity"));
// The partner page (/integrate): its own chunk, loaded only when opened.
const Integrate = lazy(() => import("./shell/integrate/Integrate"));

// "Real theft or fake?" (/real-or-fake, B64): its own chunk, loaded only when opened.
const RealOrFake = lazy(() => import("./shell/real-or-fake/RealOrFake"));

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
const MAIN_SECTIONS = ["about", "partners"];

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

/** Address → page (/faq, /whitepaper, /protocols, /integrate, /liquidity, /real-or-fake; old # links redirect), so each page can be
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

/** The pool switcher (B42): one floating chain logo per enabled pool, left of the pool box (founder 16 Dec):
 *  grey when not chosen, the chain's own colour when chosen. Switching loads the other pool's page
 *  (`?chain=`), so its own wallet code loads. Hidden when only one pool is enabled. */

function ChainSwitcher({ current }: { current: string }) {
  if (SITE.chains.enabled.length < 2) return null;
  const href = (id: string) => `${HOME_PATH}?chain=${id}`;
  return (
    <nav className="chain-logos" aria-label="Pool">
      {SITE.chains.enabled.map((id) => (
        <a key={id} href={href(id)} data-chain={id} className={`chain-logo${id === current ? " active" : ""}`}
          aria-current={id === current} aria-label={SITE.chains.labels[id]} title={SITE.chains.labels[id]}>
          {CHAIN_LOGO[id] ? <img src={CHAIN_LOGO[id]} alt="" /> : SITE.chains.labels[id]}
        </a>
      ))}
    </nav>
  );
}

function Dapp({ adapter, tab, setTab }: { adapter: ChainAdapter; tab: PoolTab; setTab: (t: PoolTab) => void }) {
  const Panel = adapter.panels[tab];
  return (
    <section className="dapp">
      <div className="wrap pool-stage">
        <ChainSwitcher current={adapter.id} />
        <div className="dapp-shell pool-col">
          <div className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={`tab${tab === t.id ? " active" : ""}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          {tab === "stake" ? null : <UnsavedLine pool={adapter.id} onOpen={() => setTab("stake")} />}
          <adapter.Unfinished />
          <PoolTabContext.Provider value={setTab}>
            <QuickSlot adapter={adapter} shown={tab === "stake"} />
            {tab === "stake" ? null : <Panel />}
          </PoolTabContext.Provider>
        </div>
      </div>
    </section>
  );
}

export default function App({ adapter }: { adapter: ChainAdapter }) {
  const [view, go] = useView();
  // Held here, not in Dapp, so the chosen tab survives a visit to the FAQ or whitepaper.
  const [tab, setTab] = useState<PoolTab>("stake");
  const { Badge, Wallet } = adapter;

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

  if (view === "real_or_fake") {
    return (
      <>
        <Badge />
        {header}
        <Suspense fallback={null}>
          <RealOrFake />
        </Suspense>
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
        <SiteFooter />
      </>
    );
  }

  return (
    <>
      <Badge />
      {header}

      {/* Founder 23 Dec (B64): the pitch runs the full width, the scanner is on /real-or-fake; the pool box in one
          narrower centred column with the chain logos floating at its left; no reading links under the box (the header has FAQ and
          Whitepaper). No short "What is ROOF?" or pool-numbers section: the About section says it and the box
          shows the numbers. Stacked on a phone. */}
      <section className="hero">
        <div className="wrap">
          <h1>
            {SITE.hero.headline} <em>{SITE.hero.accent}</em>
          </h1>
          <p className="hero-tagline">{SITE.hero.tagline}</p>
        </div>
      </section>


      <Dapp adapter={adapter} tab={tab} setTab={setTab} />



      <AboutSection />

      <PartnersSection />

      <SiteFooter />
    </>
  );
}
