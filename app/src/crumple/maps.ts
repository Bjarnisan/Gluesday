/**
 * The baked creases in memory, by asset. Opening a card and Undo need them before a frame draws and the bake runs in a worker, so
 * (as the glitter deposits do, glitter/deposit/cache.ts): `startBake` when the asset is registered or missed, an epoch the renderer
 * keys its frames on, a call when one is ready, and `whenCreasesReady` for exports. Never throws; a bad sheet draws nothing.
 *
 * No import of the asset store here (it imports this file).
 */
import type { CreaseMap } from './bake';

const ready = new Map<string, CreaseMap | null>();
const running = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let epoch = 0;
/** Some 9 MB each: the card on screen and a few steps of undo. */
const KEEP = 6;

export const creaseEpoch = (): number => epoch;
export function onCreasesReady(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** The picture; undefined = not baked (yet), null = this sheet cannot be read. */
export function creaseMap(id: string): CreaseMap | null | undefined {
  const m = ready.get(id);
  if (m) ready.delete(id), ready.set(id, m); // (most recently used last)
  return m;
}

/**
 * A sheet's rim alone (where the card's outline goes): a few milliseconds' work where the whole map is seconds', so that a card
 * being opened has its own outline from the first picture and only the paper's light comes later. The same numbers as the map's.
 */
const rims = new Map<string, CreaseMap['rim'] | null>(), rimming = new Set<Promise<void>>();
/** As creaseMap, the rim only: undefined = not there yet, null = this sheet has none (or cannot be read). */
export function creaseRim(id: string): CreaseMap['rim'] | null | undefined {
  const m = creaseMap(id);
  return m === undefined ? rims.get(id) : m?.rim ?? null;
}
export async function whenRimsReady(): Promise<void> {
  await Promise.all(rimming);
}
async function rim(id: string, blob: Blob): Promise<void> {
  const [{ bakeRim }, { decodeSheet }] = await Promise.all([import('./bake'), import('./format')]);
  const s = decodeSheet(new Uint8Array(await blob.arrayBuffer()));
  if (ready.has(id)) return;
  rims.set(id, s.off ? bakeRim(s, s.off) : null);
  epoch++;
  listeners.forEach((f) => f());
}

export function startBake(id: string, blob: Blob): Promise<void> {
  if (ready.has(id)) return Promise.resolve();
  const old = running.get(id);
  if (old) return old;
  // (a sheet that cannot be read says so below)
  const early = rim(id, blob).catch(() => {}).finally(() => rimming.delete(early));
  rimming.add(early);
  const p = bake(blob)
    .catch((e) => (console.warn('creases could not be read', e), null))
    .then((map) => {
      running.delete(id);
      rims.delete(id);
      ready.set(id, map);
      for (const k of ready.keys()) {
        if (ready.size <= KEEP) break;
        ready.delete(k);
      }
      epoch++;
      listeners.forEach((f) => f());
    });
  running.set(id, p);
  return p;
}
/** Something else a picture waits for in the same way (the sheet that wrinkles are cut from, render/foldsDraw.ts); a frame follows when it has come. */
export function waitFor(done: Promise<void>): void {
  const id = 'wait:' + epoch + ':' + running.size;
  running.set(id, done.catch(() => {}).then(() => {
    running.delete(id);
    epoch++;
    listeners.forEach((f) => f());
  }));
}
export async function whenCreasesReady(): Promise<void> {
  while (running.size) await Promise.all([...running.values()]);
}

async function bake(blob: Blob): Promise<CreaseMap> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (typeof Worker === 'undefined') {
    const [{ bakeSheet }, { decodeSheet }] = await Promise.all([import('./bake'), import('./format')]);
    return bakeSheet(decodeSheet(bytes));
  }
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<CreaseMap>((ok, no) => {
      w.onmessage = (e: MessageEvent<{ map?: CreaseMap; error?: string }>) => (e.data.map ? ok(e.data.map) : no(new Error(e.data.error)));
      w.onerror = (e) => no(new Error(e.message));
      w.postMessage({ do: 'bake', bytes });
    });
  } finally {
    w.terminate();
  }
}
