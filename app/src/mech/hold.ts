/** Where card hands (View > Show hands) have a part that moves: on the card in the program, and on the page that a receiver opens. */
import type { MechKind, Vec2 } from '../model/types';
import { doorFinger, handFor, type Grab, type Which } from '../hands/holding';
import type { PoseId } from '../hands/shape';
import { apply, type Mat } from './frames';
import type { Player } from './player';

/** How a hand has each of them: a door is pushed by one finger, a string has nothing to put the fingers under. */
export const HOLDS: Record<MechKind, PoseId> = { flap: 'point', pullup: 'tips', wheel: 'tips', jack: 'pinch' };

/** Which hand has hold of part `i` now, and where. `v`: card mm to px. Nothing: a door that stands up needs no hand. */
export function holdPart(p: Player, i: number, v: Mat, left: boolean, opening: boolean, aimed: boolean): Partial<Record<Which, Grab>> {
  type P = [number, number];
  const m = p.c.mechs[i], pose = HOLDS[m.kind], put = (q: Vec2): P => apply(v, apply(m.frame, q)) as P, from = (a: P, b: P): P => [b[0] - a[0], b[1] - a[1]];
  const at = apply(v, p.handle(i)) as P, o = put([0, 0]);
  if (m.kind === 'jack') return { lead: { at, pose, aimed } };
  if (m.kind === 'flap') {
    const g = doorFinger(o, at, from(o, put([m.len, 0])), opening);
    return g ? { [handFor(g.out!, left)]: { ...g, aimed } } : {};
  }
  // a wheel by its rim, from outside
  if (m.kind === 'wheel') return { lead: { at, pose, into: from(at, o), out: from(o, at), aimed } };
  // the tab of a figure by its side, so that what comes up is seen: from the nearer side of the card, in its middle third with the leading hand
  const share = (at[0] - v[4]) / (v[0] * p.c.w), onLeft = share < 1 / 3 || (share < 2 / 3 && left);
  const across = from(o, put([1, 0])), way = across[0] < 0 === onLeft ? 1 : -1, out: P = [across[0] * way, across[1] * way + Math.abs(across[0]) * 0.35];
  const l5 = (5 * Math.hypot(v[0], v[1])) / (Math.hypot(...across) || 1);
  return { [onLeft === left ? 'lead' : 'other']: { at: [at[0] + across[0] * way * l5, at[1] + across[1] * way * l5], pose, into: [-out[0], -out[1]], out, aimed } };
}
