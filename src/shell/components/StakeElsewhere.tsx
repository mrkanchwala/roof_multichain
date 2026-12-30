// A connected wallet with no stake here: is it a covered wallet, or is its stake in the other pool? Said on connecting,
// not after the user has typed an amount (28 Dec).
import { useEffect, useState } from "react";
import { otherPoolWithStake } from "../../chains/otherStake";
import type { LocalKind } from "../../chains/shared/local-wallet";
import { HOME_PATH } from "../lib/links";
import { SITE } from "../lib/site";
import { fill, T } from "../quickstake/hq";
import { askCanAdd } from "../quickstake/localClient";

export type Elsewhere = { covered: true } | { pool: string } | null;

// The server allows a visitor 30 of these checks a day, and staking needs one: a "not covered" is kept for this tab, also
// over a reload. Not for long, as a wallet becomes covered by the stake it just paid for. Staking itself always asks again.
const KEEP_MS = 10 * 60_000;
const FREE = "roof-not-covered:";
/** An Ethereum address comes in two spellings, one per visit: the same wallet. */
const freeKey = (apiBase: string, address: string) => `${FREE}${apiBase}:${address.startsWith("0x") ? address.toLowerCase() : address}`;

/** `address` just paid for a stake, which covers it: the kept "not covered" is over. */
export function forgetFree(apiBase: string, address: string): void {
  try {
    sessionStorage.removeItem(freeKey(apiBase, address));
  } catch {
    // no storage: nothing was kept
  }
}

/** True when `address` may still be covered by someone (so: not covered now). A failed check counts as true. */
export async function askFree(apiBase: string, address: string, now = Date.now()): Promise<boolean> {
  const key = freeKey(apiBase, address);
  try {
    if (now - Number(sessionStorage.getItem(key) ?? 0) < KEEP_MS) return true;
  } catch {
    // no storage: ask
  }
  const free = await askCanAdd(apiBase, address).catch(() => null);
  try {
    if (free) sessionStorage.setItem(key, String(now));
  } catch {
    // no storage: asked again next time
  }
  return free !== false;
}

async function look(pool: string, apiBase: string, kind: LocalKind, address: string): Promise<Elsewhere> {
  const [free, other] = await Promise.all([askFree(apiBase, address), otherPoolWithStake(pool, kind, address).catch(() => null)]);
  if (other) return { pool: other };
  return free ? null : { covered: true };
}

// The Stake box and quick stake ask about the same wallet at the same time: one question.
const asking = new Map<string, Promise<Elsewhere>>();

/** `wallet`: null while there is nothing to ask (not connected, or its stake is here). Unknown = null, never a guess. */
export function useStakeElsewhere(pool: string, apiBase: string, wallet: { kind: LocalKind; address: string } | null): Elsewhere {
  const key = wallet ? `${pool}:${wallet.kind}:${wallet.address}` : null;
  const [answer, setAnswer] = useState<{ key: string; is: Elsewhere } | null>(null);
  const kind = wallet?.kind;
  const address = wallet?.address;
  useEffect(() => {
    if (!key || !kind || !address) return;
    let live = true;
    let answering = asking.get(key);
    if (!answering) {
      answering = look(pool, apiBase, kind, address).finally(() => asking.delete(key));
      asking.set(key, answering);
    }
    void answering.then((is) => live && setAnswer({ key, is }));
    return () => {
      live = false;
    };
  }, [key, pool, apiBase, kind, address]);
  return answer && answer.key === key ? answer.is : null;
}

export function ElsewhereLine({ is }: { is: Elsewhere }) {
  if (!is) return null;
  if ("covered" in is) return <div className="step-warn-box" role="status">{T.start.taken}</div>;
  return (
    <div className="step-warn-box" role="status">
      {fill(T.start.other, { pool: SITE.chains.names[is.pool] })}{" "}
      <a href={`${HOME_PATH}?chain=${is.pool}`}>{T.start.other_open}</a>
    </div>
  );
}
