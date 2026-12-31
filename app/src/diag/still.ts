/**
 * The page stood still when it went: told from a crash (diag/session.ts).
 *
 * A browser gives a tab that is closed half a second to say goodbye (`pagehide`), then ends it. A page that is busy with something longer
 * never says it, and the next start took it for a crash. So a small worker listens to the page's pulse: when none comes for STILL_MS it
 * writes down that the page stands still, and takes that back when the page goes on. What is still written down of a page that is gone
 * was written in its last moment. A page that crashes while it runs has nothing there.
 *
 * Costs the page one message every PULSE_MS while it is seen, and nothing at its start (the worker comes when the page first has time).
 * Without workers or a database nothing is written, and all is told as before.
 */
import { stillDb, type StillWord } from './stillDb';

/** Together well under the half second a browser gives. */
const PULSE_MS = 150;

let started = false;

/** Lets the worker listen to this page, as session `id`. */
export function watchStill(id: string): void {
  if (started || typeof Worker === 'undefined' || typeof document === 'undefined' || typeof indexedDB === 'undefined') return;
  started = true;
  const begin = (): void => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./still.worker.ts', import.meta.url), { type: 'module', name: 'pulse' });
    } catch {
      return;
    }
    let timer: ReturnType<typeof setInterval> | null = null;
    const say = (word: StillWord): void => worker.postMessage(word);
    // (a page nobody sees has slow timers, and is not closed by hand while it works)
    const follow = (): void => {
      const seen = document.visibilityState !== 'hidden';
      if (seen === !!timer) return;
      if (timer) clearInterval(timer);
      timer = seen ? setInterval(() => say({ pulse: id }), PULSE_MS) : null;
      if (!seen) say({ rest: id });
    };
    worker.onerror = () => {
      if (timer) clearInterval(timer);
      timer = null;
      document.removeEventListener('visibilitychange', follow);
    };
    document.addEventListener('visibilitychange', follow);
    window.addEventListener('pagehide', () => say({ rest: id }));
    follow();
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(begin, { timeout: 3000 });
  else setTimeout(begin, 500);
}

/** The sessions that are written down as standing still, and when each was seen so first; those that are `over` are forgotten. Never throws, never waits long. */
export async function stoodStill(over: (id: string) => boolean): Promise<ReadonlyMap<string, number>> {
  const none = new Map<string, number>();
  if (typeof indexedDB === 'undefined') return none;
  const read = stillDb().then((db) => new Promise<Map<string, number>>((ok, no) => {
    const out = new Map<string, number>(), t = db.transaction('still', 'readwrite'), q = t.objectStore('still').openCursor();
    q.onsuccess = () => {
      const c = q.result;
      if (!c) return;
      const id = String(c.key);
      if (over(id)) {
        out.set(id, Number(c.value) || 0);
        c.delete();
      }
      c.continue();
    };
    t.oncomplete = () => (db.close(), ok(out));
    t.onerror = t.onabort = () => (db.close(), no(t.error));
  }));
  return Promise.race([read, new Promise<Map<string, number>>((r) => setTimeout(() => r(none), 1000))]).catch(() => none);
}
