// One plain sentence for anything that goes wrong here: this flow's own codes first, then the pool's table.
import { T } from "./hq";
import type { QuickPool } from "./pool";

export function sayError(pool: QuickPool, e: unknown): string | null {
  const raw = e instanceof Error ? e.message : String(e);
  const code = Object.keys(T.errors).find((c) => raw.includes(c));
  if (code) return T.errors[code];
  const f = pool.friendly(e);
  return f.cancelled ? null : f.message;
}
