/**
 * Where the light has to come from for the person's shadow to lie on the card: who takes a photo with their shadow in it stands between the
 * window or lamp and the card. So the lamps are not made darker: they are turned round the card (as if the table had been turned in the room),
 * the main one hung higher or lower, and it is as far off as it looks small from a card that somebody photographs from a hand away, so that a
 * finger's shadow has an edge. How much shadow lies on the card is what is asked for; all else stays as near as it was. Pure.
 */
import { luminance, type RtCamera, type RtLight, type V3 } from '../../scene';
import { seenAt } from '../framing';
import { turned, type Placed } from '../light';
import { blocked, blockers, seenOf, type Blocker } from '../places/shade';
import type { Face } from '../places/shadow';
import { add, dot, mul } from '../places/shapes';
import { unit } from '../things/mesh';
import { meshOf, type Person } from './pose';

/** What one knows a photographer's shadow by: the thing held and the fingers round it, and a head on its shoulders. A forearm alone is a dark bar. */
const HELD = /phone|camera|finder|screen|lens|finger|palm|ball|web/, HEAD = /head|hair|nape|neck|ear|chest/;

/** With the control all the way right, so much of the main light is taken from the card, averaged over all of it. */
export const MOST_COVERED = 0.5;
/** Never more, or the card is not to be seen. */
const TOO_MUCH = 0.62;
/** How large the main lamp is at most, as half of the angle it is seen under, degrees: the shadow of a hand a few hands off then has a shape. */
const SMALL: Partial<Record<string, number>> = { window: 0.9, softbox: 1.8, lamp: 0.9, fire: 2.4, fairy: 2.4, candle: 0.9 };
/** How high the main lamp may hang, degrees. A window is never overhead; a lamp on a table seldom. */
const HEIGHTS: Partial<Record<string, readonly number[]>> = { window: [22, 30, 38, 46, 54, 64], softbox: [30, 42, 54, 66, 76], lamp: [28, 38, 50, 62, 74], sun: [25, 35, 45, 55, 65], candle: [18, 26, 34, 44], fire: [18, 26, 34, 44], fairy: [30, 45, 60] };

/** What the person is as something in the way of light: each part by itself, coarse. `of`: only the parts of these names. */
export function inTheWay(p: Person, of?: RegExp): Blocker[] {
  const has = (name: string): boolean => !of || of.test(name);
  return [...p.lofts.filter((l) => has(l.name)).map((l) => ({ lofts: [l], slabs: [] })), ...p.slabs.filter((s) => has(s.name)).map((s) => ({ lofts: [], slabs: [s] }))].flatMap((part) => blockers(meshOf({ ...p, ...part }, 8).put([], 0, 0, 0, 0)));
}

const spotsOf = ({ mid, x, y }: Face): V3[] => Array.from({ length: 35 }, (_, i) => add(add(mid, x, -0.92 + 0.46 * (i % 5)), y, -0.92 + (1.84 * Math.floor(i / 5)) / 6));

/** The share of the card (of its spots) from which a lamp with its middle at `centre`, half sides u and v, is hidden. */
export function covered(face: Face, centre: V3, u: V3, v: V3, by: readonly Blocker[], spots = spotsOf(face)): number {
  const on = [centre, add(centre, u, 0.6), add(centre, u, -0.6), add(centre, v, 0.6), add(centre, v, -0.6)];
  let hidden = 0;
  for (const s of spots) {
    const from = add(s, face.n, 0.4);
    for (const q of on) if (blocked(from, add(q, from, -1), by)) hidden++;
  }
  return hidden / (spots.length * on.length);
}

/** A lamp at `dir` (unit, from `mid`), `far` off, half as wide and half as high as given; `upright`: a window or a fire, in its wall. */
function lampAt(mid: V3, dir: V3, far: number, wide: number, tall: number, upright: boolean): Pick<RtLight, 'center' | 'u' | 'v' | 'dir'> {
  const az = Math.atan2(dir[1], dir[0]), el = Math.asin(Math.min(1, dir[2])), right: V3 = [-Math.sin(az), Math.cos(az), 0];
  const up: V3 = upright ? [0, 0, 1] : [-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)];
  return {
    center: add(mid, dir, far), u: mul(right, wide), v: mul(up, upright ? Math.min(tall, dir[2] * far * 0.92) : tall),
    dir: upright ? [-Math.cos(az), -Math.sin(az), 0] : mul(dir, -1),
  };
}

export interface Cast {
  /** How far all lamps were turned round the card, radians. */
  turn: number;
  /** The share of the main light the person takes from the card. */
  covered: number;
}

/**
 * Moves the lamps of `p` (in place) so that `amount` (0..1) of the person's shadow lies on `face`. `back`: the way to a wall or a sweep behind
 * the card; no lamp goes there. `seen`: the camera: of a card that is not wholly in the picture it is what is seen that counts.
 */
export function cast(p: Placed, face: Face, amount: number, person: Person, back?: V3 | null, seen?: RtCamera): Cast {
  const i = p.lamps.findIndex((l) => !l.flash), lamp = i < 0 ? null : p.lamps[i], sun = lamp ? null : p.suns[0];
  if (!lamp && !sun) return { turn: 0, covered: 0 };
  const kind = sun ? 'sun' : p.key?.kind ?? 'window', { mid } = face, by = inTheWay(person);
  const inView = (s: V3): boolean => { const q = seen && seenAt(seen, s); return !seen || (!!q && Math.abs(q[0]) < 0.94 && Math.abs(q[1]) < 0.94); };
  const all = spotsOf(face), shown = all.filter(inView), spots = shown.length >= 8 ? shown : all;
  const way = lamp ? add(lamp.center, mid, -1) : sun!.direction, far = lamp ? Math.hypot(...way) : 1, to = unit(way);
  const az0 = Math.atan2(to[1], to[0]), el0 = Math.asin(Math.min(1, Math.max(0.05, to[2])));
  // (as large as it was, but no larger than leaves a shape to a shadow)
  const most = Math.tan(((SMALL[kind] ?? 5) * Math.PI) / 180) * far;
  const wide = lamp ? Math.hypot(...lamp.u) : 0, tall = lamp ? Math.hypot(...lamp.v) : 0, k = lamp ? Math.min(1, most / Math.max(wide, 1)) : 1;
  const upright = !!lamp && Math.abs(lamp.dir[2]) < 0.01 && el0 > 0.05;
  const target = MOST_COVERED * Math.min(1, Math.max(0, amount)), held = inTheWay(person, HELD), head = person.head ? inTheWay(person, HEAD) : null;
  let best = { score: Infinity, az: az0, el: el0, covered: 0 };
  for (const deg of [(el0 * 180) / Math.PI, ...(HEIGHTS[kind] ?? HEIGHTS.window!)]) {
    const el = (Math.max(15, Math.min(78, deg)) * Math.PI) / 180;
    for (let n = 0; n < 36; n++) {
      const turn = ((n <= 18 ? n : n - 36) * Math.PI) / 18, az = az0 + turn, dir: V3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
      if (back && dot(dir, back) > 0.05) continue;
      if (dot(dir, face.n) < 0.25) continue; // (the card would be in its own shade)
      // (a high lamp throws a short, crisp shadow)
      const cheap = 0.05 * (Math.abs(turn) / Math.PI) + 0.02 * Math.abs(el - el0) + 0.05 * Math.max(0, 1 - el);
      if (cheap >= best.score) continue;
      const at = lamp ? lampAt(mid, dir, far, wide * k, tall * k, upright) : { center: add(mid, dir, 1e5), u: [0, 0, 0] as V3, v: [0, 0, 0] as V3 };
      const c = covered(face, at.center, at.u, at.v, by, spots);
      if (c > TOO_MUCH) continue;
      let score = Math.abs(c - target) + cheap;
      if (score >= best.score) continue;
      // (of that, a good part is to be what one knows it by)
      if (target > 0) score += 0.6 * Math.max(0, 0.6 * target - covered(face, at.center, at.u, at.v, held, spots)) + (head ? 0.5 * Math.max(0, 0.5 * target - covered(face, at.center, at.u, at.v, head, spots)) : 0);
      if (score < best.score) best = { score, az, el, covered: c };
    }
  }
  if (best.score === Infinity) return { turn: 0, covered: 0 };
  const turn = best.az - az0, dir: V3 = [Math.cos(best.el) * Math.cos(best.az), Math.cos(best.el) * Math.sin(best.az), Math.sin(best.el)];
  // the light on the card stays what it was: the smaller lamp shines the harder
  const before = lamp ? seenOf(lamp, mid, [], face.n, 24) : 0;
  turned(p, mid, turn);
  if (lamp) {
    Object.assign(lamp, lampAt(mid, dir, far, wide * k, tall * k, upright));
    const after = seenOf(lamp, mid, [], face.n, 24);
    if (after > 1e-12 && before > 1e-12) lamp.radiance = mul(lamp.radiance, before / after);
  } else if (sun) {
    const y = luminance(sun.color), strength = (sun.color.map((x) => x) as V3);
    sun.color = y > 0 ? mul(strength, Math.max(0.2, dot(to, face.n)) / Math.max(0.2, dot(dir, face.n))) : strength;
    sun.direction = dir;
  }
  return { turn, covered: best.covered };
}
