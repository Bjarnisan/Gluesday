/**
 * Thrown-away pieces whose moving picture is still in the air (DOC-178): the desk has recorded them, but shows their
 * scraps only when they have landed. A time limit lets go of them if no 'landed' ever comes.
 */
import { onRemoved } from '../fx/events';
import type { ID } from '../model/types';
import type { DeskEvent, DeskScene } from './types';

/** How long after it should have landed a piece is let go of anyway, ms. */
const LATE_MS = 1000;

/** By the id of the moving piece (a torn one has two). */
const inAir = new Map<string, { layer: ID; late: ReturnType<typeof setTimeout> }>();
const watchers = new Set<() => void>();

function land(ids: string[]): void {
  let any = false;
  for (const id of ids) {
    const f = inAir.get(id);
    if (!f) continue;
    clearTimeout(f.late);
    any = inAir.delete(id);
  }
  if (any) watchers.forEach((w) => w());
}

// (listens from the moment it is loaded: a delete is told of before the desk draws it)
onRemoved((e) => {
  if (e.type === 'leaving') {
    const { id, layerId } = e.piece;
    clearTimeout(inAir.get(id)?.late);
    inAir.set(id, { layer: layerId, late: setTimeout(() => land([id]), e.inMs + LATE_MS) });
  } else if (e.type === 'landed') land([e.id]);
  else land([...inAir].filter(([, f]) => e.layerIds.includes(f.layer)).map(([id]) => id));
});

export const anyInAir = (): boolean => inAir.size > 0;

/** Calls `fn` whenever something has landed. */
export function onLanded(fn: () => void): () => void {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}

/** The scene without what is still on its way. */
export function withoutFlying(scene: DeskScene, events: readonly DeskEvent[] | undefined): DeskScene {
  if (!inAir.size || !events) return scene;
  const layers = new Set([...inAir.values()].map((f) => f.layer));
  const hidden = new Set(events.flatMap((e) => ((e.k === 'discard' || e.k === 'tape') && layers.has(e.of) ? [e.id] : [])));
  return hidden.size ? { ...scene, scraps: scene.scraps.filter((s) => !hidden.has(s.event)) } : scene;
}
