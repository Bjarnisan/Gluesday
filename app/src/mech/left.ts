/**
 * The card as somebody left it, for a photo: which door stands open and how far, what is pulled up or turned. How far each part goes and
 * how it bends is asked of the player that moves them on screen (player.ts), so there is one description of it. Pure.
 */
import { resolveLook } from '../model/look';
import type { ID, Layer, Project, Vec2 } from '../model/types';
import { apply, inv, mul, scaling, type Mat } from './frames';
import { Player, type MechConfig } from './player';
import { resolveMechanisms, type Geo, type Resolved } from './resolve';
import { MAIN_PART } from './tag';
import { allShut, isOpen } from './work';

/** How far each mechanism stands from shut (0) to the stop (1); a wheel: turns. What is not in it is at rest. */
export type Left = Readonly<Record<ID, number>>;

/** What the player needs to know of each mechanism. `k`: canvas px per mm. */
export const mechConfigs = (r: Resolved, k: number): MechConfig[] =>
  r.mechs.map((m) => ({ kind: m.kind, name: m.name, seed: m.seed, frame: mul(scaling(1 / k), m.frame), len: m.len, wid: m.kind === 'wheel' ? m.len * 2 : m.wid, travel: m.travel, stops: m.stops, up: m.up, hold: m.hold }));

/** How well the moving parts were made: the hand that cut the first of them. */
export function skillOf(p: Project, r: Resolved): number {
  const main = p.layers.find((l) => l.moves && !l.moves.on && l.moves.part === MAIN_PART[l.moves.kind] && l.moves.id === r.mechs[0]?.id);
  return (main && resolveLook(p, main).cut.skill) ?? 0.5;
}

/** The player without pictures: it only says where things are. */
function posed(p: Project, r: Resolved, left: Left): Player {
  const k = p.canvas.dpi / 25.4;
  const parts = r.mechs.flatMap((m, mech) => [...m.parts].map(([part, frame]) => ({ mech, part, m: mul(scaling(1 / k), frame), box: [0, 0, 0, 0] as [number, number, number, number], pic: 0 })));
  const player = new Player({ v: 1, w: p.canvas.widthPx / k, h: p.canvas.heightPx / k, skill: skillOf(p, r), light: [0, 0, 1], order: [], parts, mechs: mechConfigs(r, k) }, [], () => ({ width: 1, height: 1 }) as OffscreenCanvas);
  r.mechs.forEach((m, i) => {
    const q = player.motions[i];
    if (left[m.id] !== undefined) q.pos = q.target = left[m.id];
  });
  return player;
}

/**
 * The card with every part where it was left. What moves in the plane of the card is simply laid there; doors come back shut, with how far
 * each stands open, because an open door is no longer flat (`openDoors`). A door that was taken off to work behind it stands wide open.
 */
export function asLeft(p: Project, geo: Geo, left: Left): { project: Project; doors: Left } {
  const doors: Record<ID, number> = {};
  for (const m of resolveMechanisms(p, geo).mechs) if (m.kind === 'flap' && isOpen(p, m.id)) doors[m.id] = 1;
  let project = allShut(p, geo, (m) => m.kind === 'pullup');
  const r = resolveMechanisms(project, geo), player = posed(project, r, left), k = project.canvas.dpi / 25.4, moves = new Map<ID, Mat>();
  r.mechs.forEach((m, i) => {
    const pos = left[m.id];
    if (pos === undefined || m.kind === 'jack') return; // (let go, the string goes back)
    if (m.kind === 'flap') {
      if (pos > 0.01) doors[m.id] ??= Math.min(1, pos);
      return;
    }
    for (const [part, frame] of m.parts) {
      const by = mul(scaling(k), mul(player.lies(i, part).m, mul(inv(mul(scaling(1 / k), frame)), scaling(1 / k))));
      for (const [id, c] of r.carrier) if (c.mech === m.id && c.part === part) moves.set(id, by);
    }
  });
  if (moves.size) project = { ...project, layers: project.layers.map((l) => {
    const m = moves.get(l.id);
    if (!m) return l;
    const [x, y] = apply(m, [l.transform.x, l.transform.y]);
    return { ...l, transform: { ...l.transform, x, y, rotation: l.transform.rotation + Math.atan2(m[1], m[0]) } } as Layer;
  }) };
  return { project, doors };
}

export interface OpenDoor {
  id: ID;
  /** The door, everything on it, and the tape it hangs by. */
  ids: ReadonlySet<ID>;
  /** Middle of the crease on the card, mm (y down), the way from there to the free edge (unit), and how long and wide the door is, mm. */
  at: Vec2;
  way: Vec2;
  len: number;
  wid: number;
  /** How steep the paper is so far from the crease, radians: 0 = flat on the card, pi = turned right over. */
  slope(mm: number): number;
}

/** The doors of a card that stand open, with every door in it shut. */
export function openDoors(p: Project, geo: Geo, left: Left): OpenDoor[] {
  if (!Object.keys(left).length) return [];
  const r = resolveMechanisms(p, geo), player = posed(p, r, left), k = p.canvas.dpi / 25.4;
  return r.mechs.flatMap((m, i) => {
    if (m.kind !== 'flap' || !(left[m.id] > 0.002)) return [];
    const ids = new Set([...r.carrier].filter(([, c]) => c.mech === m.id && c.part === 'door').map(([id]) => id));
    for (const l of p.layers) if (l.kind === 'tape' && l.moves?.id === m.id) ids.add(l.id);
    const f = mul(scaling(1 / k), m.frame), long = Math.hypot(f[0], f[1]), { profile } = player.lies(i, 'door');
    return [{ id: m.id, ids, at: [f[4], f[5]] as Vec2, way: [f[0] / long, f[1] / long] as Vec2, len: m.len * long, wid: m.wid * Math.hypot(f[2], f[3]), slope: (mm: number) => profile(mm / long).slope }];
  });
}
