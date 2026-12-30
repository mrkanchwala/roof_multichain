// For tests: the main page's keys.ts, answered in the same page instead of through a frame. Same requests, same refusals.
import type { Kept, Op, Ops, Progress, ToSign } from "./protocol";
import { serve } from "./serve";

async function ask<K extends Op>(op: K, a: Ops[K]["ask"]): Promise<Ops[K]["got"]> {
  const r = await serve({ id: 1, op, ask: a });
  if (!r.ok) throw new Error(r.code);
  return r.got as Ops[K]["got"];
}
export const make = (a: Ops["make"]["ask"]) => ask("make", a);
export const kept = (pool: string) => ask("kept", { pool });
export const open = (pool: string) => ask("open", { pool });
export const current = (pool: string, address: string) => ask("current", { pool, address });
export const update = (pool: string, address: string, to: Progress) => ask("update", { pool, address, to });
export const holds = (pool: string, address: string) => ask("holds", { pool, address });
export const sign = (pool: string, address: string, s: ToSign) => ask("sign", { pool, address, sign: s });
export const challenge = (pool: string, address: string, passphrase: string) => ask("challenge", { pool, address, passphrase });
export const prove = (pool: string, address: string, answer: string) => ask("prove", { pool, address, answer });
export const copyUrl = (k: Kept) => `about:blank#${k.address}`;
export const checkUrl = (k: Kept) => `about:blank#check-${k.address}`;
