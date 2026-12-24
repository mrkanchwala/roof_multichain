// A tab opened before a release asks for code files that release replaced: they answer 404 and the feature
// (WalletConnect, a page) fails with "couldn't reach". Load the new version instead, once: if the file is
// still missing right after a reload, the error goes through and the page says so.
const KEY = "stale-page-reload";
const RETRY_MS = 30_000;

export function reloadWhenStale(
  target: EventTarget = window,
  store: Pick<Storage, "getItem" | "setItem"> = window.sessionStorage,
  reload: () => void = () => window.location.reload(),
  now: () => number = Date.now,
): void {
  target.addEventListener("vite:preloadError", () => {
    try {
      if (now() - Number(store.getItem(KEY) ?? 0) < RETRY_MS) return;
      store.setItem(KEY, String(now()));
    } catch {
      return; // no storage: without the once-only mark a reload could loop
    }
    reload();
  });
}
