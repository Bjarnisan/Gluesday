/**
 * Opening a mechanism to work on it, and putting it back. Pure. A door and the cover of a wheel are taken off for the moment; a figure
 * stays pulled up. What was added meanwhile lands where it was put: behind the door, on the figure, on the wheel.
 */
import { pruneGroups, type GroupSet } from '../model/groups';
import { relinearise } from '../model/groupsHeal';
import type { ID, Layer, MoveTag, Project, Vec2 } from '../model/types';
import { apply, gain, layerToCard } from './frames';
import { boxOfRings, resolveMechanisms, type Geo, type Mech, type Resolved } from './resolve';

export interface Pile {
  layers: Layer[];
  groups: GroupSet | undefined;
}

/** Is it held open to work on? */
export const isOpen = (p: Pick<Project, 'layers'>, id: ID): boolean => p.layers.some((l) => l.moves?.id === id && (l.moves.off || (l.moves.up ?? 0) > 0));

const settle = (layers: readonly Layer[], groups: GroupSet | undefined): Pile => {
  const set = pruneGroups(layers, groups);
  return { layers: relinearise(layers, set), groups: set };
};

export function openOrShut(p: Project, geo: Geo, r: Resolved, mech: Mech, open: boolean): Pile {
  const parent: Record<ID, ID> = { ...(p.groups?.parent ?? {}) };
  let layers = [...p.layers];
  const done = () => settle(layers, p.groups ? { ...p.groups, parent } : undefined);

  if (mech.kind === 'pullup') {
    const pocket = layers.find((l) => l.moves?.id === mech.id && !l.moves.on && l.moves.part === 'pocket');
    if (!pocket) return done();
    const M = layerToCard(pocket);
    const by = open ? (-mech.travel * p.canvas.dpi) / 25.4 : (layers.find((l) => l.moves?.id === mech.id && (l.moves.up ?? 0) > 0)?.moves?.up ?? 0);
    const [ox, oy] = apply(M, [0, 0]);
    const [x, y] = apply(M, [0, by]);
    const riders = new Set(layers.filter((l) => r.carrier.get(l.id)?.mech === mech.id && r.carrier.get(l.id)?.part === 'slider').map((l) => l.id));
    const sit = (l: Layer): Layer => {
      const tag: MoveTag = l.moves ? { ...l.moves } : { v: 1, id: mech.id, kind: mech.kind, part: 'slider', on: true };
      if (open) tag.up = -by;
      else delete tag.up;
      return { ...l, moves: tag, transform: { ...l.transform, x: l.transform.x + x - ox, y: l.transform.y + y - oy } };
    };
    // (in front of the strip, behind the pocket, in the order they were laid)
    const up = layers.filter((l) => riders.has(l.id)).map(sit);
    layers = layers.filter((l) => !riders.has(l.id));
    layers.splice(layers.findIndex((l) => l.id === pocket.id), 0, ...up);
    const gid = parent[pocket.id];
    if (gid) for (const l of up) parent[l.id] = gid;
    return done();
  }

  const lid = mech.kind === 'flap' ? 'door' : 'cover';
  if (open) {
    layers = layers.map((l) => {
      const c = r.carrier.get(l.id);
      // (the tape that holds it comes off with it)
      if (c?.mech !== mech.id || (c.part !== lid && !(c.part === 'pin' && mech.kind === 'wheel') && !(c.part === 'still' && l.kind === 'tape' && l.moves))) return l;
      return { ...l, visible: false, moves: { ...(l.moves ?? { v: 1, id: mech.id, kind: mech.kind, part: lid, on: true }), off: true } } as Layer;
    });
    return done();
  }

  const back = layers
    .filter((l) => l.moves?.id === mech.id && l.moves.off)
    .map((l) => {
      const { off: _off, ...tag } = l.moves!;
      return { ...l, visible: true, moves: tag } as Layer;
    });
  const ids = new Set(back.map((l) => l.id));
  const first = layers.findIndex((l) => ids.has(l.id));
  if (first < 0) return done();
  const disc = layers.find((q) => q.moves?.id === mech.id && q.moves.part === 'disc' && !q.moves.on);
  let top = first;
  layers.forEach((l, i) => {
    if (i < first || ids.has(l.id)) return;
    const b = boxOfRings(geo.rings(l.id));
    if (!b) return;
    const mid: Vec2 = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const d = Math.hypot(mid[0] - mech.reach.x, mid[1] - mech.reach.y);
    if (d < mech.reach.r) top = i;
    if (disc && !l.moves && d < mech.len * gain(mech.frame)) {
      layers[i] = { ...l, moves: { v: 1, id: mech.id, kind: 'wheel', part: 'disc', on: true } } as Layer;
      if (parent[disc.id]) parent[l.id] = parent[disc.id];
    }
  });
  const rest = (from: number, to: number) => layers.slice(from, to).filter((l) => !ids.has(l.id));
  layers = [...rest(0, top + 1), ...back, ...rest(top + 1, layers.length)];
  return done();
}

/** The card with everything put back: what is given away is never half open. The very same project when nothing was. `except`: what stays. */
export function allShut(p: Project, geo: Geo, except: (m: Mech) => boolean = () => false): Project {
  let q = p;
  for (const m of resolveMechanisms(p, geo).mechs) {
    if (!isOpen(q, m.id) || except(m)) continue;
    const r = resolveMechanisms(q, geo);
    const now = r.mechs.find((x) => x.id === m.id);
    if (now) q = { ...q, ...openOrShut(q, geo, r, now, false) };
  }
  return q;
}
