// B52 UI/UX layout check (founder 15 Dec). Runs on the AWS box (layout/aws/go.sh), never as a Mac dry run.
//
//   node layout/check.mjs --site <dist> --screens <dist-layout> --out <dir>
//
// Loads, at every size in hq/layout.toml [devices]:
//   1. the real site build: its pages, and the real /prove/<code> page in each state (only the server's
//      answer for the check is faked);
//   2. the screens page (layout/screens.tsx): the real sign-in, cover and proof components in every state.
// Each screen fails on two drawn things overlapping, on anything past the screen's side, or on sideways
// scroll. Every screen gets a screenshot (<out>/<device>/<screen>.png); a failing one also gets a copy
// with the overlaps boxed in red (<screen>-marked.png). <out>/findings.json has every row, pass and fail.
// The canary screen MUST fail: if the check finds nothing there it is blind, and the run fails (exit 2).
// Exit 0 only when every screen passed and the canary was caught.

import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { parse } from "smol-toml";

const HERE = dirname(fileURLToPath(import.meta.url));
const CFG = parse(readFileSync(join(HERE, "hq/layout.toml"), "utf8"));
const { values: args } = parseArgs({ options: { site: { type: "string" }, screens: { type: "string" }, out: { type: "string" } } });
for (const k of ["site", "screens", "out"]) if (!args[k]) throw new Error(`--${k} is required`);

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain" };

/** A static server for one build: a path with no file behind it gets index.html (as nginx does). */
function serve(root) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = resolve(root, "." + path);
    if (!file.startsWith(resolve(root)) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

// --- fake wallet extensions (screens with `ext`) -------------------------------------------------------
// Each answers with ANOTHER account, so a click shows the "switch to" message, and never signs anything.
const ICON = "data:image/svg+xml;base64," + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="8" fill="#888"/></svg>').toString("base64");

function fakeWallets({ ext, icon }) {
  const other = "0x1111111111111111111111111111111111111111";
  if (ext.includes("stellar")) window.freighter = true;
  if (ext.includes("evm")) {
    const names = ["MetaMask", "Coinbase Wallet", "Rabby Wallet"];
    const providers = names.map((name, i) => ({
      info: { uuid: `layout-${i}`, name, icon, rdns: `layout.check.${i}` },
      provider: { request: async ({ method }) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [other];
        if (method === "eth_chainId") return "0x1";
        throw Object.assign(new Error("User rejected the request."), { code: 4001 });
      } },
    }));
    const announce = () => providers.forEach((d) =>
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze(d) })));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }
  if (ext.includes("solana")) {
    for (const name of ["Phantom", "Solflare"]) {
      const wallet = {
        version: "1.0.0", name, icon, chains: ["solana:mainnet", "solana:devnet"], accounts: [],
        features: {
          "standard:connect": { version: "1.0.0", connect: async () => { throw new Error("User rejected the request."); } },
          "standard:events": { version: "1.0.0", on: () => () => undefined },
          "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0], signTransaction: async () => { throw new Error("rejected"); } },
        },
      };
      const register = ({ register }) => register(wallet);
      try { window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register })); } catch { /* no app yet */ }
      window.addEventListener("wallet-standard:app-ready", ({ detail }) => register(detail));
    }
  }
}

// --- the measurement (runs in the page) -----------------------------------------------------------------
/** Every drawn box: each line of text (exact glyph boxes), and each control, picture or button-styled link.
 *  Then every pair of boxes from two unrelated elements that cover each other. */
function measure(c) {
  const fixed = new Map();
  const inFixed = (el) => {
    if (fixed.has(el)) return fixed.get(el);
    const p = getComputedStyle(el).position;
    const v = p === "fixed" || p === "sticky" || (el.parentElement ? inFixed(el.parentElement) : false);
    fixed.set(el, v);
    return v;
  };
  const shown = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const items = [];
  const add = (owner, rects) => {
    for (const r of rects) {
      if (r.width < c.min_box_px || r.height < c.min_box_px) continue;
      items.push({ owner, x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });
    }
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !/\S/.test(n.textContent) || ["SCRIPT", "STYLE", "NOSCRIPT", "TITLE"].includes(el.tagName)) continue;
    if (!shown(el) || inFixed(el)) continue;
    range.selectNodeContents(n);
    add(el, range.getClientRects());
  }
  const controls = "img, svg, input, select, textarea, button, canvas, video, iframe, a.primary-action, a.secondary-action";
  for (const el of document.body.querySelectorAll(controls)) {
    if (el.parentElement?.closest("svg")) continue; // a shape inside a picture: the picture is the box
    if (!shown(el) || inFixed(el)) continue;
    const s = getComputedStyle(el);
    // A decoration layer (hidden from screen readers and placed over the page on purpose) is not content.
    if (el.getAttribute("aria-hidden") === "true" && s.position === "absolute") continue;
    add(el, el.getClientRects());
  }

  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 4; e = e.parentElement) {
      const cls = [...e.classList].slice(0, 2).map((k) => "." + k).join("");
      parts.unshift(e.tagName.toLowerCase() + cls);
    }
    return parts.join(" > ");
  };
  const allowed = (a, b) => c.allow.some((r) =>
    (a.matches(r.a) && b.matches(r.b)) || (a.matches(r.b) && b.matches(r.a)) ||
    (a.closest(r.a) && b.closest(r.b)) || (a.closest(r.b) && b.closest(r.a)));
  const text = (el) => (el.innerText || el.getAttribute("aria-label") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 60);

  const overlaps = [];
  const seen = new Set();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.owner === b.owner || a.owner.contains(b.owner) || b.owner.contains(a.owner)) continue;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox <= c.min_overlap_px || oy <= c.min_overlap_px || oy < c.min_overlap_frac * Math.min(a.h, b.h)) continue;
      if (allowed(a.owner, b.owner)) continue;
      const key = name(a.owner) + "|" + text(a.owner) + "|" + name(b.owner) + "|" + text(b.owner);
      if (seen.has(key)) continue;
      seen.add(key);
      overlaps.push({ a: name(a.owner), a_text: text(a.owner), b: name(b.owner), b_text: text(b.owner),
        box: { x: Math.round(Math.max(a.x, b.x)), y: Math.round(Math.max(a.y, b.y)), w: Math.round(ox), h: Math.round(oy) } });
    }
  }

  // Past the screen's side: a box outside [0, width] that no sideways scroller holds.
  const scroller = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const o = getComputedStyle(e).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
    }
    return false;
  };
  const width = window.innerWidth;
  const cut = [];
  const cutSeen = new Set();
  for (const it of items) {
    if (it.x >= -c.slack_px && it.x + it.w <= width + c.slack_px) continue;
    if (scroller(it.owner)) continue;
    const key = name(it.owner) + "|" + text(it.owner);
    if (cutSeen.has(key)) continue;
    cutSeen.add(key);
    cut.push({ el: name(it.owner), text: text(it.owner), x: Math.round(it.x), right: Math.round(it.x + it.w), width });
  }
  const sideways = document.documentElement.scrollWidth > width + c.slack_px
    ? { scroll_width: document.documentElement.scrollWidth, width } : null;
  return { boxes: items.length, overlaps, cut, sideways };
}

/** Red boxes over each finding, for the marked screenshot. */
function mark(found) {
  for (const o of [...found.overlaps.map((x) => x.box)]) {
    const d = document.createElement("div");
    Object.assign(d.style, { position: "absolute", left: `${o.x - 3}px`, top: `${o.y - 3}px`, width: `${o.w + 6}px`,
      height: `${o.h + 6}px`, outline: "3px solid red", zIndex: 2147483647, pointerEvents: "none" });
    document.body.appendChild(d);
  }
}

// --- the run --------------------------------------------------------------------------------------------
const rows = [];
let canaryCaught = null;

async function look(browser, device, job) {
  const ctx = await browser.newContext({ ...deviceOptions(CFG.devices[device]), reducedMotion: "reduce" });
  if (job.ext?.length) await ctx.addInitScript(fakeWallets, { ext: job.ext, icon: ICON });
  if (job.prove) await fakeCheck(ctx, job.prove);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  const row = { device, screen: job.name, url: job.url };
  try {
    await page.goto(job.url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => page.waitForLoadState("load"));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(job.wait_ms ?? (job.prove ? 2500 : CFG.site.settle_ms));
    if (job.click) {
      await page.getByRole("button", { name: job.click }).first().click();
      await page.waitForTimeout(1500);
    }
    const found = await page.evaluate(measure, { ...CFG.check, allow: CFG.allow ?? [] });
    const dir = join(args.out, device);
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: join(dir, `${job.name}.png`), fullPage: true });
    const bad = found.overlaps.length + found.cut.length + (found.sideways ? 1 : 0);
    if (bad) {
      await page.evaluate(mark, found);
      await page.screenshot({ path: join(dir, `${job.name}-marked.png`), fullPage: true });
    }
    Object.assign(row, { ok: bad === 0, boxes: found.boxes, overlaps: found.overlaps, cut: found.cut,
      sideways: found.sideways, page_errors: errors, shot: `${device}/${job.name}.png` });
    if (found.boxes === 0) Object.assign(row, { ok: false, error: "nothing drawn: the screen did not load" });
  } catch (e) {
    Object.assign(row, { ok: false, error: String(e).split("\n")[0], page_errors: errors });
  } finally {
    await ctx.close();
  }
  if (job.canary) {
    canaryCaught = (canaryCaught ?? true) && !row.ok && !row.error;
    row.canary = true;
  }
  rows.push(row);
  const label = job.canary ? (row.ok ? "CANARY MISSED" : "CANARY CAUGHT") : row.ok ? "PASS" : "FAIL";
  console.log(`${label} ${device} ${job.name}` + (row.ok ? "" : `: ${row.error ?? summary(row)}`));
}

function summary(r) {
  const parts = [];
  if (r.overlaps?.length) parts.push(`${r.overlaps.length} overlap(s), e.g. "${r.overlaps[0].a_text}" on "${r.overlaps[0].b_text}"`);
  if (r.cut?.length) parts.push(`${r.cut.length} past the side, e.g. "${r.cut[0].text}"`);
  if (r.sideways) parts.push(`sideways scroll ${r.sideways.scroll_width}px > ${r.sideways.width}px`);
  return parts.join("; ");
}

function deviceOptions(d) {
  return { viewport: d.viewport, deviceScaleFactor: d.device_scale_factor, isMobile: d.is_mobile ?? false,
    hasTouch: d.has_touch ?? false, ...(d.user_agent ? { userAgent: d.user_agent } : {}) };
}

/** The server's answers for one check code: its pending check (or 404 when gone), and "registered" when set. */
async function fakeCheck(ctx, p) {
  await ctx.route(`**/covered-wallets/challenge/${p.code}`, (route) => p.gone
    ? route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ detail: "not found" }) })
    : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      code: p.code, chain: p.chain, wallet: p.wallet, amount: p.amount, asset: p.asset,
      expires_at: Math.floor(Date.now() / 1000) + 1800 }) }));
  await ctx.route(`**/covered-wallets/challenge/${p.code}/confirm`, (route) => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify(p.registered ? { status: "registered", proof_tx: "layout-check" } : { status: "not_found_yet" }) }));
}

async function main() {
  const site = await serve(resolve(args.site));
  const screens = await serve(resolve(args.screens));
  const browser = await chromium.launch();
  try {
    // The screens page lists its own screens (layout/screens.tsx is the one list).
    const ctx = await browser.newContext();
    const index = await ctx.newPage();
    await index.goto(screens.url + "/", { waitUntil: "load" });
    await index.waitForSelector("#screens");
    const list = await index.evaluate(() => window.__layoutScreens);
    await ctx.close();

    const jobs = [
      ...CFG.site.pages.map((p) => ({ name: "site" + (p === "/" ? "-home" : p.replace(/[/?=]+/g, "-")), url: site.url + p })),
      ...CFG.prove.map((p) => ({ name: p.name, url: `${site.url}/prove/${p.code}${p.query ?? ""}`, prove: p, wait_ms: p.wait_ms })),
      ...list.map((s) => ({ ...s, url: `${screens.url}/?screen=${s.name}` })),
    ];
    for (const device of Object.keys(CFG.devices)) {
      for (const job of jobs) await look(browser, device, job);
    }
  } finally {
    await browser.close();
    site.server.close();
    screens.server.close();
  }
  mkdirSync(args.out, { recursive: true });
  writeFileSync(join(args.out, "findings.json"), JSON.stringify(rows, null, 1));
  const failed = rows.filter((r) => !r.canary && !r.ok);
  console.log(`\n${rows.length - failed.length - rows.filter((r) => r.canary).length} passed, ${failed.length} failed, ` +
    `canary ${canaryCaught ? "caught on every device" : "MISSED"}`);
  if (!canaryCaught) process.exit(2);
  process.exit(failed.length ? 1 : 0);
}

await main();
