/**
 * What tape holds each piece to, by id: asked for every row of the Layers list, by the status line and by every edit, at every step of a
 * drag. `tapedSets` (model/tapeHold.ts) answers for one list of layers and works it out anew for the next one, although only a place
 * differs; here the answer is kept as long as nothing it is made from has changed: the strips, the groups (what is hidden), the canvas,
 * and which pieces there are. A strip that does not say itself what it holds is measured against the pieces where they lie: with one of
 * those on the card nothing is kept from one list to the next.
 */
import { tapedSets } from '../model/tapeHold';
import type { ID, Layer, Project } from '../model/types';

/** `card`: a strip that reaches the card holds it there. `pieces`: it is only tied to other pieces. */
export type TapedMap = ReadonlyMap<ID, 'card' | 'pieces'>;
type Cards = Pick<Project, 'layers' | 'groups'> & Partial<Pick<Project, 'canvas'>>;
interface Kept {
  groups: Project['groups'];
  canvas: Project['canvas'] | undefined;
  map: TapedMap;
}

const kept = new WeakMap<readonly Layer[], Kept>();
/** The list asked about last. */
let last: { layers: readonly Layer[]; k: Kept } | null = null;

/** The same strips and the same pieces in the same order, whatever became of the pieces. */
const sameTape = (a: readonly Layer[], b: readonly Layer[]): boolean =>
  a.length === b.length && b.every((l, i) => (l.kind === 'tape' ? l === a[i] && !!l.holds : l.id === a[i].id && a[i].kind !== 'tape'));

export function tapedMap(project: Cards): TapedMap {
  const { layers, groups, canvas } = project;
  const hit = kept.get(layers);
  if (hit && hit.groups === groups && hit.canvas === canvas) return hit.map;
  let map: TapedMap;
  if (last && last.k.groups === groups && last.k.canvas === canvas && sameTape(last.layers, layers)) map = last.k.map;
  else {
    const m = new Map<ID, 'card' | 'pieces'>();
    for (const s of tapedSets(project)) for (const p of s.pieces) if (!m.has(p.id)) m.set(p.id, s.anchors.length ? 'card' : 'pieces');
    map = m;
  }
  const k = { groups, canvas, map };
  kept.set(layers, k);
  last = { layers, k };
  return map;
}
