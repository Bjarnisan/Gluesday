/** The little database of diag/still.ts: session id -> since when its page stood still. */

/** From the page to the worker: it lives, or it need not be listened to for a while. */
export type StillWord = { pulse: string } | { rest: string };

export const stillDb = (): Promise<IDBDatabase> =>
  new Promise((ok, no) => {
    const q = indexedDB.open('gluesday-still', 1);
    q.onupgradeneeded = () => void q.result.createObjectStore('still');
    q.onsuccess = () => ok(q.result);
    q.onerror = q.onblocked = () => no(q.error);
  });
