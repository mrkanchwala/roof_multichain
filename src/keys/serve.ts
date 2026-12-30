// Answers the main page's requests (protocol.ts). Nothing it returns ever holds the words or a key, and an error is a
// plain code: no library text, no input.
import { answered, challenge } from "./prove";
import type { Challenge } from "./prove";
import type { Kept, Op, Ops, Reply, Request } from "./protocol";
import { addressOf, sign } from "./sign";
import * as vault from "./vault";
import { newWords } from "./words";

/** The question last asked per wallet; an answer uses it up. */
const asked = new Map<string, Challenge>();

/** Keeps the new wallet BEFORE any money may move, and reads the copy back: a browser that can't keep it stops here. */
async function make(a: Ops["make"]["ask"]): Promise<Kept> {
  const again = await vault.reuse(a);
  if (again && (await vault.readWords(a.pool, again.address).catch(() => null))) return again;
  const words = newWords();
  const address = await addressOf(a.kind, words);
  const kept = await vault.keep({ pool: a.pool, kind: a.kind, address, covered: a.covered, amount6: a.amount6 }, words);
  if ((await vault.readWords(a.pool, address)) !== words) throw new Error("STORAGE_BLOCKED");
  return kept;
}

async function move({ kept, words }: Ops["move"]["ask"]): Promise<Kept> {
  if ((await addressOf(kept.kind, words)) !== kept.address) throw new Error("STAKING_WALLET_UNREADABLE");
  const now = await vault.moveIn(kept, words);
  // Saved already: its words are gone on purpose, and the old copy may go too.
  if (!now.backedUp && (await vault.readWords(kept.pool, kept.address)) !== words) throw new Error("STORAGE_BLOCKED");
  return now;
}

const HANDLERS: { [K in Op]: (a: Ops[K]["ask"]) => Promise<Ops[K]["got"]> } = {
  make, move,
  kept: (a) => vault.kept(a.pool),
  open: (a) => vault.open(a.pool),
  current: (a) => vault.current(a.pool, a.address),
  update: async (a) => vault.update(a.pool, a.address, a.to),
  holds: async (a) => (await vault.readWords(a.pool, a.address)) !== null,
  sign: async (a) => {
    const [k, words] = await Promise.all([vault.current(a.pool, a.address), vault.readWords(a.pool, a.address)]);
    if (!words) throw new Error("STAKING_WALLET_MISSING");
    return sign(k.kind, words, a.sign);
  },
  challenge: async (a) => {
    const { kind, address } = await vault.current(a.pool, a.address);
    const c = challenge(kind, address, a.passphrase);
    asked.set(address, c);
    return c.text;
  },
  prove: async (a) => {
    const { kind, address } = await vault.current(a.pool, a.address);
    const c = asked.get(address);
    if (!c || !(await answered(kind, c, a.answer))) throw new Error("KEY_NOT_HELD");
    asked.delete(address);
    return vault.forgetWords(a.pool, address);
  },
};

export async function serve({ id, op, ask }: Request): Promise<Reply> {
  try {
    if (!Object.hasOwn(HANDLERS, op)) throw new Error("KEYS_REFUSED");
    return { id, ok: true, got: await (HANDLERS[op] as (a: unknown) => Promise<unknown>)(ask) };
  } catch (e) {
    const code = e instanceof Error ? e.message : "";
    return { id, ok: false, code: /^[A-Z_]+$/.test(code) ? code : "KEYS_FAILED" };
  }
}
