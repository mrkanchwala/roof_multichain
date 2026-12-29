// The box where the user types the end of the new wallet's address, as their own app shows it. It is on the key page, not
// on roof.money: 12 words or a key pasted here by mistake never reach the main page, and only this box can say "imported".
import { fill, Q, T } from "../shell/quickstake/hq";
import { compare, enough } from "./imported";
import { IMPORTED } from "./protocol";
import * as vault from "./vault";

/** Nothing typed here may be remembered, corrected or sent to a spelling service. */
const PRIVATE = { type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false" };

export function showCheck(pool: string, address: string, parent: string): void {
  const min = Q.import.min_chars;
  const box = document.createElement("input");
  for (const [k, v] of Object.entries(PRIVATE)) box.setAttribute(k, v);
  box.placeholder = fill(T.import.placeholder, { n: min });
  box.setAttribute("aria-label", T.import.box);
  const button = document.createElement("button");
  button.textContent = T.import.button;
  button.disabled = true; // until enough is typed: Copy is what comes first
  const says = document.createElement("div");
  says.className = "says";
  says.setAttribute("role", "alert");

  const check = async () => {
    const typed = compare(box.value, address, min);
    if (typed === "secret") { box.value = ""; button.disabled = true; }
    if (typed !== "right") {
      says.textContent = { short: fill(T.import.short, { n: min }), wrong: T.import.wrong, secret: T.import.secret }[typed];
      return box.focus();
    }
    button.disabled = true;
    try {
      await vault.markImported(pool, address);
      window.parent.postMessage(IMPORTED, parent);
    } catch (e) {
      says.textContent = T.errors[e instanceof Error ? e.message : ""] ?? T.errors.KEYS_FAILED;
    }
    button.disabled = false; // the main page moves on by itself; if it missed the message, a second press says it again
  };
  box.oninput = () => { says.textContent = ""; button.disabled = !enough(box.value, min); };
  box.onkeydown = (e) => { if (e.key === "Enter") void check(); };
  button.onclick = () => void check();
  document.body.append(box, button, says);
}
