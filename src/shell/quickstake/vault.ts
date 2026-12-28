// The unfinished or not-yet-backed-up staking wallet, kept in this browser (B66, security review S7).
// The words are AES-256-GCM encrypted with a key the browser will not export; address, pool and progress are
// plain (public facts). `forgetWords` runs once the user's own wallet app has signed with that address.
// Nothing here is ever sent anywhere, logged, or put in an error.
import type { LocalKind } from "../../chains/shared/local-wallet";

/** Algorithm id of the stored words; an unknown one is refused (code standard rule 12). */
const ALG = "aes-256-gcm/v1";
const DB = "roof-quickstake";
const STORE = "wallets";
const IV_BYTES = 12;

/** How far the money is. `funding`: a send was started; `funded`: it arrived; `staked`; `added`: 1/3 covered. */
export type Stage = "made" | "funding" | "funded" | "staked" | "added";

export type Kept = {
  /** One unfinished wallet per pool. */
  pool: string;
  kind: LocalKind;
  address: string;
  /** The wallet that funds it and becomes the first covered wallet. */
  covered: string;
  /** What the user typed, 6-decimal USDC (string: bigint does not survive every store). */
  amount6: string;
  stage: Stage;
  backedUp: boolean;
  /** Solana: when the signed send went out. It can still land for a while, so it is not sent again before that. */
  sentAt?: number;
  /** Ethereum: the ETH send that already landed. */
  feeTx?: string;
  /** A bridged stake whose burn went out: the bridge is followed from here, never burned twice. */
  burnTx?: string;
  updatedAt: number;
};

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

export const update = (pool: string, address: string, to: Partial<Omit<Kept, "pool" | "address" | "kind">>): Promise<Kept> =>
  change(pool, (r) => ({ ...mine(r, address), ...to, updatedAt: Date.now() }));

/** The user's own wallet app signed as `address` (prove.ts): it holds the key, so the copy here is deleted. */
export const forgetWords = (pool: string, address: string): Promise<Kept> =>
  change(pool, (r) => ({ ...plain(mine(r, address)), backedUp: true, updatedAt: Date.now() }));
