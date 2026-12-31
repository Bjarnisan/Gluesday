/**
 * The page stood still when it went: told from a crash (diag/session.ts).
 *
 * A browser gives a tab that is closed half a second to say goodbye (`pagehide`), then ends it. A page that is busy with something longer
 * never says it, and the next start took it for a crash. So a small worker listens to the page's pulse: when none comes for STILL_MS it
 * writes down that the page stands still, and takes that back when the page goes on. What is still written down of a page that is gone
 * was written in its last moment. A page that crashes while it runs has nothing there.
 *
 * The pulse beats only while something could stand still: from the first input or the first piece of work (diag/awake.ts) until REST_MS
 * after the last. Then the page says that it rests, and nothing wakes it: a card that lies there costs no battery. What is lost: a page
 * that begins to stand still out of complete rest, with work that told nobody, and is closed in that moment is told as a crash, as before.
 *
 * Costs the page one message every PULSE_MS while it is awake, and nothing at its start (the worker comes when the page first has time).
 * Without workers or a database nothing is written, and all is told as before.
 */
import { keptAwake, onStir, REST_MS } from './awake';
import { stillDb, type StillWord } from './stillDb';

/** Together well under the half second a browser gives. */
const PULSE_MS = 150;

const INPUT = ['pointerdown', 'pointermove', 'pointerup', 'click', 'keydown', 'keyup', 'wheel', 'touchmove', 'paste', 'drop', 'change'] as const;

/** Beats while the page is awake and seen, says once that it rests, and then keeps still. */
export function pulse(id: string, say: (word: StillWord) => void): { stir(): void; stop(): void } {
  let timer: ReturnType<typeof setInterval> | null = null, last = 0;
  const rest = (): void => {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
    say({ rest: id });
  };
  const stir = (): void => {
    last = performance.now();
    // (a page nobody sees has slow timers, and is not closed by hand while it works)
    if (timer || document.visibilityState === 'hidden') return;
    say({ pulse: id });
    timer = setInterval(() => (!keptAwake() && performance.now() - last > REST_MS ? rest() : say({ pulse: id })), PULSE_MS);
  };
  const follow = (): void => (document.visibilityState === 'hidden' ? rest() : stir());
  const gone = (): void => (rest(), say({ rest: id }));
  document.addEventListener('visibilitychange', follow);
  window.addEventListener('pagehide', gone);
  onStir(stir);
  const stop = (): void => {
    if (timer) clearInterval(timer);
    timer = null;
    onStir(null);
    document.removeEventListener('visibilitychange', follow);
    window.removeEventListener('pagehide', gone);
  };
  return { stir, stop };
}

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
    const { stir, stop } = pulse(id, (word) => worker.postMessage(word));
    // (first of all, before the program's own: what an input sets going may hold the page at once)
    for (const kind of INPUT) window.addEventListener(kind, stir, { capture: true, passive: true });
    worker.onerror = () => {
      stop();
      for (const kind of INPUT) window.removeEventListener(kind, stir, { capture: true });
    };
    // (the start is work too)
    stir();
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
