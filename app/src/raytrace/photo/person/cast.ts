/**
 * The shadow of whoever takes the photo. It is worked out from the body itself (pose.ts) as a shade on the light of the finished shot: of what comes back
 * from a place, a small share is gone where hand and phone stand between it and a soft light on the photographer's side. No lamp of the shot is moved, added
 * or turned down, so the picture with the shadow is the picture without it times the shade, and nothing else (31 Dec: by turning and adding lamps the card
 * changed, the table glared and pieces got second shadows).
 * Where that light comes from is chosen so that the shadow lies over a lower part of the card, with the corner of the phone and the fingers on it: a shadow
 * is known by its outline (LESSONS 3.1). The shader does the same sums with the same numbers (shaders.ts handShade). Pure.
 */
import { luminance, type RtCamera, type RtLight, type V3 } from '../../scene';
import { HAND_CAPSULES, HAND_VEC4S } from '../../shaders';
import { seenAt } from '../framing';
import type { Face } from '../places/shadow';
import { add, cross, dot, mul } from '../places/shapes';
import { unit } from '../things/mesh';
import { len, sub } from './loft';
import type { Person } from './pose';

/**
 * A faint shadow as it comes (the owner, 31 Dec: "I only want a faint shadow option as a harsh shadow doesn't make sense"; "a soft hand holding phone [...]
 * helps sell the illusion"), and stronger when asked for (1 Jan: "Make sure the max is higher").
 * Softness, 0..1: `edge`, how wide the edge of the shadow is, mm. In the owner's own photos, harsh ones, 7 to 11 mm (31 Dec): a little firmer than those at the clear end, else it is read as the light of the room.
 * Strength, 0 (can just be seen) over the middle (faint: what it is at first) to 1 (plainly there, as under a lamp): `take`, the share of the light that is gone
 * in the middle of the shadow. At the right end the picture keeps 0.4 to 0.45 of the light there.
 */
export const softOf = (softness: number, strength = 0.5): { edge: number; take: number } => {
  const s = Math.min(1, Math.max(0, softness)), t = Math.min(1, Math.max(0, strength));
  return { edge: 5 * 2.6 ** s, take: 0.1 + 0.2 * Math.min(t, 0.5) + 0.6 * Math.max(0, t - 0.5) };
};

/** With "Shadow size" at 0..1, the share of the card that is to lie in the shadow. */
export const coverOf = (amount: number): number => 0.08 + 0.28 * Math.min(1, Math.max(0, amount));

/** Between two points, as thick at each end as given. */
export interface Capsule {
  a: V3;
  ra: number;
  b: V3;
  rb: number;
}

/** What of the person is in the way of the light: the phone as a flat slab with round corners, the hand and arm as capsules. */
export interface Hand {
  phone: { c: V3; x: V3; y: V3; w: number; h: number; round: number };
  parts: Capsule[];
}

/** Into how many capsules each part is cut. */
const CUTS: readonly (readonly [RegExp, number])[] = [[/^finger/, 4], [/^forearm|^sleeve/, 4], [/^arm|inside/, 3], [/palm|ball|web/, 2]];

export function handOf(p: Person): Hand {
  const slab = p.slabs[0], parts: Capsule[] = [];
  for (const l of p.lofts) {
    const cuts = CUTS.find(([of]) => of.test(l.name))?.[1] ?? 2, last = l.rings.length - 1, from = Math.min(1, last), to = Math.max(from, last - 1);
    // (the rings at the very ends are closed to nothing: from the second to the last but one)
    const at = (i: number): { c: V3; r: number } => { const q = l.rings[Math.round(from + ((to - from) * i) / cuts)]; return { c: q.c, r: Math.sqrt(len(q.a) * len(q.b)) }; };
    for (let i = 0; i < cuts; i++) {
      const a = at(i), b = at(i + 1);
      parts.push({ a: a.c, ra: a.r, b: b.c, rb: b.r });
    }
  }
  return { phone: { c: slab.c, x: unit(slab.x), y: unit(slab.y), w: len(slab.x), h: len(slab.y), round: slab.round }, parts: parts.slice(0, HAND_CAPSULES) };
}

/** Whether the hand is in the way from `p` towards `d` (unit). */
export function hidden({ phone, parts }: Hand, p: V3, d: V3): boolean {
  const n = cross(phone.x, phone.y), down = dot(d, n);
  if (Math.abs(down) > 1e-6) {
    const t = dot(sub(phone.c, p), n) / down;
    if (t > 0) {
      const q = sub(add(p, d, t), phone.c), x = Math.abs(dot(q, phone.x)) - (phone.w - phone.round), y = Math.abs(dot(q, phone.y)) - (phone.h - phone.round);
      if (Math.hypot(Math.max(x, 0), Math.max(y, 0)) <= phone.round && Math.max(x, y) <= phone.round) return true;
    }
  }
  for (const { a, ra, b, rb } of parts) {
    const u = sub(b, a), w = sub(p, a), A = dot(u, u), B = dot(u, d), C = dot(u, w), D = dot(d, w);
    const s = Math.min(1, Math.max(0, (C - B * D) / Math.max(1e-6, A - B * B))), t = Math.max(0, s * B - D), r = ra + (rb - ra) * s;
    const q = sub(add(w, d, t), mul(u, s));
    if (t > 0 && dot(q, q) < r * r) return true;
  }
  return false;
}

/**
 * Where a second lamp matters, there are two shadows (the owner, 1 Jan: "some of the photos I sent has a double shadow of the phone"). In those the second is
 * 0.15 to 0.3 as strong as the first and lies beside it, overlapping. `rel`: what it gives the card against the first one (counted as a quarter to two fifths, or it is not seen);
 * `dir`: the first way, turned towards where the second lamp is from the first, by 8 to 18 degrees, so that both are seen; `hue`: its colour against the
 * first one's. None where the second lamp gives under an eighth.
 */
export function secondOf(face: Face, lamps: readonly RtLight[], first: V3): { dir: V3; rel: number; hue: V3 } | null {
  const { mid, n } = face;
  const of = lamps.filter((l) => !l.flash).map((l) => {
    const way = sub(l.center, mid), d = unit(way);
    return { l, d, gives: (luminance(l.radiance) * len(l.u) * len(l.v) * Math.max(0, dot(n, d)) * Math.max(0, -dot(l.dir, d))) / Math.max(1, dot(way, way)) };
  }).sort((a, b) => b.gives - a.gives);
  const [a, b] = of;
  if (!b || !(a.gives > 0) || b.gives < 0.12 * a.gives) return null;
  const apart = sub(b.d, a.d);
  let side = sub(apart, mul(first, dot(apart, first)));
  if (len(side) < 1e-3) side = cross(first, n);
  side = unit(side);
  const turn = Math.min(18, Math.max(8, (Math.acos(Math.min(1, Math.max(-1, dot(a.d, b.d)))) * 180) / Math.PI / 4)) * (Math.PI / 180);
  let dir = add(mul(first, Math.cos(turn)), side, Math.sin(turn));
  if (dot(dir, n) < 0.3) dir = add(mul(first, Math.cos(turn)), side, -Math.sin(turn));
  const hue = (c: number): number => Math.min(1.35, Math.max(0.75, (b.l.radiance[c] / Math.max(1e-9, luminance(b.l.radiance))) / Math.max(1e-6, a.l.radiance[c] / Math.max(1e-9, luminance(a.l.radiance)))));
  return { dir: unit(dir), rel: Math.min(0.4, Math.max(0.25, b.gives / a.gives)), hue: [hue(0), hue(1), hue(2)] };
}

export interface Cast {
  /** What the shader reads (HAND_VEC4S of four numbers); nothing when no shadow is asked for. */
  data?: Float32Array;
  /** The way to the light that the hand hides, from the card. */
  dir: V3;
  /** The share of what is seen of the card that lies in the shadow, and of its middle. */
  covered: number;
  middle: number;
  /** The share of the light the second shadow takes; 0: there is one. */
  second: number;
  /** How many corners of the phone and tips of fingers fall on the card. */
  corners: number;
  tips: number;
}

const NOTHING: Cast = { dir: [0, 0, 1], covered: 0, middle: 0, second: 0, corners: 0, tips: 0 };

/**
 * Where the shadow of `person` is to lie on `face`, seen by `seen`. `amount`: "Shadow size" (the person is already as large as it says, pose.ts sized).
 * `byDay`: the shade of a day is a little cooler than what is lit, of a lamp a little warmer (the owner's photos: 26 Dec by day, 31 Dec by a lamp).
 * `lamps`: those of the shot, for a second shadow by lamp light (secondOf). By day there is the window, and one shadow.
 */
export function cast(face: Face, amount: number, person: Person, seen: RtCamera, softness = 0.5, strength = 0.5, byDay = true, lamps: readonly RtLight[] = []): Cast {
  if (!(amount > 0)) return NOTHING;
  const { mid, x, y, n } = face, hand = handOf(person), anchor = hand.phone.c, goal = coverOf(amount);
  const inView = (s: V3): boolean => { const q = seenAt(seen, s); return !!q && Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95; };
  const spot = (u: number, v: number): V3 => add(add(add(mid, x, u), y, v), n, 0.4);
  const spots = Array.from({ length: 13 * 17 }, (_, i) => { const u = -0.95 + (1.9 * (i % 13)) / 12, v = -0.95 + (1.9 * Math.floor(i / 13)) / 16; return { p: spot(u, v), middle: Math.abs(u) < 0.45 && Math.abs(v) < 0.45 }; }).filter((s) => inView(s.p));
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => add(add(hand.phone.c, hand.phone.x, i * hand.phone.w * 0.9), hand.phone.y, j * hand.phone.h * 0.9));
  const tips = person.lofts.filter((l) => /^finger/.test(l.name)).map((l) => l.rings[Math.max(0, l.rings.length - 3)].c);
  const stands = sub(person.stands, mid), towards = unit([stands[0], stands[1], 0]), below = unit(seen.down);
  /** Of these points of the person, how many throw their shadow on what is seen of the card, seen along `d`. */
  const onCard = (points: readonly V3[], d: V3): number => points.filter((q) => {
    const s = add(q, d, -dot(sub(q, mid), n) / dot(d, n)), r = sub(s, mid);
    return Math.abs(dot(r, x)) < dot(x, x) && Math.abs(dot(r, y)) < dot(y, y) && inView(s);
  }).length;
  let best: Cast = NOTHING, score = Infinity, far = 1;
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
    const to = add(add(mid, x, i * 0.22), y, j * 0.22), way = sub(anchor, to), d = unit(way);
    if (dot(d, n) < 0.3) continue; // (light that grazes the card throws a shadow as long as the table)
    let all = 0, centre = 0, centres = 0;
    for (const s of spots) {
      const h = hidden(hand, s.p, d) ? 1 : 0;
      all += h;
      if (s.middle) (centre += h), centres++;
    }
    const covered = all / Math.max(1, spots.length), middle = centre / Math.max(1, centres), c = onCard(corners, d), f = onCard(tips, d);
    // (as much as is asked for; a corner of the phone and the fingers on the card; the middle left alone; a lower part, on the side of whoever takes it)
    const off = sub(to, mid), side = dot(off, towards) / Math.max(1, len(off)), low = dot(off, below) / Math.max(1, len(off));
    const now = 8 * Math.abs(covered - goal) + (covered < 0.75 * goal || covered > 1.3 * goal ? 3 : 0) + 1.5 * middle + (c ? 0 : 0.6) + 0.2 * Math.max(0, 3 - f) + (f < 2 ? 2 : 0) - 0.25 * low - 0.15 * side;
    if (now < score) (score = now), (far = len(way)), (best = { dir: d, covered, middle, second: 0, corners: c, tips: f });
  }
  if (score === Infinity || best.covered <= 0) return NOTHING;
  const { edge, take } = softOf(softness, strength), tint = byDay ? [1.08, 1, 0.86] : [0.88, 1, 1.12];
  const data = new Float32Array(HAND_VEC4S * 4);
  // (the first shadow is as it was, as strong as asked for; the second lies beside it with its own, weaker share)
  const two = byDay ? null : secondOf(face, lamps, best.dir), other = two ? take * two.rel : 0;
  data.set([...best.dir, (0.8 * edge) / far, take * tint[0], take * tint[1], take * tint[2], hand.parts.length]);
  if (two) data.set([...two.dir, (1.1 * edge) / far, ...two.hue.map((h, c) => Math.min(0.9, other * tint[c] * h)), 0], 20);
  data.set([...hand.phone.c, hand.phone.round, ...hand.phone.x, hand.phone.w, ...hand.phone.y, hand.phone.h], 8);
  hand.parts.forEach((q, i) => data.set([...q.a, q.ra, ...q.b, q.rb], 28 + 8 * i));
  return { ...best, second: other, data };
}
