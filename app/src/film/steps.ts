/** EXPERIMENT (making-of film): the undo history -> what happened, step by step. Pure. */
import type { ID, Layer, Project } from '../model/types';

export type FilmStep =
  | { kind: 'add'; layer: Layer; before: Project; after: Project }
  | { kind: 'remove'; layer: Layer; before: Project; after: Project }
  | { kind: 'move'; layer: Layer; was: Layer; before: Project; after: Project }
  | { kind: 'change'; before: Project; after: Project };

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const bare = ({ transform: _t, name: _n, locked: _l, ...rest }: Layer): unknown => rest;

/** `states`: oldest first, the finished card last. Steps that change nothing you can see are dropped. */
export function filmSteps(states: readonly Project[]): FilmStep[] {
  const out: FilmStep[] = [];
  for (let i = 1; i < states.length; i++) {
    const before = states[i - 1], after = states[i];
    const was = new Map<ID, Layer>(before.layers.map((l) => [l.id, l]));
    const now = new Map<ID, Layer>(after.layers.map((l) => [l.id, l]));
    const added = after.layers.filter((l) => !was.has(l.id));
    const removed = before.layers.filter((l) => !now.has(l.id));
    const changed = after.layers.filter((l) => was.has(l.id) && !same(was.get(l.id), l));
    // one step at a time on film: what left first, then what arrived, each with a card state between
    let cur = before;
    for (const layer of removed) {
      const next = { ...cur, layers: cur.layers.filter((l) => l.id !== layer.id), desk: after.desk };
      out.push({ kind: 'remove', layer, before: cur, after: next });
      cur = next;
    }
    added.forEach((layer, n) => {
      const next = n === added.length - 1 ? after : { ...cur, layers: [...cur.layers, layer], desk: after.desk };
      out.push({ kind: 'add', layer, before: cur, after: next });
      cur = next;
    });
    if (added.length) continue;
    if (changed.length === 1 && !removed.length && same(bare(was.get(changed[0].id)!), bare(changed[0]))) out.push({ kind: 'move', layer: changed[0], was: was.get(changed[0].id)!, before, after });
    else if (changed.length || !same(before.background, after.background)) out.push({ kind: 'change', before: cur, after });
  }
  return out;
}
