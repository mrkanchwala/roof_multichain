// The key page (keys.html): loaded by roof.money in a frame, at its own address, so the browser keeps its storage and
// memory apart from the main page. Hidden it answers requests; in the Stake box, ?copy is the Copy buttons and ?check the
// box for the end of the address.
import "./keys.css";
import { showCheck } from "./checkBox";
import { maskedWords } from "./words";
import { Q, T } from "../shell/quickstake/hq";
import { COPIED, HELLO } from "./protocol";
import type { Request, Tall } from "./protocol";
import { serve } from "./serve";
import { privateKeyOf } from "./sign";
import * as vault from "./vault";

const PARENT = __KEYS__.parent;

function answerRequests(): void {
  window.addEventListener("message", (e) => {
    if (e.origin !== PARENT || e.source !== window.parent || e.data !== HELLO || !e.ports[0]) return;
    const port = e.ports[0];
    port.onmessage = async (m) => port.postMessage(await serve(m.data as Request));
    port.postMessage(HELLO);
  });
}

/** Browsers that block the clipboard in a frame still take the older way. The field is gone before anything is drawn. */
function copyOldWay(secret: string): boolean {
  const field = document.createElement("textarea");
  field.value = secret;
  field.className = "off";
  document.body.append(field);
  field.select();
  const ok = document.execCommand("copy");
  field.remove();
  return ok;
}

let timer: number | undefined;
/** What to copy is read before the click: Safari only allows a copy that starts in the click itself. */
async function copy(secret: string, button: HTMLButtonElement): Promise<void> {
  const ok = await navigator.clipboard.writeText(secret).then(() => true, () => copyOldWay(secret));
  button.textContent = ok ? T.backup.copied : T.backup.failed;
  if (!ok) return;
  button.classList.add("done");
  window.parent.postMessage(COPIED, PARENT);
  // S5: other apps can read the clipboard, so it doesn't stay there. Fails quietly when the page lost focus.
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void navigator.clipboard.writeText("").catch(() => undefined), Q.page.clipboard_clear_secs * 1000);
}

async function showCopy(pool: string, address: string): Promise<void> {
  const words = await vault.readWords(pool, address).catch(() => null);
  const line = document.createElement("div");
  line.className = "mask";
  if (words) {
    const name = document.createElement("span");
    name.textContent = T.backup.words;
    line.append(name, maskedWords(words, Q.page.mask_chars));
  } else line.textContent = T.errors.STAKING_WALLET_MISSING;
  // Some wallet apps take only a private key, others only the words.
  const key = words ? await vault.current(pool, address).then((k) => privateKeyOf(k.kind, words)).catch(() => null) : null;
  const all = [{ label: T.backup.copy, secret: words }, { label: T.backup.copy_key, secret: key }].map(({ label, secret }) => {
    const button = document.createElement("button");
    button.disabled = !secret;
    return { button, label, secret };
  });
  const fresh = () => all.forEach(({ button, label }) => { button.textContent = label; button.classList.remove("done"); });
  for (const { button, secret } of all) if (secret) button.onclick = () => { fresh(); void copy(secret, button); };
  fresh();
  document.body.append(line, ...all.map((a) => a.button));
}

function tellHeight(): void {
  const tell = () => window.parent.postMessage({ height: document.body.offsetHeight } satisfies Tall, PARENT);
  new ResizeObserver(tell).observe(document.body);
}

const q = new URLSearchParams(window.location.search);
if (window.parent === window) document.body.textContent = "";
else if (q.has("copy")) void showCopy(q.get("pool") ?? "", q.get("address") ?? "");
else if (q.has("check")) { showCheck(q.get("pool") ?? "", q.get("address") ?? "", PARENT); tellHeight(); }
else answerRequests();
