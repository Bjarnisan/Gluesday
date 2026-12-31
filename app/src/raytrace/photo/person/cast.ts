/**
 * Where the light has to come from for the shadow of hand and phone to lie on the card: who takes a photo with their shadow in it is between the
 * window or lamp and the card. So the lamps of the shot stay as they are, and a part of the main light, as much as the shadow is to take, comes
 * from there instead (as if a part of the window or lamp were on that side of the table). The card is as bright as without the hand, and nothing
 * is painted. A shadow is known by its outline (LESSONS 3.1): of all places a lamp can hang, the one is taken from which the outline of the phone
 * and the fingers falls in the picture, seen from their broad side, coming in from where the photographer stands, with as much of the card shaded
 * as is asked for. And it is soft and faint: the lamp is as large as still leaves a phone and a hand to be told, and takes little. Pure.
 */
import { luminance, type RtCamera, type RtLight, type V3 } from '../../scene';
import { seenAt } from '../framing';
import { glow, type Placed } from '../light';
import { blocked, blockers, type Blocker } from '../places/shade';
import type { Face } from '../places/shadow';
import { add, dot, mul } from '../places/shapes';
import { unit } from '../things/mesh';
import { MAX_LIGHTS } from '../../shaders';
import { meshOf, type Person } from './pose';

/** What one knows it by: the phone and the fingers round it. An arm alone is a dark bar. */
const HELD = /phone|screen|finger|palm|ball|web/, ARMS = /arm|sleeve/;

/** With the control all the way right, so much of the main light is taken from the card, averaged over all of it. */
export const MOST_COVERED = 0.5;
/** Never more, or the card is not to be seen. */
const TOO_MUCH = 0.62;
/**
 * A faint shadow, always (the owner, 31 Dec: "I only want a faint shadow option as a harsh shadow doesn't make sense"; with a harsh one the person would move
 * or change the light; "a soft hand holding phone [...] helps sell the illusion").
 * Softness, 0..1: how large the lamp is that the hand hides, as half of the angle it is seen under, degrees. Even the clearest edge is wider than the owner's
 * real, harsh ones (7 to 11 mm across, 31 Dec).
 * Strength, 0 (can just be seen) to 1 (still faint): `take`, the share of all the light on the card that the middle of the shadow loses: about 8, 15 and 23 %
 * at the weak end, the middle and the strong end.
 */
export const softOf = (softness: number, strength = 0.5): { half: number; take: number } => {
  const s = Math.min(1, Math.max(0, softness)), t = Math.min(1, Math.max(0, strength));
  return { half: 1.3 * 2.3 ** s, take: 0.075 + 0.15 * Math.min(t, 0.5) + 0.16 * Math.max(0, t - 0.5) };
};
/**
 * How much redder than the main light the part is that the hand hides, so much cooler is its shade. By day: in the owner's own photos the shadow of the phone
 * is 1.2 to 2.7 times bluer against red than the lit part beside it, at a half to a fifth of the light (26 Dec), here for a faint one. By lamp or candle the
 * shade is the warmer side: 0.62 times as blue against red on a white sheet at a sixth of the light (31 Dec; the room and the table are warmer than the lamp).
 */
const COOLER = 1.16, BY_LAMP = 0.9;
/** At most this much of the main light goes where the hand hides it, or the card would look lit from there. */
const MOST_MOVED = 0.85;
/** The lamp that comes after (places/second.ts) gives back this much of a shot's light: the shadow is that much fainter. */
const AFTER = 0.95;
/** The table round the card may get this much more or less light than without the shadow, and no more. */
const TABLE = 0.08;

/**
 * What a sheet at `p` that looks along `n` gets of lamp `l` of radiance 1, past what is in the way. Evenly over the lamp: a
 * window or a room can be a metre and more across, seen from a card, and places/shade.ts seenOf gathers its samples in one half of such a one (40 % off).
 */
export function litOf(l: RtLight, p: V3, n: V3, by: readonly Blocker[], N = 32): number {
  let e = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    // (one sample in each square of the net, each at another place in it: bars of a window that run with the net are not met all at once, or never)
    const a = ((i + ((j * 0.618) % 1)) / N) * 2 - 1, b = ((j + ((i * 0.618) % 1)) / N) * 2 - 1;
    const d: V3 = [l.center[0] + l.u[0] * a + l.v[0] * b - p[0], l.center[1] + l.u[1] * a + l.v[1] * b - p[1], l.center[2] + l.u[2] * a + l.v[2] * b - p[2]];
    const c = Math.max(0, dot(d, n)) * Math.max(0, -dot(d, l.dir)), g = c > 0 ? glow(l.shape ?? 0, a, b) : 0;
    if (g > 0 && !(by.length && blocked(p, d, by))) e += (g * c) / dot(d, d) ** 2;
  }
  return (e * 4 * Math.hypot(...l.u) * Math.hypot(...l.v)) / (N * N) / Math.PI;
}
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

/** `v` turned by `a` radians about the upright. */
const about = (v: V3, a: number): V3 => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];

/**
 * A lamp of the shot that hand, phone and arm stand before hides far more than a faint shadow (a lamp behind the back of whoever takes it: half the light was
 * gone beside a card that stands). Then they take it from a little to the side, as the owner would (31 Dec): that lamp is turned about the upright, as little
 * as frees it, which leaves the table as light as it was. `points`: where on card and table it is looked at.
 */
function outOfTheWay(p: Placed, mid: V3, points: readonly { at: V3; n: V3 }[], by: readonly Blocker[], most: number, back?: V3 | null): void {
  const whole = points.map((q) => Math.max(1e-12, p.lamps.reduce((a, l) => a + luminance(l.radiance) * litOf(l, q.at, q.n, [], 8), 0) / Math.max(1e-6, 1 - p.room)));
  p.lamps.forEach((lamp, i) => {
    if (lamp.flash) return;
    const turned = (a: number): RtLight => ({ ...lamp, center: add(mid, about(add(lamp.center, mid, -1), a)), u: about(lamp.u, a), v: about(lamp.v, a), dir: about(lamp.dir, a) });
    const loses = (l: RtLight): number => Math.max(...points.map((q, k) => (luminance(l.radiance) * (litOf(l, q.at, q.n, [], 8) - litOf(l, q.at, q.n, by, 8))) / whole[k]));
    let best = lamp, lost = loses(lamp);
    for (let step = 1; step <= 18 && lost > most; step++) {
      const l = turned(((step % 2 ? 1 : -1) * Math.ceil(step / 2) * Math.PI) / 9);
      if (back && dot(unit(add(l.center, mid, -1)), back) > 0.05) continue;
      const now = loses(l);
      if (now < lost) { best = l; lost = now; }
    }
    p.lamps[i] = best;
  });
}

export interface Cast {
  /** The share of the lamp the hand hides that the person takes from the card. */
  covered: number;
  /** How much of what one knows them by falls in the picture, 0..1. */
  outline: number;
}

/**
 * Takes a part of the main light of `p` to where whoever takes the photo hides it, so that `amount` (0..1) of their shadow lies on `face` (one lamp more,
 * after all the others). `back`: the way to a wall or a sweep behind the card; no lamp goes there. `softness`, `strength`: softOf. `seen`: the camera: of a
 * card that is not wholly in the picture it is what is seen that counts.
 */
export function cast(p: Placed, face: Face, amount: number, person: Person, back?: V3 | null, seen?: RtCamera, softness = 0.5, strength = 0.5): Cast {
  const { half, take } = softOf(softness, strength);
  const i = p.lamps.findIndex((l) => !l.flash), sun = i < 0 ? p.suns[0] : null;
  let lamp = i < 0 ? null : p.lamps[i];
  if ((!lamp && !sun) || !(amount > 0) || p.lamps.length + p.suns.length >= MAX_LIGHTS) return { covered: 0, outline: 0 };
  const kind = sun ? 'sun' : p.key?.kind ?? 'window', { mid, n } = face, by = inTheWay(person);
  const inView = (s: V3): boolean => { const q = seen && seenAt(seen, s); return !seen || (!!q && Math.abs(q[0]) < 0.94 && Math.abs(q[1]) < 0.94); };
  const all = spotsOf(face), shown = all.filter(inView), spots = shown.length >= 8 ? shown : all;
  const reach = 1.4 * Math.max(Math.hypot(...face.x), Math.hypot(...face.y));
  const ground = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ at: [mid[0] + i * reach, mid[1] + j * reach, 0.4] as V3, n: [0, 0, 1] as V3 }))).filter((q) => inView(q.at));
  outOfTheWay(p, mid, [...spots.map((s) => ({ at: add(s, n, 0.4), n })), ...ground], by, take, back);
  if (i >= 0) lamp = p.lamps[i];
  const way = lamp ? add(lamp.center, mid, -1) : sun!.direction, near = lamp ? Math.hypot(...way) : 1, far = lamp ? Math.max(near, FAR) : near, to = unit(way);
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
  if (best.score === Infinity) return { covered: 0, outline: 0 };
  const dir: V3 = [Math.cos(best.el) * Math.cos(best.az), Math.cos(best.el) * Math.sin(best.az), Math.sin(best.el)];
  // the lamp that the hand hides: the main lamp's kind, there, as small as is to be told; of a sun, a lamp as round as the sun would be that soft
  const round = Math.tan((half * Math.PI) / 180) * FAR;
  const there = { ...(lamp ?? { shape: 0 }), ...(lamp ? lampAt(mid, dir, far, wide * best.k, tall * best.k, upright) : lampAt(mid, dir, FAR, round, round, false)), radiance: [1, 1, 1] } as RtLight;
  delete there.flash;
  const lit = litOf(there, mid, n, []), main = lamp ? litOf(lamp, mid, n, []) : 1, own = lamp ? lamp.radiance : sun!.color;
  if (!(lit > 1e-12) || !(main > 1e-12)) return { covered: 0, outline: 0 };
  /** All the light on the middle of the card, the room's share of the shot with it. */
  const whole = Math.max(1e-12, (p.lamps.reduce((a, l) => a + luminance(l.radiance) * litOf(l, mid, n, []), 0) + p.suns.reduce((a, l) => a + luminance(l.color), 0)) / Math.max(1e-6, 1 - p.room));
  // at the spot that is most hidden: what the lamps of the shot lose there by the hand themselves is part of what is asked for
  const dark = (l: RtLight, s: V3): number => { const from = add(s, n, 0.4), all = litOf(l, from, n, [], 10); return all > 1e-12 ? 1 - litOf(l, from, n, by, 10) / all : 0; };
  const worst = spots.reduce((a, s) => { const d = dark(there, s); return d > a.d ? { d, at: s } : a; }, { d: 0, at: mid });
  const others = p.lamps.reduce((a, l) => a + luminance(l.radiance) * litOf(l, add(worst.at, n, 0.4), n, []) * dark(l, worst.at), 0) / whole;
  const share = (luminance(own) * main) / whole, asked = Math.max(0, take / AFTER - others) / Math.max(1e-6, share);
  // the table keeps its light too: beside a card that stands, what comes from elsewhere lies on it otherwise than before (beside one that lies it is the same)
  const up: V3 = [0, 0, 1], table: V3 = [mid[0], mid[1], 0.4], sunway = sun ? unit(sun.direction) : up;
  const was = lamp ? litOf(lamp, table, up, []) / main : Math.max(0, sunway[2]) / Math.max(0.05, dot(sunway, n)), will = litOf(there, table, up, []) / lit;
  const onTable = (p.lamps.reduce((a, l) => a + luminance(l.radiance) * litOf(l, table, up, []), 0) + p.suns.reduce((a, l) => a + luminance(l.color) * Math.max(0, unit(l.direction)[2]), 0)) / Math.max(1e-6, 1 - p.room);
  const change = (luminance(own) * main * Math.abs(will - was)) / Math.max(1e-12, onTable);
  const part = Math.min(MOST_MOVED, asked, TABLE / Math.max(1e-9, change));
  // the part that goes there is redder by day than what stays; together they are the colour the main light had
  const day = kind === 'window' || kind === 'sun' || kind === 'softbox', cool = day ? COOLER : BY_LAMP, y = luminance(own), raw: V3 = [own[0] * cool, own[1], own[2] / cool], k = y / Math.max(1e-12, luminance(raw));
  const moved = raw.map((v, c) => Math.min(v * k, (0.95 * own[c]) / Math.max(1e-6, part)) * part) as V3, stays = own.map((v, c) => v - moved[c]) as V3;
  if (lamp) lamp.radiance = stays;
  else sun!.color = stays;
  p.lamps.push({ ...there, radiance: mul(moved, main / lit) });
  return { covered: best.covered, outline: best.outline };
}
