// The key page (keys.html): loaded by roof.money in a frame, at its own address, so the browser keeps its storage and
// memory apart from the main page. Hidden it answers requests; with ?copy it is the Copy button in the Stake box.
import "./keys.css";
import { maskedWords } from "./words";
import { Q, T } from "../shell/quickstake/hq";
import { COPIED, HELLO } from "./protocol";
import type { Request } from "./protocol";
import { serve } from "./serve";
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
function copyOldWay(words: string): boolean {
  const field = document.createElement("textarea");
  field.value = words;
  field.className = "off";
  document.body.append(field);
  field.select();
  const ok = document.execCommand("copy");
  field.remove();
  return ok;
}

let timer: number | undefined;
/** The words are read before the click: Safari only allows a copy that starts in the click itself. */
async function copy(words: string, button: HTMLButtonElement): Promise<void> {
  const ok = await navigator.clipboard.writeText(words).then(() => true, () => copyOldWay(words));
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
  const button = document.createElement("button");
  button.textContent = T.backup.copy;
  button.disabled = !words;
  if (words) button.onclick = () => void copy(words, button);
  document.body.append(line, button);
}

const q = new URLSearchParams(window.location.search);
if (window.parent === window) document.body.textContent = "";
else if (q.has("copy")) void showCopy(q.get("pool") ?? "", q.get("address") ?? "");
else answerRequests();
