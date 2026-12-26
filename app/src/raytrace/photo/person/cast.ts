/**
 * Where the light has to come from for the shadow of hand and phone to lie on the card: who takes a photo with their shadow in it is between the
 * window or lamp and the card. So the lamps are not made darker: they are turned round the card (as if the table had been turned in the room)
 * and the main one hung higher or lower. A shadow is known by its outline (LESSONS 3.1): of all places a lamp can hang, the one is taken from
 * which the outline of the phone and the fingers falls in the picture, seen from their broad side, coming in from where the photographer stands,
 * with as much of the card shaded as is asked for. And it is soft (the owner, 26 Dec: nobody spends a long time on a card and then ruins its
 * photo with a harsh shadow): the lamp is as large as still leaves a phone and a hand to be told. Pure.
 */
import { luminance, type RtCamera, type RtLight, type V3 } from '../../scene';
import { seenAt } from '../framing';
import { turned, type Placed } from '../light';
import { blocked, blockers, seenOf, type Blocker } from '../places/shade';
import type { Face } from '../places/shadow';
import { add, dot, mul } from '../places/shapes';
import { unit } from '../things/mesh';
import { meshOf, type Person } from './pose';

/** What one knows it by: the phone and the fingers round it. An arm alone is a dark bar. */
const HELD = /phone|screen|finger|palm|ball|web/, ARMS = /arm|sleeve/;

/** With the control all the way right, so much of the main light is taken from the card, averaged over all of it. */
export const MOST_COVERED = 0.5;
/** Never more, or the card is not to be seen. */
const TOO_MUCH = 0.62;
/**
 * How soft it is, 0 (an edge) to 1 (no edge at all): how large the main lamp is, as half of the angle it is seen under, degrees.
 * How strong, 0 (hardly there) to 1 (as in a real photo): how much of its light comes from there, and half of the angle the rest is
 * seen under, degrees. The rest comes from the same side but from all round hand and phone, as the light of a whole room does. In
 * the owner's own photos the shadow of the phone keeps 20 to 57 % of the light, and it is to be "a bit weaker than this so it's
 * visible, but not distracting" (26 Dec): 60 to 70 % at its darkest in the middle of the slider.
 */
export const softOf = (softness: number, strength = 0.5): { half: number; firm: number; wide: number } => {
  const s = Math.min(1, Math.max(0, softness)), t = Math.min(1, Math.max(0, strength)), over = Math.max(0, 2 * t - 1);
  return { half: 0.35 * 7 ** s, firm: 0.08 + 0.4 * Math.min(t, 0.5) + 0.64 * over, wide: t < 0.5 ? 50 - 10 * t : 45 - 31 * over };
};
/**
 * The rest of the light is cooler than the lamp: behind a hand the lamp is gone and the light of the room stays. In the owner's own photos the
 * shadow of the phone is 1.2 to 2.7 times bluer against red than the lit part beside it (26 Dec). What is lit keeps its colour. Less so
 * for a faint shadow: the little that comes from the lamp would have to be red to make up for it, and tints the paper where it falls.
 */
const COOLER = 1.16;
/** The lamp is at least so far off, mm: from nearer the shadow of a phone is twice a phone, and only a piece of it finds room on the card. */
const FAR = 2500;
/** How high the main lamp may hang, degrees. A window is never overhead; a lamp on a table seldom. */
const HEIGHTS: Partial<Record<string, readonly number[]>> = { window: [22, 30, 38, 46, 54, 64, 70, 75], softbox: [30, 42, 54, 66, 76], lamp: [28, 38, 50, 62, 74], sun: [25, 35, 45, 55, 65, 72], candle: [18, 26, 34, 44], fire: [18, 26, 34, 44], fairy: [30, 45, 60] };
/** Where less than this of the outline can be had (a card that stands), no shape is tried for: the shadow is made weaker and left soft. */
const KNOWN = 0.4;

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

/** The points that draw the outline: round the edge of the phone, and the finger joints. */
export function outlineOf(p: Person): V3[] {
  const held: V3[] = [], slab = p.slabs[0];
  for (const [i, j] of [[-1, -1], [-1, -0.5], [-1, 0], [-1, 0.5], [-1, 1], [-0.5, 1], [0, 1], [0.5, 1], [1, 1], [1, 0.5], [1, 0], [1, -0.5], [1, -1], [0.5, -1], [0, -1], [-0.5, -1]]) held.push(add(add(slab.c, slab.x, i), slab.y, j));
  for (const l of p.lofts) if (/finger/.test(l.name)) for (const k of [0.45, 0.7, 0.9]) held.push(l.rings[Math.floor(k * (l.rings.length - 1))].c);
  return held;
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
  /** How much of what one knows them by falls in the picture, 0..1. */
  outline: number;
}

/**
 * Moves the lamps of `p` (in place) so that `amount` (0..1) of the person's shadow lies on `face`. `back`: the way to a wall or a sweep behind
 * the card; no lamp goes there. `softness`, `strength`: softOf. `seen`: the camera: of a card that is not wholly in the picture it is what is seen that counts.
 */
export function cast(p: Placed, face: Face, amount: number, person: Person, back?: V3 | null, seen?: RtCamera, softness = 0.5, strength = 0.5): Cast {
  const soft = softOf(softness, strength), { half } = soft;
  const i = p.lamps.findIndex((l) => !l.flash), lamp = i < 0 ? null : p.lamps[i], sun = lamp ? null : p.suns[0];
  if (!lamp && !sun) return { turn: 0, covered: 0, outline: 0 };
  const kind = sun ? 'sun' : p.key?.kind ?? 'window', { mid, n } = face, by = inTheWay(person);
  const inView = (s: V3): boolean => { const q = seen && seenAt(seen, s); return !seen || (!!q && Math.abs(q[0]) < 0.94 && Math.abs(q[1]) < 0.94); };
  const all = spotsOf(face), shown = all.filter(inView), spots = shown.length >= 8 ? shown : all;
  const way = lamp ? add(lamp.center, mid, -1) : sun!.direction, near = lamp ? Math.hypot(...way) : 1, far = lamp && amount > 0 ? Math.max(near, FAR) : near, to = unit(way);
  const az0 = Math.atan2(to[1], to[0]), el0 = Math.asin(Math.min(1, Math.max(0.05, to[2])));
  const wide = lamp ? Math.hypot(...lamp.u) : 0, tall = lamp ? Math.hypot(...lamp.v) : 0, upright = !!lamp && Math.abs(lamp.dir[2]) < 0.01 && el0 > 0.05;
  const held = inTheWay(person, HELD), arms = inTheWay(person, ARMS), outline = outlineOf(person);
  // (where they stand, seen from the card, along the table)
  const stands = add(person.stands, mid, -1), mine = unit([stands[0], stands[1], 0]);
  const xx = dot(face.x, face.x), yy = dot(face.y, face.y), slab = person.slabs[0], broad = unit(slab.z);
  /** How much of these points throws its shadow where the picture has something to show it on: the card, or less clearly the table round it. */
  const drawn = (points: readonly V3[], from: V3): number => {
    if (!points.length) return 0;
    let sum = 0;
    for (const q of points) {
      const d = add(q, from, -1), down = dot(d, n);
      if (down > -1e-9) continue;
      const t = -dot(add(q, mid, -1), n) / down;
      if (t < 0) continue;
      const s = add(q, d, t);
      if (!inView(s)) continue;
      const r = add(s, mid, -1);
      sum += Math.abs(dot(r, face.x)) < 1.05 * xx && Math.abs(dot(r, face.y)) < 1.05 * yy ? 1 : 0.4;
    }
    return sum / points.length;
  };
  const search = (target: number, small: boolean): { score: number; az: number; el: number; covered: number; outline: number; k: number } => {
    const k = lamp && small ? (Math.tan((half * Math.PI) / 180) * far) / Math.max(wide, 1) : 1;
    let best = { score: Infinity, az: az0, el: el0, covered: 0, outline: 0, k };
    for (const deg of [(el0 * 180) / Math.PI, ...(HEIGHTS[kind] ?? HEIGHTS.window!)]) {
      const el = (Math.max(15, Math.min(78, deg)) * Math.PI) / 180;
      for (let step = 0; step < 36; step++) {
        const turn = ((step <= 18 ? step : step - 36) * Math.PI) / 18, az = az0 + turn, dir: V3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
        if (back && dot(dir, back) > 0.05) continue;
        if (dot(dir, n) < 0.25) continue; // (the card would be in its own shade)
        // (never from the far side: a shadow of whoever takes it comes from where they are)
        if (target > 0 && Math.cos(az) * mine[0] + Math.sin(az) * mine[1] < 0.15) continue;
        // (else as little changed as may be; a high lamp throws a short, crisp shadow. With no shape to be had, the lamp keeps its height: the table
        // round a card that stands stays as light as it was)
        let score = 0.03 * (Math.abs(turn) / Math.PI) + (small ? 0.02 : 0.4) * Math.abs(el - el0) + 0.08 * Math.max(0, 1 - el);
        const from = add(mid, dir, lamp ? far : 1e5);
        let shape = 0;
        if (target > 0) {
          shape = drawn(outline, from);
          score += 1.1 * (1 - shape) + 0.3 * Math.max(0, 0.75 - Math.abs(dot(unit(add(from, slab.c, -1)), broad)));
        }
        if (score >= best.score) continue;
        const at = lamp ? lampAt(mid, dir, far, wide * k, tall * k, upright) : { center: from, u: [0, 0, 0] as V3, v: [0, 0, 0] as V3 };
        const c = covered(face, at.center, at.u, at.v, by, spots);
        if (c > ceiling) continue;
        score += 1.5 * Math.abs(c - target) + 1.5 * Math.max(0, 0.6 * target - c);
        if (score >= best.score) continue;
        // (of that, a good part is to be what one knows it by, and little of it bare arm)
        if (target > 0) score += 1.6 * Math.max(0, 0.75 * target - covered(face, at.center, at.u, at.v, held, spots)) + 0.7 * Math.max(0, covered(face, at.center, at.u, at.v, arms, spots) - 0.3 * target);
        if (score < best.score) best = { score, az, el, covered: c, outline: shape, k };
      }
    }
    return best;
  };
  const target = MOST_COVERED * Math.min(1, Math.max(0, amount));
  // (and never so much over what was asked for that the card is not to be seen)
  const ceiling = Math.min(TOO_MUCH, target + 0.18);
  let best = search(target, true);
  // no shape to be had: less of it, and soft, not a band across the picture
  if (target > 0 && best.outline < KNOWN && Math.abs(n[2]) < 0.7) best = search(0.45 * target, false);
  if (best.score === Infinity) return { turn: 0, covered: 0, outline: 0 };
  const turn = best.az - az0, dir: V3 = [Math.cos(best.el) * Math.cos(best.az), Math.cos(best.el) * Math.sin(best.az), Math.sin(best.el)];
  // the light on the card stays what it was: a smaller lamp shines the harder
  const before = lamp ? seenOf(lamp, mid, [], n, 24) : 0;
  turned(p, mid, turn);
  const firm = target > 0 ? soft.firm : 1, open = Math.tan((soft.wide * Math.PI) / 180);
  /** The rest of the light: `flat` of it on the card, of the colour `of`. */
  const round = (away: number, width: number, height: number, standing: boolean, of: V3, flat: number, like: Partial<RtLight> = {}): void => {
    const l = { ...like, ...lampAt(mid, dir, away, width, height, standing), radiance: of } as RtLight, all = seenOf(l, mid, [], n, 24);
    if (all > 1e-12) p.lamps.push({ ...l, radiance: mul(of, flat / all) });
  };
  /** The two parts of the light `all`: what comes from the lamp, and what comes round the hand, which is cooler. Together they are `all`. */
  const parted = (all: V3): { key: V3; rest: V3 } => {
    const cool = 1 + (COOLER - 1) * Math.min(1, firm / softOf(0).firm), y = luminance(all), raw: V3 = [all[0] / cool, all[1], all[2] * cool], k = y / Math.max(1e-12, luminance(raw));
    // (never so cool that the lamp's own part would have less than nothing of a colour)
    const rest = raw.map((v, c) => Math.min(v * k, (0.95 * all[c]) / Math.max(1e-6, 1 - firm))) as V3;
    return { rest, key: all.map((v, c) => (v - (1 - firm) * rest[c]) / firm) as V3 };
  };
  if (lamp) {
    Object.assign(lamp, lampAt(mid, dir, far, wide * best.k, tall * best.k, upright));
    const after = seenOf(lamp, mid, [], n, 24);
    if (after > 1e-12 && before > 1e-12) lamp.radiance = mul(lamp.radiance, before / after);
    if (firm < 1) {
      const w = Math.max(wide, open * near);
      const { key, rest } = parted(lamp.radiance);
      round(near, w, w * Math.min(1.5, tall / Math.max(wide, 1e-6)), upright, rest, (1 - firm) * after, lamp);
      lamp.radiance = mul(key, firm);
    }
  } else if (sun) {
    const y = luminance(sun.color), strength = (sun.color.map((x) => x) as V3);
    sun.color = y > 0 ? mul(strength, Math.max(0.2, dot(to, n)) / Math.max(0.2, dot(dir, n))) : strength;
    sun.direction = dir;
    if (firm < 1) {
      const { key, rest } = parted(sun.color);
      round(1500, open * 1500, open * 1500, false, rest, 1 - firm);
      sun.color = mul(key, firm);
    }
    if (target > 0) sun.radius = Math.max(sun.radius, Math.sin((half * Math.PI) / 180));
  }
  return { turn, covered: best.covered, outline: best.outline };
}
