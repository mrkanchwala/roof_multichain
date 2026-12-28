// The unfinished or not-yet-backed-up staking wallet, kept in this browser (B66, security review S7) under the key page's
// OWN address, so no code on roof.money can open this storage (F8).
// The words are AES-256-GCM encrypted with a key the browser will not export; address, pool and progress are
// plain (public facts). `forgetWords` runs once the user's own wallet app has signed with that address.
// Nothing here is ever sent anywhere, logged, or put in an error.
import { STAGES } from "./protocol";
import type { Kept, Progress } from "./protocol";

/** Algorithm id of the stored words; an unknown one is refused (code standard rule 12). */
const ALG = "aes-256-gcm/v1";
const DB = "roof-quickstake";
const STORE = "wallets";
const IV_BYTES = 12;

type Sealed = { alg: string; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer; key: CryptoKey };
type Row = Kept & { sealed?: Sealed };

const plain = ({ sealed: _sealed, ...kept }: Row): Kept => kept;

function openDb(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "pool" });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(new Error("STORAGE_BLOCKED"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((ok, no) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => no(new Error("STORAGE_BLOCKED"));
    });
  } finally {
    db.close();
  }
}

const row = (pool: string) => withStore<Row | undefined>("readonly", (s) => s.get(pool));

/** Reads this pool's row and writes `next(row)` in ONE database step, so another tab can't slip in between. An error
 *  from `next` writes nothing. */
async function change(pool: string, next: (r: Row | undefined) => Row): Promise<Kept> {
  const db = await openDb();
  try {
    return await new Promise<Kept>((ok, no) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const read = store.get(pool) as IDBRequest<Row | undefined>;
      let out: Row | null = null;
      let refused: unknown = null;
      read.onsuccess = () => {
        try {
          store.put((out = next(read.result)));
        } catch (e) {
          refused = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => ok(plain(out as Row));
      tx.onerror = tx.onabort = () => no(refused ?? new Error("STORAGE_BLOCKED"));
    });
  } finally {
    db.close();
  }
}

/** The row of exactly the wallet the page is working with. Another tab may have made a new one since: the words kept
 *  now would not open the old address, and money sent there would be lost. */
function mine(r: Row | undefined, address: string): Row {
  if (!r) throw new Error("STAKING_WALLET_MISSING");
  if (r.address !== address) throw new Error("STAKING_WALLET_CHANGED");
  return r;
}
/** The address is bound in, so sealed words can never be read back under another wallet. */
const bound = (address: string) => new TextEncoder().encode(address);

async function seal(words: string, address: string): Promise<Sealed> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bound(address) }, key, new TextEncoder().encode(words));
  return { alg: ALG, iv, data, key };
}

/** Keeps a new wallet. Refuses while this pool's kept wallet may still hold money and is not backed up. */
export async function keep(k: Omit<Kept, "stage" | "backedUp" | "updatedAt">, words: string): Promise<Kept> {
  const sealed = await seal(words, k.address);
  return change(k.pool, (old) => {
    if (old && !old.backedUp && old.stage !== "made") throw new Error("STAKING_WALLET_EXISTS");
    return { ...k, stage: "made", backedUp: false, updatedAt: Date.now(), sealed };
  });
}

export async function kept(pool: string): Promise<Kept | null> {
  const r = await row(pool);
  return r ? plain(r) : null;
}

/** How far `address` is now, whatever this tab remembers. */
export const current = async (pool: string, address: string): Promise<Kept> => plain(mine(await row(pool), address));

/** The words of `address`, or null once they are gone (backed up). */
export async function readWords(pool: string, address: string): Promise<string | null> {
  const r = mine(await row(pool), address);
  if (!r.sealed) return null;
  if (r.sealed.alg !== ALG) throw new Error("STAKING_WALLET_UNREADABLE");
  const { iv, key, data } = r.sealed;
  const out = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: bound(r.address) }, key, data);
  return new TextDecoder().decode(out);
}

const rank = (s: Kept["stage"]): number => STAGES.indexOf(s);

/** Writes progress, field by field: the main page can't mark a wallet as saved, and can't move it back to a stage where
 *  a new one may replace it. */
export function update(pool: string, address: string, to: Progress): Promise<Kept> {
  if (to.stage && rank(to.stage) < 0) throw new Error("KEYS_REFUSED");
  return change(pool, (r) => {
    const now = mine(r, address);
    const next: Row = { ...now, updatedAt: Date.now() };
    if (to.stage && rank(to.stage) > rank(now.stage)) next.stage = to.stage;
    if (to.sentAt !== undefined) next.sentAt = to.sentAt;
    if (to.feeTx !== undefined) next.feeTx = to.feeTx;
    if (to.burnTx !== undefined) next.burnTx = to.burnTx;
    return next;
  });
}

/** A wallet kept by an earlier version of the site. Only into an empty place: it never replaces words kept here. The same
 *  wallet again (the first move was cut off before the old copy went) changes nothing. */
export async function moveIn(k: Kept, words: string): Promise<Kept> {
  const sealed = await seal(words, k.address);
  return change(k.pool, (old) => {
    if (old?.address === k.address) return old;
    if (old && !old.backedUp) throw new Error("STAKING_WALLET_EXISTS");
    return { ...k, backedUp: false, sealed };
  });
}

/** The user's own wallet app signed as `address` (prove.ts): it holds the key, so the copy here is deleted. */
export const forgetWords = (pool: string, address: string): Promise<Kept> =>
  change(pool, (r) => ({ ...plain(mine(r, address)), backedUp: true, updatedAt: Date.now() }));
