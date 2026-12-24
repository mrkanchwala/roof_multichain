import { SITE } from "./site";

// External links shared by the header, footer and the explainer pages (values: hq/site.toml).
export const LINKS = {
  site: SITE.site.url,
  feedback: SITE.links.feedback,
  x: SITE.links.x,
  telegram: SITE.links.telegram,
  linkedin: SITE.links.linkedin,
  github: SITE.links.github,
  bdIntake: SITE.links.bd_intake,
  calendly: SITE.links.calendly,
  telegramBd: SITE.links.telegram_bd,
  sandboxWeb: SITE.links.sandbox_web,
  sdkKit: SITE.links.sdk_kit,
  sdkWidget: SITE.links.sdk_widget,
  apiDocs: SITE.links.api_docs,
} as const;

// Pages with their own address (B53, founder 2026-12-05, Liquidity added 12-14): /faq, /whitepaper,
// /protocols, /integrate, /liquidity, /real-or-fake (B64), so search engines index each one. About and Partners
// stay "#" sections of the home page.
export type View = "main" | "faq" | "whitepaper" | "protocols" | "integrate" | "liquidity" | "real_or_fake";
export type PageView = Exclude<View, "main">;

export const PAGE_PATH: Record<PageView, string> = {
  faq: "/faq",
  whitepaper: "/whitepaper",
  protocols: "/protocols",
  integrate: "/integrate",
  liquidity: "/liquidity",
  real_or_fake: "/real-or-fake",
};

// Set by the build (vite/theftCases.ts): the "Real theft or fake?" page exists only once its cases are live.
declare const __REAL_OR_FAKE_ON__: boolean;
export const PAGES_OFF: PageView[] = __REAL_OR_FAKE_ON__ ? [] : ["real_or_fake"];

export const HOME_PATH = "/";
// The brand page is a static page of its own (public/brand/), so its link loads the page.
export const BRAND_PATH = "/brand/";

// The Liquidity tab (F20): "/liquidity", or "/liquidity#<settings>" for a shared setup.
export const LIQUIDITY_STATE_PREFIX = "#";
export const LIQUIDITY_HREF = PAGE_PATH.liquidity;

/** "/faq/" and "/faq" are the same page. */
function trimPath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || HOME_PATH;
}

export function isHomePath(pathname: string): boolean {
  return trimPath(pathname) === HOME_PATH;
}

/** Address → page. Any unknown path, or a page that is off, shows the home page (the server sends the app
 *  for every path). */
export function viewFromLocation(pathname: string, off: PageView[] = PAGES_OFF): View {
  const path = trimPath(pathname);
  const page = (Object.keys(PAGE_PATH) as PageView[]).find((v) => PAGE_PATH[v] === path && !off.includes(v));
  return page ?? "main";
}

/** True for an address this app draws itself (home or a page), so a click on it needs no page load. */
export function isAppPath(pathname: string): boolean {
  return isHomePath(pathname) || viewFromLocation(pathname) !== "main";
}

// Old hash addresses (before B53), kept so shared links still land: "#faq", "#faq/<answer>",
// "#how-it-works" (the FAQ's first address), "#whitepaper", "#protocols", "#integrate", "#liquidity",
// "#liquidity/<settings>".
const OLD_HASH: Record<string, PageView> = {
  "#faq": "faq",
  "#how-it-works": "faq",
  "#whitepaper": "whitepaper",
  "#protocols": "protocols",
  "#integrate": "integrate",
  "#liquidity": "liquidity",
};
// The scan bar (M34) left the home page for the last screen of /real-or-fake (B64, founder 23 Dec). "/#scan" (X campaign
// links) opens that page with the box already showing, focused.
export const SCAN_ID = "scan";
export const SCAN_HASH = `#${SCAN_ID}`;
const OLD_FAQ_ANSWER = "#faq/";
const OLD_LIQUIDITY_STATE = "#liquidity/";

/** An old hash address on the home page → its new path and hash, or null when it is not one. */
export function movedFromHash(hash: string): { path: string; hash: string } | null {
  if (hash.startsWith(OLD_FAQ_ANSWER)) return { path: PAGE_PATH.faq, hash: `#${hash.slice(OLD_FAQ_ANSWER.length)}` };
  if (hash.startsWith(OLD_LIQUIDITY_STATE))
    return { path: PAGE_PATH.liquidity, hash: `#${hash.slice(OLD_LIQUIDITY_STATE.length)}` };
  if (hash === SCAN_HASH) return { path: PAGE_PATH.real_or_fake, hash };
  const page = OLD_HASH[hash];
  return page ? { path: PAGE_PATH[page], hash: "" } : null;
}

/** A home-page section ("about", "partners"), reachable from any page. */
export function homeSectionHref(id: string): string {
  return `${HOME_PATH}#${id}`;
}

// One FAQ answer, linked from the stake panel (B19): "/faq#<id>" opens the FAQ at that answer.
export const FAQ_ANSWER = { whichWallet: "which-wallet", addCovered: "add-covered" } as const;

export function faqAnswerHref(id: string): string {
  return `${PAGE_PATH.faq}#${id}`;
}

/** On the FAQ page, scroll to the answer the hash names ("#<id>"), if any. True when it found one. */
export function scrollToFaqAnswer(hash: string): boolean {
  if (hash.length < 2) return false;
  const el = document.getElementById(`faq-a-${hash.slice(1)}`);
  el?.scrollIntoView();
  return el !== null;
}

/** Each page tells search engines its own address and title (index.html names the home page only). */
export function setPageMeta(view: View, pages: Record<PageView, string>, siteUrl: string, homeTitle: string) {
  const page = view === "main" ? null : view;
  document.title = page ? pages[page] : homeTitle;
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = siteUrl + (page ? PAGE_PATH[page] : HOME_PATH);
}
