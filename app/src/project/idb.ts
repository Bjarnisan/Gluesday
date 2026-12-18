/**
 * Minimal promise wrapper around IndexedDB for the autosave (no dependency).
 * Two object stores: 'records' (small JSON records by key) and 'blobs' (asset bytes by asset id).
 */
// Legacy internal id from when the app was called "Cut & Paste Christmas", kept ON PURPOSE:
// renaming the database would orphan every existing autosave (and its photos). Not user-visible.
const DB_NAME = 'cut-paste-christmas';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

export function idbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('records')) db.createObjectStore('records');
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error('IndexedDB open failed'));
      };
      req.onblocked = () => {
        /* another tab holds an old version; wait */
      };
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function getRecord<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction('records', 'readonly');
  return (await req(tx.objectStore('records').get(key))) as T | undefined;
}

export async function getBlobKeys(): Promise<string[]> {
  const db = await openDb();
  const tx = db.transaction('blobs', 'readonly');
  return (await req(tx.objectStore('blobs').getAllKeys())) as string[];
}

export async function getBlobRecord<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction('blobs', 'readonly');
  return (await req(tx.objectStore('blobs').get(key))) as T | undefined;
}

/** One atomic write: put a record, put new blobs, delete stale blobs. */
export async function writeBatch(op: { records?: Record<string, unknown>; putBlobs?: Record<string, unknown>; deleteBlobs?: string[]; deleteRecords?: string[] }): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  const rs = tx.objectStore('records');
  const bs = tx.objectStore('blobs');
  for (const [k, v] of Object.entries(op.putBlobs ?? {})) bs.put(v, k);
  for (const k of op.deleteBlobs ?? []) bs.delete(k);
  for (const [k, v] of Object.entries(op.records ?? {})) rs.put(v, k);
  for (const k of op.deleteRecords ?? []) rs.delete(k);
  await done(tx);
}

export async function clearAll(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  tx.objectStore('records').clear();
  tx.objectStore('blobs').clear();
  await done(tx);
}
