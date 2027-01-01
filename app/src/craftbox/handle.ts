/**
 * A pipe cleaner that stands up from the card as a handle (RND-228): it comes up out of one hole, goes over in an arch and down into the other.
 * Behind the card its ends are bent flat, or they come out under the card's edge and are twisted round the legs. The line it takes is worked out
 * here, once, for all views: Standard paints along it (handleSprite.ts), in 3D paper and in a photo it is a body (three/scene3d/handle.ts).
 *
 * Measured on one real handle made by hand (holes 77 mm apart, 12 mm from the edge, 6 mm thick): the arch reaches 0.8 of its span and leans some
 * 60 degrees; one leg nearly lies down, the other climbs; its furthest point is at 0.7 of the way. The ends are twisted on 17 and 25 mm from the
 * holes, once round and a little more, and 8 and 13 mm of them stand off. Where two strands touch, their middles are 0.55 of the thickness apart.
 *
 * Its frame: mm at scale 1, x and y as in the layer (y down), z up from the card's face.
 */
import { mulberry32 } from '../util/random';
import { noise } from './canvas';
import { add, cross, unit, type V3 } from './pompom';

export type P2 = [number, number];

/** How high an arch may be and how far it may lean (either way), and what a new one has. */
export const HANDLE_MM = { min: 8, max: 120 } as const, LEAN_MAX = 80;

export interface HandleLook {
  a: P2;
  b: P2;
  sizeMm: number;
  seed: number;
  /** 1 - the skill of who bent it. */
  slop: number;
  /** A pipe cleaner with the dense fur of today (CraftLayer.furV). */
  dense?: true;
  /** From the card to the furthest point of the arch, along it. */
  heightMm: number;
  /** Degrees from upright; more than 0: to the left of the way from a to b (up, when it runs from left to right). */
  lean: number;
  ends: 'twisted' | 'flat';
  /** From each hole to the edge of the card on the side it leans to; null: too far away to bend an end round it. */
  edge: [number | null, number | null];
  /** Is there a sheet to go down through? Else that leg only stands on what is there. */
  through: [boolean, boolean];
  /** Its ends were left standing outwards (PipeHandle.endsV). */
  endsOut?: true;
}

/** One stretch of the wire, a point every STEP mm, and two directions square to it that do not wind about it. */
export interface Strand { at: V3[]; way: V3[]; side: V3[]; up: V3[]; /** It is cut off here (its first or last point), not hidden in a hole or under the card. */ cut: [boolean, boolean]; /** For each point: those of the other strands that touch it there. */ near: (V3[] | null)[] }
export interface HandleForm { strands: Strand[]; look: HandleLook; /** The way it leans over the card, a unit. */ v: P2; /** The highest point of its wire. */ topMm: number }

export const STEP = 0.5;
/** No part of it stands higher over the card than this, mm: the height the shadows of the everyday view count with. */
export const handleTopMm = (sizeMm: number, heightMm: number, lean: number): number => heightMm * Math.min(1, Math.cos((Math.max(0, Math.abs(lean) - 26) * Math.PI) / 180)) * 1.15 + 1.5 * sizeMm;
/** Two strands wound tightly round each other: how far apart their middles are, share of the thickness; and how the bend is shared between leg and end. */
const TOUCH = 0.55, LEG_GIVES = 0.35;
/** An end is not long enough for an edge further from its hole than this. */
export const ROUND_EDGE_MM = 22;

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6))); return t * t * (3 - 2 * t); };
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const gap = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The same line with a point every STEP mm. */
function evenly(line: readonly V3[]): V3[] {
  const out: V3[] = [line[0]];
  let left = STEP;
  for (let i = 1; i < line.length; i++) {
    let from = line[i - 1], d = gap(from, line[i]);
    while (d >= left) { from = mix(from, line[i], left / d); out.push(from); d = gap(from, line[i]); left = STEP; }
    left -= d;
  }
  return out;
}

/** Two directions square to the line at every point, turning no more than the line does. */
function framed(at: V3[], cut: [boolean, boolean]): Strand {
  const n = at.length, way = at.map((_, k) => unit(add(at[Math.min(n - 1, k + 1)], at[Math.max(0, k - 1)], -1)));
  const side: V3[] = [], up: V3[] = [];
  let s = unit(cross(Math.abs(way[0][2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], way[0]));
  for (let k = 0; k < n; k++) {
    s = unit(add(s, way[k], -dot(s, way[k])));
    side.push(s);
    up.push(cross(way[k], s));
  }
  return { at, way, side, up, cut, near: at.map(() => null) };
}

/** Where a strand is `d` mm along it. */
export function placeOn(s: Strand, d: number): { from: V3; along: V3; side: V3; up: V3; k: number } {
  const q = Math.min(s.at.length - 1, Math.max(0, d / STEP)), i = Math.min(s.at.length - 2, Math.floor(q)), t = q - i;
  return { from: mix(s.at[i], s.at[i + 1], t), along: unit(mix(s.way[i], s.way[i + 1], t)), side: unit(mix(s.side[i], s.side[i + 1], t)), up: unit(mix(s.up[i], s.up[i + 1], t)), k: Math.round(q) };
}

/** What would go higher than that bends over before it. */
function bowed(o: HandleLook, z: number): number {
  const most = handleTopMm(o.sizeMm, o.heightMm, o.lean) - 0.7 * o.sizeMm, from = 0.86 * most;
  return z <= from ? z : from + (most - from) * (1 - Math.exp((from - z) / (most - from)));
}

/** The arch as this hand bent it, from hole to hole. Even from a God-like one, but still wire. */
function arch(o: HandleLook, u: P2, v: P2, L: number): V3[] {
  const { slop, seed } = o, rnd = mulberry32(seed ^ 0x2f6b11), H = o.heightMm, R = o.sizeMm / 2, some = (): number => (rnd() < 0.5 ? -1 : 1) * (0.45 + 0.55 * rnd());
  // its top is not in the middle, and one half leans further over than the other
  const skew = some() * Math.min(0.26, 0.012 + 0.85 * slop), over = some() * (1.5 + 46 * slop), full = 0.9 + 0.2 * (rnd() - 0.5) * slop;
  const sag = [H * (0.012 + 0.16 * slop), 0.22 + 3 * slop, 0.1 + 0.7 * slop], long = 2.2 * H + 0.6 * L;
  // where fingers held it while it was bent it has corners
  const kinks = Array.from({ length: 2 + Math.floor(3 * rnd()) }, () => ({ at: 0.12 + 0.76 * rnd(), by: some() * (0.15 + 5.5 * slop), out: some() * (0.1 + 3 * slop), wide: 5 + 6 * rnd() }));
  const line: V3[] = [], n = 400;
  for (let i = 0; i <= n; i++) {
    const t = i / n, q = Math.PI * t, sin = Math.sin(q), free = Math.min(1, 1.7 * sin), d = t * long;
    let s = (L / 2) * (1 - Math.cos(q)) + skew * L * sin * sin, h = H * sin ** full, off = 0;
    s += free * (sag[1] * noise(d / 17, 0.3, seed + 61) + sag[2] * noise(d / 6, 0.6, seed + 62));
    h += free * (sag[0] * noise(d / 42, 1.3, seed + 63) + sag[1] * noise(d / 15, 1.7, seed + 64));
    off += free * (0.8 * sag[0] * noise(d / 38, 2.3, seed + 65) + 0.8 * sag[1] * noise(d / 14, 2.7, seed + 66));
    for (const k of kinks) { const w = free * Math.max(0, 1 - (Math.abs(t - k.at) * long) / k.wide); h += k.by * w * 0.6; off += k.out * w; }
    h = Math.max(0, h);
    const lean = (Math.max(-LEAN_MAX - 6, Math.min(LEAN_MAX + 6, o.lean + over * Math.cos(q))) * Math.PI) / 180, out = h * Math.sin(lean) + off * Math.cos(lean), z = h * Math.cos(lean) - off * Math.sin(lean);
    line.push([o.a[0] + u[0] * s + v[0] * out, o.a[1] + u[1] * s + v[1] * out, bowed(o, z)]);
  }
  const even = evenly(line), last = even.length - 1;
  // it comes straight up out of the hole, and lies on its own hairs where it lies down
  const laid = even.map((p, i): V3 => {
    const [k, [hx, hy]] = i < last / 2 ? [i, o.a] : [last - i, o.b], d = k * STEP, b = smooth(0, 1.5 * R, d), far = Math.hypot(p[0] - hx, p[1] - hy);
    return [hx + (p[0] - hx) * b, hy + (p[1] - hy) * b, Math.max((p[2] - d) * b + d, 0.6 * R * smooth(0.3 * R, 1.1 * R, far))];
  });
  const down = (h: P2, there: boolean): V3[] => (there ? [[h[0], h[1], -2.4], [h[0], h[1], -1.2]] : []);
  return evenly([...down(o.a, o.through[0]), ...laid, ...down(o.b, o.through[1]).reverse()]);
}

/** An end that comes from behind the card and is wound round the leg: its own line; the leg gives way a little (`leg` is changed). */
function wound(o: HandleLook, leg: V3[], frame: Strand, v: P2, which: 0 | 1, hand: number): V3[] {
  const rnd = mulberry32(o.seed ^ (0x7711 + 977 * which)), { slop, sizeMm } = o, R = sizeMm / 2, skill = 1 - slop, edge = o.edge[which], n = leg.length - 1, side = o.lean < 0 ? -1 : 1;
  // (counted from its hole)
  const ix = (k: number): number => (which ? n - k : k), hole = leg[ix(4)], most = Math.floor(0.36 * n);
  // over the edge first: only there can it reach the leg
  let first = 0;
  if (edge !== null) while (first < most && ((leg[ix(first)][0] - hole[0]) * v[0] + (leg[ix(first)][1] - hole[1]) * v[1]) * side < edge) first++;
  else first = Math.round((2 + 0.8 * R) / STEP);
  first = Math.min(most, first + Math.round((edge === null ? 1 : 2.5 + 10 * slop * rnd()) / STEP));
  // close neat turns from a sure hand; a child gets it round once
  const turns = 0.75 + 2.4 * skill ** 4 + 0.5 * slop * rnd(), pitch = sizeMm * (1.02 + 3.4 * slop), room = Math.max(6, Math.floor(0.46 * n) - first);
  let count = Math.min(Math.round((turns * pitch) / STEP), room);
  const apart = TOUCH * sizeMm * (1 + 0.35 * slop * rnd());
  // it starts below the leg, for it comes from below
  const f0 = ix(first), start = Math.atan2(-frame.up[f0][2], -frame.side[f0][2]) + 0.7 * slop * (rnd() - 0.5);
  const spin = (k: number): V3 => { const q = ix(k), w = start + (hand * 2 * Math.PI * (k - first) * STEP) / pitch; return add([frame.side[q][0] * Math.cos(w), frame.side[q][1] * Math.cos(w), frame.side[q][2] * Math.cos(w)], frame.up[q], Math.sin(w)); };
  // whoever winds it goes on until the end points away from where one takes hold: up to half a turn more, or less where there is no room
  if (o.endsOut) {
    const q = ix(first + count), d = gap([o.a[0], o.a[1], 0], [o.b[0], o.b[1], 0]) || 1, out = which ? 1 : -1, away: V3 = [(out * (o.b[0] - o.a[0])) / d, (out * (o.b[1] - o.a[1])) / d, 0];
    const now = start + (hand * 2 * Math.PI * count * STEP) / pitch, more = ((hand * (Math.atan2(dot(away, frame.up[q]), dot(away, frame.side[q])) - now)) / (2 * Math.PI)) % 1, one = Math.round(pitch / STEP), plus = Math.round((((more + 1.5) % 1) - 0.5) * one);
    count = Math.max(6, count + plus > room ? count + plus - one : count + plus);
  }
  const mids = Array.from({ length: count + 1 }, (_, i) => [...leg[ix(first + i)]] as V3), ways = mids.map((_, i) => spin(first + i));
  const line = mids.map((m, i) => add(m, ways[i], apart * (1 - LEG_GIVES)));
  for (let k = Math.max(0, first - 10); k <= Math.min(Math.floor(0.55 * n), first + count + 10); k++) {
    const i = Math.min(count, Math.max(0, k - first)), w = smooth(first - 10, first, k) * (1 - smooth(first + count, first + count + 10, k));
    leg[ix(k)] = add(leg[ix(k)], ways[i], -apart * LEG_GIVES * w);
  }
  // from behind: round the edge, or up through its own hole beside the leg
  const under: V3 = edge !== null ? [hole[0] + v[0] * side * (edge - 1.2) + hand * 0.8 * slop * R * v[1], hole[1] + v[1] * side * (edge - 1.2) - hand * 0.8 * slop * R * v[0], -0.75 * R] : [hole[0] + 0.5 * R * ways[0][0], hole[1] + 0.5 * R * ways[0][1], -1.5];
  const out: V3 = edge !== null ? [v[0] * side, v[1] * side, 0.25] : [0, 0, 1], to = line[0], run = unit(add(line[Math.min(line.length - 1, 2)], line[0], -1)), far = gap(under, to) * 0.5;
  const c1 = add(under, unit(out), far), c2 = add(to, run, -far), bend = Array.from({ length: 24 }, (_, i): V3 => { const t = i / 24; return mix(mix(mix(under, c1, t), mix(c1, c2, t), t), mix(mix(c1, c2, t), mix(c2, to, t), t), t); });
  // what is left over stands off (outwards it is cut shorter and pressed on a little: in full it stood up like a horn)
  const tail: V3[] = [], e = line[line.length - 1], along = unit(add(e, line[Math.max(0, line.length - 3)], -1)), away = ways[count], long = Math.min(1.8 + (6 + 20 * slop) * slop ** 0.35 * (0.6 + 0.8 * rnd()), 0.1 * n * STEP) * (o.endsOut ? 0.5 : 1), off = (0.4 + 2.5 * Math.min(1, 1.6 * slop)) * (o.endsOut ? 0.5 : 1), droop = (rnd() - 0.6) * 0.5;
  let p = e;
  for (let i = 1; i <= Math.ceil(long / STEP); i++) {
    const t = Math.min(1, (i * STEP) / (0.55 * sizeMm));
    p = add(p, unit(add(add(along, away, off * t), [0, 0, 1], droop * t)), STEP);
    tail.push([p[0], p[1], Math.max(p[2], 0.4 * R)]);
  }
  return evenly([...bend, ...line, ...tail]).map((q): V3 => [q[0], q[1], bowed(o, q[2])]);
}

/** The whole wire, in its strands: the arch, and the two ends when they are twisted on. */
export function handleForm(o: HandleLook): HandleForm {
  let [ux, uy] = [o.b[0] - o.a[0], o.b[1] - o.a[1]];
  const L = Math.max(1, Math.hypot(ux, uy));
  if (ux || uy) { ux /= L; uy /= L; } else ux = 1;
  const v: P2 = [uy, -ux], main = arch(o, [ux, uy], v, L), frame = framed(main, [false, false]), hand = o.seed & 1 ? 1 : -1, ends: V3[][] = [];
  if (o.ends === 'twisted') for (const which of [0, 1] as const) if (o.through[which]) ends.push(wound(o, main, frame, v, which, hand));
  const strands = [framed(main, [!o.through[0], !o.through[1]]), ...ends.map((e) => framed(e, [false, true]))], reach = 1.05 * o.sizeMm;
  strands.forEach((s, i) => s.at.forEach((p, k) => {
    const close = strands.flatMap((q, j) => (j === i ? [] : q.at.filter((r) => gap(p, r) < reach)));
    if (close.length) s.near[k] = close;
  }));
  return { strands, look: o, v, topMm: Math.max(...strands.flatMap((s) => s.at.map((p) => p[2]))) };
}

/**
 * Where the point of a hair really comes to be: it gives way where another strand is pressed against its own, it is squeezed together in the hole,
 * and it does not go through the card. `from`: the wire where it grows; `k`: that point of the strand.
 */
export function settled(form: HandleForm, s: Strand, k: number, from: V3, p: V3): V3 {
  const near = s.near[Math.min(s.near.length - 1, k)], { a, b, sizeMm, edge, through, lean } = form.look, R = sizeMm / 2;
  if (near) for (let turn = 0; turn < 2; turn++) {
    let best = Infinity, q: V3 = p;
    for (const r of near) { const d = gap(p, r); if (d < best) (best = d), (q = r); }
    if (best >= gap(p, from)) break;
    // (pressed flat against the other's hairs, and out to the sides between the two)
    const m = add(q, from, -1), l = Math.hypot(m[0], m[1], m[2]) || 1, n: V3 = [m[0] / l, m[1] / l, m[2] / l], own = add(p, from, -1), into = dot(own, n) - 0.5 * l;
    if (into <= 0) break;
    const flat = add(own, n, -dot(own, n)), w = Math.hypot(flat[0], flat[1], flat[2]) || 1;
    p = add(add(from, n, 0.5 * l * 0.97), flat, 1 + (0.28 * into) / w);
  }
  const side = lean < 0 ? -1 : 1, near0 = Math.hypot(from[0] - a[0], from[1] - a[1]) < Math.hypot(from[0] - b[0], from[1] - b[1]) ? 0 : 1, h = near0 ? b : a, e = edge[near0];
  const out = ((p[0] - h[0]) * form.v[0] + (p[1] - h[1]) * form.v[1]) * side, dx = p[0] - h[0], dy = p[1] - h[1], far = Math.hypot(dx, dy);
  // (beyond the edge there is only the table, a sheet's thickness further down)
  if (e !== null && out > e) return p[2] < -0.3 ? [p[0], p[1], -0.3] : p;
  if (through[near0] && from[2] < 0.9 * R && Math.hypot(from[0] - h[0], from[1] - h[1]) < R) {
    const room = 1.05 * R + 1.1 * Math.max(0, p[2] - 0.15);
    if (far > room) p = [h[0] + (dx * room) / far, h[1] + (dy * room) / far, p[2]];
    return p;
  }
  // (it comes out from under the card: hairs under the sheet stay under it, those just past the edge are bent back by it)
  if (from[2] < 0) return e !== null && (from[0] - h[0]) * form.v[0] * side + (from[1] - h[1]) * form.v[1] * side > e ? [p[0] + form.v[0] * side * (e - out), p[1] + form.v[1] * side * (e - out), p[2]] : [p[0], p[1], Math.min(p[2], -0.4)];
  return p[2] < 0.05 ? [p[0], p[1], 0.05] : p;
}
