/**
 * The glitter on a photo's bright spots goes where the photo goes (GLU-NEW-1). Every edit passes here (state/store.ts, before
 * followGlitter): the made glue takes the photo's own transform, so the glitter poured on it follows as glued glitter does; a
 * new crop lays the same dabs again; a photo that is deleted takes its dabs and glitter with it.
 */
import { produce } from 'immer';
import type { GlitterLayer, GlueLayer, Project } from '../../model/types';
import { allLayers } from '../../model/pages';
import { dabStrokes, placeOf, readSpots, type SpotPlace } from './record';

const sameTransform = (a: SpotPlace['transform'], b: SpotPlace['transform']): boolean => {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof SpotPlace['transform']>) if (a[k] !== b[k]) return false;
  return true;
};
const sameCrop = (a: SpotPlace, b: SpotPlace): boolean => a.cx === b.cx && a.cy === b.cy && a.k === b.k;

export function followSpots(prev: Project, next: Project): Project {
  if (prev === next || (prev.layers === next.layers && prev.background === next.background)) return next;
  const made = next.layers.filter((l): l is GlueLayer => l.kind === 'glue' && !!l.spots);
  if (!made.length) return next;
  const gone = new Set<string>();
  const changes: { id: string; visible?: boolean; place?: SpotPlace; strokes?: boolean; after?: string }[] = [];
  for (const g of made) {
    const rec = readSpots(g.spots);
    if (!rec) continue;
    const was = placeOf(prev, rec.of);
    const is = placeOf(next, rec.of);
    if (!was) continue; // a new pair, or a copy whose photo stayed behind
    if (!is || (rec.of === 'card' && was.photo !== is.photo)) {
      gone.add(g.id);
      continue;
    }
    const change: (typeof changes)[number] = { id: g.id };
    if (!sameTransform(was.transform, is.transform)) change.place = is;
    if (!sameCrop(was, is)) change.place = is, (change.strokes = true);
    if (rec.of !== 'card') {
      const a = prev.layers.find((l) => l.id === rec.of)!;
      const b = next.layers.find((l) => l.id === rec.of)!;
      if (a.visible !== b.visible) change.visible = b.visible; // own flag: the dabs keep the photo's own
      // brought to the front or sent back: the dabs stay right on top of the photo
      const order = (p: Project) => p.layers.filter((l) => l.kind !== 'glitter' && !(l.kind === 'glue' && l.spots)).findIndex((l) => l.id === rec.of);
      if (order(prev) !== order(next)) change.after = rec.of;
    }
    if (Object.keys(change).length > 1) changes.push(change);
  }
  if (!gone.size && !changes.length) return next;
  return produce(next, (d) => {
    const glitterOn = (glue: string) => d.layers.filter((l): l is GlitterLayer => l.kind === 'glitter' && l.follow?.glue.length === 1 && l.follow.glue[0] === glue);
    for (const c of changes) {
      const g = d.layers.find((l) => l.id === c.id) as GlueLayer;
      if (c.place) {
        g.transform = c.place.transform;
        if (c.strokes) g.strokes = dabStrokes(readSpots(g.spots)!, { cx: c.place.cx, cy: c.place.cy, k: c.place.k, scale: c.place.transform.scale, dpi: d.canvas.dpi }, g.laid?.skill ?? 1, g.seed);
      }
      const on = glitterOn(c.id);
      if (c.visible !== undefined) for (const l of [g, ...on]) l.visible = c.visible; // own flag
      if (c.after) {
        const ids = new Set([c.id, ...on.map((l) => l.id)]);
        const pair = d.layers.filter((l) => ids.has(l.id));
        d.layers = d.layers.filter((l) => !ids.has(l.id));
        d.layers.splice(d.layers.findIndex((l) => l.id === c.after) + 1, 0, ...pair);
      }
    }
    for (const id of gone) {
      const on = glitterOn(id);
      const drop = new Set([id, ...on.map((l) => l.id)]);
      d.layers = d.layers.filter((l) => !drop.has(l.id));
      for (const l of on) if (l.depositId && !allLayers(d as Project).some((x) => x.kind === 'glitter' && x.depositId === l.depositId)) delete d.assets[l.depositId];
    }
  });
}
