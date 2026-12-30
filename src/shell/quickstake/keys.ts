// The main page's side of the key page (src/keys, its own address). It can ask for a new wallet, a signature or how far
// the money is; there is nothing it can ask that returns the 12 words. No key code may be imported here.
import type { EvmCall, Kept, Op, Ops, Progress, Reply, ToSign } from "../../keys/protocol";
import { HELLO } from "../../keys/protocol";
import { moveOld } from "./moveOld";
import { Q } from "./hq";

export type { Kept, Stage } from "../../keys/protocol";

type Line = { port: MessagePort; frame: HTMLIFrameElement; waiting: Map<number, (r: Reply) => void> };
let line: Promise<Line> | null = null;
let ids = 0;

const within = <T>(p: Promise<T>): Promise<T> => {
  let t = 0;
  const late = new Promise<never>((_, no) => { t = window.setTimeout(() => no(new Error("KEYS_DOWN")), Q.keys.answer_secs * 1000); });
  return Promise.race([p, late]).finally(() => window.clearTimeout(t));
};

/** Opens the hidden frame and waits until the key page answers. */
function connect(): Promise<Line> {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "ROOF keys";
  frame.src = `${__KEYS__.url}/`;
  const waiting: Line["waiting"] = new Map();
  const ready = new Promise<Line>((ok) => {
    frame.onload = () => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = (e: MessageEvent<Reply | typeof HELLO>) => {
        if (e.data === HELLO) return ok({ port: port1, frame, waiting });
        const answer = waiting.get(e.data.id);
        waiting.delete(e.data.id);
        answer?.(e.data);
      };
      frame.contentWindow?.postMessage(HELLO, __KEYS__.url, [port2]);
    };
  });
  document.body.append(frame);
  return within(ready).catch((e) => {
    frame.remove();
    line = null; // the next request tries again
    throw e;
  });
}

async function send<K extends Op>(op: K, ask: Ops[K]["ask"]): Promise<Ops[K]["got"]> {
  line ??= connect();
  const { port, waiting } = await line;
  const id = ++ids;
  const reply = await within(new Promise<Reply>((ok) => {
    waiting.set(id, ok);
    port.postMessage({ id, op, ask });
  }));
  if (!reply.ok) throw new Error(reply.code);
  return reply.got as Ops[K]["got"];
}

/** A wallet an earlier version kept on this page moves first, so no request can miss it. */
const moved = new Map<string, Promise<void>>();
async function ask<K extends Op>(op: K, a: Ops[K]["ask"] & { pool: string }): Promise<Ops[K]["got"]> {
  let first = moved.get(a.pool);
  if (!first) moved.set(a.pool, (first = moveOld(a.pool, (old) => send("move", old))));
  await first.catch((e) => {
    moved.delete(a.pool);
    throw e;
  });
  return send(op, a);
}

export const make = (a: Ops["make"]["ask"]): Promise<Kept> => ask("make", a);
export const kept = (pool: string): Promise<Kept | null> => ask("kept", { pool });
/** The same at page load, once: later in the visit our copy still signs for the wallets the user adds. */
const opened = new Set<string>();
export async function open(pool: string): Promise<Kept | null> {
  if (opened.has(pool)) return kept(pool);
  const k = await ask("open", { pool });
  opened.add(pool);
  return k;
}
/** How far `address` is now, whatever this tab remembers. */
export const current = (pool: string, address: string): Promise<Kept> => ask("current", { pool, address });
export const update = (pool: string, address: string, to: Progress): Promise<Kept> => ask("update", { pool, address, to });
export const holds = (pool: string, address: string): Promise<boolean> => ask("holds", { pool, address });
export const sign = <T extends string | Uint8Array>(pool: string, address: string, s: ToSign): Promise<T> =>
  ask("sign", { pool, address, sign: s }) as Promise<T>;
export const challenge = (pool: string, address: string, passphrase: string): Promise<string> => ask("challenge", { pool, address, passphrase });
export const prove = (pool: string, address: string, answer: string): Promise<Kept> => ask("prove", { pool, address, answer });
export type { EvmCall };

/** The Copy buttons' and the check box's own frames. */
const frameUrl = (what: "copy" | "check", k: Kept): string => `${__KEYS__.url}/?${new URLSearchParams({ [what]: "1", pool: k.pool, address: k.address })}`;
export const copyUrl = (k: Kept): string => frameUrl("copy", k);
export const checkUrl = (k: Kept): string => frameUrl("check", k);
