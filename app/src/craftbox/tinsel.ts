/**
 * A tinsel pipe cleaner: thin flat strips of metallised plastic film twisted between two wires. The strips come out two at a
 * time, on opposite sides of the twist, so they go round the stem as a loose screw; each is a little mirror turned its own way,
 * bright or dark by where the lamp is. Some are bent, some are missing, and the twisted wire shows between them. The same
 * strips are painted here (the everyday views) and built as shapes for a photo (raytrace/shape/tinsel.ts).
 */
import { finish } from '../util/steps';
import { squashed, wireStub } from './pipe';
import { noise, rng, type Canvas } from './canvas';
import type { PomFire } from './pompom';

type Rgb = [number, number, number];
type P = [number, number];
/** In the stem's own frame: along the wire, to the side of it, up from the card (mm). */
export type Local = [number, number, number];

/** A full turn of the two wires, mm, and half the thickness of one of them. */
export const TWIST_MM = 3.2;
export const WIRE_R = 0.25;
/** How far the middle of each wire is from the middle of the stem, mm. */
export const WIRE_OFF = 0.22;
/** A stem that is glued down rests on its lower strips: how high its wire then lies, in half widths of the stem. */
export const REST = 0.45;
/** Strips for a mm of stem. */
const STRIPS = 30;

export interface Strip {
  /** Where on the stem it is caught (mm along it). */
  d: number;
  /** Its middle line: from the wire, over its kink and its curl, to its end. */
  line: [Local, Local, Local, Local];
  /** Across it, a unit, and the way its face looks (z up or out), for each of the three pieces. */
  across: [Local, Local, Local];
  face: [Local, Local, Local];
  /** Its width, mm. */
  wide: number;
  /** No two batches of film are quite one colour. */
  tone: number;
  /** How it takes the light: 0 deep and dark, 1 its own colour, 2 flashing. */
  lot: 0 | 1 | 2;
  /** Its end cut at a slant: how far one corner reaches beyond the other, in half widths. */
  slant: number;
}

const unit = (a: Local): Local => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Local, b: Local): Local => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The strips of a stem `total` mm long and `sizeMm` across; `slop`: 1 - the skill of who bent it. Always the same for a seed. */
export const tinselStrips = (...a: Parameters<typeof tinselStripsSteps>): Strip[] => finish(tinselStripsSteps(...a));
/** tinselStrips() in small parts. */
export function* tinselStripsSteps(total: number, sizeMm: number, seed: number, slop: number): Generator<void, Strip[]> {
  const R = sizeMm / 2, rand = rng(seed + 61), thick = sizeMm / 6, out: Strip[] = [];
  const all = Math.round(total * STRIPS);
  // (they are not spread evenly: they sit in bunches, some fuller than others, that lean together)
  let bunch = 0, left = 0, sway = 0, fan = 0, more = 1;
  for (let i = 0; i < all; i++) {
    if (i % 2000 === 1999) yield;
    if (left-- <= 0) { left = 4 + Math.floor(rand() * 14); bunch = rand() * total; sway = (rand() - 0.5) * 0.45; fan = (rand() - 0.5) * 0.7; more = 0.85 + 0.3 * rand(); }
    // (the two sides of the twist)
    const half = i & 1, loose = rand() < 0.45;
    const d = Math.min(total, Math.max(0, loose ? rand() * total : bunch + (rand() - 0.5) * 1.3));
    let turn = (2 * Math.PI * d) / TWIST_MM + half * Math.PI + (rand() - 0.5) * 2.5 + fan;
    const wide = (0.32 + 0.3 * rand() * rand() + 0.1 * rand()) * thick;
    // (a share of short ones close by the wire: the paper hardly shows there)
    const short = rand() < 0.24 + 0.08 * slop;
    const long = R * (short ? 0.35 + 0.3 * rand() : more * (0.78 + 0.46 * rand()));
    // (they lie forward, as the needles of a fir twig do)
    const lean = 0.5 + sway + (rand() - 0.5) * (0.8 + 0.4 * slop);
    const twist = rand() * Math.PI, bent = rand() < 0.1 + 0.2 * slop, knee = bent ? 0.3 + 0.3 * rand() : 0.45;
    const curled = rand() < 0.14 + 0.1 * slop, slant = rand() < 0.22 ? (rand() < 0.5 ? -1 : 1) * (0.9 + rand()) : 0;
    const kink: Local = [(rand() - 0.5) * 2, (rand() - 0.5) * 2, (rand() - 0.5) * 2];
    const curl: Local = [(rand() - 0.5) * 2, (rand() - 0.5) * 2, (rand() - 0.5) * 2];
    const tone = 0.86 + 0.24 * rand(), gone = rand(), take = rand();
    const lot: 0 | 1 | 2 = take < 0.24 ? 2 : take < 0.62 ? 1 : 0;
    // (bare places where strips have come out: more of them the worse it was handled)
    if (noise(d / 2.2, half * 7 + 0.5, seed + 67) < -0.72 + 0.35 * slop && gone < 0.85) continue;
    // (fewer stand straight up, so that the wire is seen between them)
    let off = turn - Math.PI / 2;
    off -= 2 * Math.PI * Math.round(off / (2 * Math.PI));
    if (Math.abs(off) < 0.4) turn += (off < 0 ? -1 : 1) * (0.4 - Math.abs(off));
    const flat = 1 - squashed(d, seed, slop);
    // (those that point down are pressed out sideways by the card)
    const up = Math.sin(turn) * flat * (Math.sin(turn) < 0 ? 0.45 : 1);
    const dir = unit([lean, Math.cos(turn) * (Math.sin(turn) < 0 ? 1.15 : 1), up]);
    const on: Local = bent ? unit([dir[0] + kink[0] * 0.8, dir[1] + kink[1] * 0.8, dir[2] + kink[2] * 0.6]) : dir;
    const tip: Local = curled ? unit([on[0] * 0.35 + curl[0], on[1] * 0.35 + curl[1], on[2] * 0.35 + curl[2] * 0.7]) : on;
    const from: Local = [d, Math.cos(turn) * WIRE_OFF, Math.sin(turn) * WIRE_OFF * flat];
    const step = (p: Local, way: Local, far: number): Local => [p[0] + way[0] * far, p[1] + way[1] * far, p[2] + way[2] * far];
    const mid = step(from, dir, long * knee), near = step(mid, on, long * (0.8 - knee)), end = step(near, tip, long * 0.2);
    const across: Local[] = [], face: Local[] = [];
    for (const [k, way] of [dir, on, tip].entries()) {
      const u = unit(cross(way, [1, 0, 0.001])), v = cross(way, u), t = twist + k * (bent || curled ? 0.7 : 0.15) * (kink[0] > 0 ? 1 : -1);
      const a: Local = unit([u[0] * Math.cos(t) + v[0] * Math.sin(t), u[1] * Math.cos(t) + v[1] * Math.sin(t), u[2] * Math.cos(t) + v[2] * Math.sin(t)]);
      let n = unit(cross(way, a));
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      across.push(a);
      face.push(n);
    }
    out.push({ d, line: [from, mid, near, end], across: across as Strip['across'], face: face as Strip['face'], wide, tone, lot, slant });
  }
  return out;
}

/**
 * A stem that fire was at (CraftLayer.bodyV). Film is plastic: it shrinks, curls up and is gone; what stays of it are a few black shreds. The two wires
 * are steel and stay, black with soot, but they are soft while they glow and nothing stiffens them any more: they sink down on the card and bend a
 * little this way and that. So nothing of the stem is missing, and it does not lie there as straight as before.
 */
export interface Burnt {
  pts: P[];
  lift: number[];
  /** How burnt it is at each point, 0..1. */
  char: number[];
  /** How high its wires lie over what is under it, without `lift`, mm. */
  rest: number[];
  /** How far along the stem each point was before the fire, mm: the film was wound on then, and what is left of it stays where it was. */
  was: number[];
}
/** `pts`: a point every 0.5 mm, mm; `lift`: of each. */
export function burntStem(pts: readonly P[], lift: readonly number[], fire: PomFire, sizeMm: number, seed: number): Burnt {
  const n = pts.length, R = sizeMm / 2, last = (n - 1) * 0.5, soft = (v: number): number => v * v * (3 - 2 * v);
  const raw = pts.map(([x, y]) => { const [s, gone] = fire.at(x, y); return Math.min(1, Math.max(0, (Math.max(s, gone) - 0.2) / 0.6)); });
  // (the glow runs on along the wire a little)
  const char = raw.map((_, i) => { let v = 0, w = 0; for (let k = -4; k <= 4; k++) { const q = raw[Math.min(n - 1, Math.max(0, i + k))], m = Math.exp(-k * k / 6); v += q * m; w += m; } return soft(v / w); });
  const heat = char.map((_, i) => { let v = 0, w = 0; for (let k = -12; k <= 12; k++) { const m = Math.exp(-k * k / 50); v += char[Math.min(n - 1, Math.max(0, i + k))] * m; w += m; } return v / w; });
  const free = (d: number): number => Math.max(0, 1 - d / 11) ** 2, way = rng(seed + 97)() < 0.5 ? -1 : 1;
  const was = [0];
  for (let i = 1; i < n; i++) was.push(was[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], lift[i] - lift[i - 1]));
  return {
    char,
    was,
    pts: pts.map(([x, y], i): P => {
      const a = pts[Math.max(0, i - 3)], b = pts[Math.min(n - 1, i + 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = i * 0.5;
      // (an end that is free curls most)
      const off = heat[i] * sizeMm * (0.5 * noise(d / 8, 4.4, seed + 83) + 0.09 * noise(d / 3.4, 5.1, seed + 89) + way * 0.5 * (free(last - d) - free(d)));
      return [x - ((b[1] - a[1]) / l) * off, y + ((b[0] - a[0]) / l) * off];
    }),
    lift: lift.map((v, i) => v * (1 - 0.85 * heat[i])),
    rest: char.map((c, i) => R * REST + (WIRE_R + WIRE_OFF + 0.16 * R * Math.max(0, noise(i * 0.5 / 4.5, 6.3, seed + 101)) * heat[i] - R * REST) * c),
  };
}
/** What fire leaves of a strip of film that is caught at a spot burnt so far (0..1): itself, a shrunken one, or nothing. `black`: 0..1. */
export function singedStrip(s: Strip, c: number, luck: readonly [number, number, number]): { line: Strip['line']; wide: number; black: number } | null {
  if (c < 0.02) return { line: s.line, wide: s.wide, black: 0 };
  if (luck[0] < 1.12 * c - 0.1) return null;
  const from = s.line[0], R = Math.hypot(...s.line[3].map((v, k) => v - from[k]) as Local), curl: Local = [(luck[1] - 0.5) * 2, (luck[2] - 0.5) * 2, 0.7 * (luck[1] + luck[2] - 1)];
  const line = s.line.map((p, k): Local => { const short = 1 - c * (0.34 + 0.13 * k); return [0, 1, 2].map((e) => from[e] + (p[e] - from[e]) * short * (e === 2 ? 1 - 0.35 * c : 1) + curl[e] * c * R * 0.09 * k) as Local; });
  return { line: line as Strip['line'], wide: s.wide * (1 - 0.35 * c), black: Math.min(1, 1.5 * c) };
}

/** The painted picture of a stem. `line`: a point every 0.5 mm, px. */
export function paintTinsel(cv: Canvas, line: readonly P[], o: { sizeMm: number; colour: Rgb; seed: number; slop: number; lift: (s: number) => number; burnt?: Burnt | null }): void {
  const ppm = cv.ppm, R = o.sizeMm / 2;
  const pts = line.map(([x, y]): P => [x - cv.x0, y - cv.y0]);
  const total = (pts.length - 1) * 0.5;
  const at = (d: number): { x: number; y: number; tx: number; ty: number } => {
    const s = Math.min(total, Math.max(0, d)) * 2, i = Math.min(pts.length - 2, Math.floor(s)), t = s - i;
    const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t, tx: (b[0] - a[0]) / l, ty: (b[1] - a[1]) / l };
  };
  const { burnt } = o, along = (v: readonly number[], d: number): number => { const q = Math.min(v.length - 1, Math.max(0, d * 2)), i = Math.min(v.length - 2, Math.floor(q)); return v[i] + (v[i + 1] - v[i]) * (q - i); };
  /** How high the middle of the stem lies, and how burnt it is there. */
  const mid = (d: number): number => (burnt ? o.lift(d) + along(burnt.rest, d) : o.lift(d) + R * REST), charAt = (d: number): number => (burnt ? along(burnt.char, d) : 0), luck = rng(o.seed + 103);
  const sooty = (c: Rgb, k: number): Rgb => (k > 0 ? c.map((v) => v * (1 - k) + (0.035 + 0.02 * v) * k) as Rgb : c), dull = <T extends { gloss: number; rough: number }>(m: T, k: number): T => (k > 0 ? { ...m, gloss: m.gloss * (1 - 0.8 * k), rough: m.rough + (0.75 - m.rough) * k } : m);
  /** A flat piece of a strip from a to b (canvas px), its half width there, turned as `n` says; `slant`: its far end cut askew. */
  const piece = (a: P, b: P, half: number, n: Local, c: Rgb, za: number, zb: number, floor: number, m: { gloss: number; rough: number; occ: number }, slant = 0): void => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-6, pad = half + 1;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) - pad)); y <= Math.min(cv.h - 1, Math.max(a[1], b[1]) + pad); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) - pad)); x <= Math.min(cv.w - 1, Math.max(a[0], b[0]) + pad); x++) {
        const px = x + 0.5 - a[0], py = y + 0.5 - a[1], along = (px * dx + py * dy) / l, off = (px * dy - py * dx) / l, side = Math.abs(off);
        const cov = Math.min(1, Math.max(0, half - side + 0.5)) * Math.min(1, Math.max(0, along + 0.5)) * Math.min(1, Math.max(0, l + slant * Math.max(-half, Math.min(half, off)) - along + 0.5));
        if (cov <= 0.02) continue;
        const i = y * cv.w + x, t = Math.min(1, Math.max(0, along / l)), z = za + (zb - za) * t;
        cv.put(i, cov, c, z, { ...m, wrap: 0.7, op: 0.85 });
        if (cov < 0.35) continue;
        cv.top[i] = z;
        // (its underside well under its top, also where it reaches down to the card: two faces as one were black when traced)
        cv.bot[i] = Math.max(0, Math.min(floor, z - 0.6));
        // (a strip is flat: one way it looks, all over it)
        cv.nx[i] = n[0] * 0.55;
        cv.ny[i] = n[1] * 0.55;
        cv.nz[i] = Math.sqrt(Math.max(0.1, 1 - cv.nx[i] ** 2 - cv.ny[i] ** 2));
        cv.sx[i] = n[0];
        cv.sy[i] = n[1];
      }
  };
  interface Draw { z: number; go: () => void }
  const draws: Draw[] = [];
  // Film is dyed clear over its metal: what flashes is nearly white with a breath of the dye, the rest deep. A deep dye
  // (red, blue) keeps more of itself in its flash, or it would read pink.
  const most = Math.max(o.colour[0], o.colour[1], o.colour[2], 0.01), least = Math.min(o.colour[0], o.colour[1], o.colour[2]);
  const dyed = (most - least) / most, white = 0.72 - 0.5 * dyed;
  const flash: Rgb = [0, 1, 2].map((k) => (o.colour[k] / most) * (1 - white) + white) as Rgb;
  const glint = rng(o.seed + 73);
  for (const s of tinselStrips(total, o.sizeMm, o.seed, o.slop)) {
    const left = burnt ? singedStrip(s, charAt(s.d), [luck(), luck(), luck()]) : { line: s.line, wide: s.wide, black: 0 };
    if (!left) continue;
    const base = at(s.d), ground = mid(s.d);
    const place = (p: Local): { at: P; z: number } => {
      // (along the wire it goes on the way the wire runs where it is caught)
      const run = (p[0] - s.d) * ppm;
      return { at: [base.x + base.tx * run - base.ty * p[1] * ppm, base.y + base.ty * run + base.tx * p[1] * ppm], z: Math.max(0.06, ground + p[2]) };
    };
    const turn = (v: Local): Local => [base.tx * v[0] - base.ty * v[1], base.ty * v[0] + base.tx * v[1], v[2]];
    const ps = left.line.map(place);
    const dim = s.lot === 0 ? 0.5 : s.lot === 1 ? 0.95 : 1;
    const c = sooty((s.lot === 2 ? flash : o.colour).map((v) => Math.min(1, v * dim * s.tone)) as Rgb, left.black);
    for (let k = 0; k < 3; k++) {
      const a = ps[k], b = ps[k + 1], w = turn(s.across[k]), dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], l = Math.hypot(dx, dy) || 1;
      // (seen from above a strip on its edge is thin, but never nothing)
      const half = Math.max(0.055, (left.wide / 2) * Math.abs(w[0] * dy - w[1] * dx) / l) * ppm;
      const high = Math.min(1, Math.max(0, ((a.z + b.z) / 2 - o.lift(s.d)) / (o.sizeMm * 0.75)));
      // (and every strip is creased its own way: what it mirrors has nothing to do with its neighbour)
      const f = turn(s.face[k]), r = 0.75 * Math.sqrt(glint()), q = 6.2832 * glint(), sx = f[0] * 0.3 + r * Math.cos(q), sy = f[1] * 0.3 + r * Math.sin(q);
      const long = Math.max(1, Math.hypot(sx, sy) / 0.92), n: Local = [sx / long, sy / long, 0];
      draws.push({ z: (a.z + b.z) / 2, go: () => piece(a.at, b.at, half, n, c, a.z, b.z, o.lift(s.d) + R * 0.12, dull({ gloss: 0.56, rough: s.lot === 2 ? 0.12 : 0.2, occ: 0.5 + 0.5 * high }, left.black), k === 2 ? s.slant : 0) });
    }
  }
  // the two wires, twisted: short straight bits, each at its own height
  const wire = (p: P, q: P, z: number, n: Local, shade: number, floor: number, black = 0): void => {
    // (bare and black, a hair of light between two bits would be seen: each reaches a little into the next)
    if (burnt && black > 0) { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, k = (0.07 * ppm + 0.6) / l; p = [p[0] - dx * k, p[1] - dy * k]; q = [q[0] + dx * k, q[1] + dy * k]; }
    draws.push({ z, go: () => piece(p, q, WIRE_R * ppm, n, sooty([shade, shade, Math.min(1, shade * 1.03)], 0.93 * black), z, z, floor, dull({ gloss: 0.58, rough: 0.3, occ: 0.95 }, black)) });
  };
  for (let phase = 0; phase < 2; phase++) {
    let before: P | null = null;
    for (let d = 0; d <= total; d = burnt && d < total ? Math.min(total, d + 0.2) : d + 0.2) {
      const q = at(d), w = (2 * Math.PI * d) / TWIST_MM + phase * Math.PI, side = WIRE_OFF * Math.cos(w), up = WIRE_OFF * Math.sin(w);
      const p: P = [q.x - q.ty * side * ppm, q.y + q.tx * side * ppm];
      if (before) wire(before, p, mid(d) + up, [-q.ty * side * 3, q.tx * side * 3, 0.6], (phase ? 0.7 : 0.86) + 0.13 * Math.sin(w), o.lift(d) + R * 0.12, charAt(d));
      before = p;
    }
  }
  // and where they stick out of the ends
  for (const [end, before] of [[pts[0], pts[Math.min(8, pts.length - 1)]], [pts[pts.length - 1], pts[Math.max(0, pts.length - 9)]]]) {
    const stub = wireStub([end[0] / ppm, end[1] / ppm], [before[0] / ppm, before[1] / ppm], o.seed + (end === pts[0] ? 0 : 1), o.slop);
    let run = 0;
    for (let i = 1; i < stub.length; i++) {
      const [ax, ay] = stub[i - 1], [bx, by] = stub[i], d = Math.hypot(bx - ax, by - ay) || 1e-6, tx = (bx - ax) / d, ty = (by - ay) / d;
      for (const phase of [0, Math.PI]) {
        const w0 = (run * 2 * Math.PI) / TWIST_MM + phase, w1 = ((run + d) * 2 * Math.PI) / TWIST_MM + phase, s0 = WIRE_OFF * Math.cos(w0), s1 = WIRE_OFF * Math.cos(w1);
        wire([(ax - ty * s0) * ppm, (ay + tx * s0) * ppm], [(bx - ty * s1) * ppm, (by + tx * s1) * ppm], (burnt ? mid(end === pts[0] ? 0 : total) : o.lift(0) + R * REST) + WIRE_OFF * Math.sin(w0), [-ty * s0 * 3, tx * s0 * 3, 0.6], (phase ? 0.7 : 0.86) + 0.13 * Math.sin(w0), o.lift(0) + R * 0.12, charAt(end === pts[0] ? 0 : total));
      }
      run += d;
    }
  }
  for (const q of draws.sort((a, b) => a.z - b.z)) q.go();
}
