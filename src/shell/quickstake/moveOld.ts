// Wallets made before the key page existed (28 Dec 2026) were kept under roof.money itself. Each moves to the key page
// once; the copy here is deleted only after the key page has it and has read it back. If anything fails it stays.
// Remove this file once no such wallet can be left.
import type { Kept } from "../../keys/protocol";

const DB = "roof-quickstake";
const STORE = "wallets";
const ALG = "aes-256-gcm/v1";

type Old = Kept & { sealed?: { alg: string; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer; key: CryptoKey } };

/** The old database, or null when this browser never had one (it is not created). */
function openOld(): Promise<IDBDatabase | null> {
  return new Promise((ok, no) => {
    const req = indexedDB.open(DB);
    let fresh = false;
    req.onupgradeneeded = () => {
      fresh = true;
      req.transaction?.abort();
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = (e) => {
      e.preventDefault();
      if (fresh) ok(null);
      else no(new Error("STORAGE_BLOCKED"));
    };
  });
}

const run = <T>(db: IDBDatabase, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => new Promise((ok, no) => {
  const tx = db.transaction(STORE, mode);
  const req = f(tx.objectStore(STORE));
  tx.oncomplete = () => ok(req.result);
  tx.onerror = tx.onabort = () => no(new Error("STORAGE_BLOCKED"));
});

export async function moveOld(pool: string, moveIn: (a: { kept: Kept; words: string }) => Promise<Kept>): Promise<void> {
  const db = await openOld();
  if (!db) return;
  try {
    if (!db.objectStoreNames.contains(STORE)) return;
    const old = await run<Old | undefined>(db, "readonly", (s) => s.get(pool));
    if (!old) return;
    const { sealed, ...kept } = old;
    if (sealed && !old.backedUp) {
      if (sealed.alg !== ALG) throw new Error("STAKING_WALLET_UNREADABLE");
      const words = new TextDecoder().decode(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: sealed.iv, additionalData: new TextEncoder().encode(old.address) }, sealed.key, sealed.data));
      const now = await moveIn({ kept, words }).catch((e: unknown) => {
        // Another unsaved wallet is kept there. This one waits here until that one is saved.
        if (e instanceof Error && e.message === "STAKING_WALLET_EXISTS") return null;
        throw e;
      });
      if (!now) return;
      if (now.address !== old.address) throw new Error("STAKING_WALLET_UNREADABLE");
    }
    await run(db, "readwrite", (s) => s.delete(pool));
  } finally {
    db.close();
  }
}
