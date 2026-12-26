/**
 * A tinsel pipe cleaner: thin flat strips of metallised plastic film twisted between two wires. The strips come out two at a
 * time, on opposite sides of the twist, so they go round the stem as a loose screw; each is a little mirror turned its own way,
 * bright or dark by where the lamp is. Some are bent, some are missing, and the twisted wire shows between them. The same
 * strips are painted here (the everyday views) and built as shapes for a photo (raytrace/shape/tinsel.ts).
 */
import { squashed, wireStub } from './pipe';
import { noise, rng, type Canvas } from './sprites';

type Rgb = [number, number, number];
type P = [number, number];
/** In the stem's own frame: along the wire, to the side of it, up from the card (mm). */
export type Local = [number, number, number];

/** A full turn of the two wires, mm, and half the thickness of one of them. */
export const TWIST_MM = 2.4;
export const WIRE_R = 0.15;
/** How far the middle of each wire is from the middle of the stem, mm. */
export const WIRE_OFF = 0.13;
/** Strips for a mm of stem. */
const STRIPS = 15;

export interface Strip {
  /** Where on the stem it is caught (mm along it). */
  d: number;
  /** Its middle line: from the wire, where it kinks (the middle of a straight one), and its end. */
  line: [Local, Local, Local];
  /** Across it, a unit, and the way its face looks (z up or out), for each half. */
  across: [Local, Local];
  face: [Local, Local];
  /** Its width, mm. */
  wide: number;
  /** No two batches of film are quite one colour. */
  tone: number;
}

const unit = (a: Local): Local => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Local, b: Local): Local => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The strips of a stem `total` mm long and `sizeMm` across; `slop`: 1 - the skill of who bent it. Always the same for a seed. */
export function tinselStrips(total: number, sizeMm: number, seed: number, slop: number): Strip[] {
  const R = sizeMm / 2, rand = rng(seed + 61), thick = sizeMm / 6, out: Strip[] = [];
  const all = Math.round(total * STRIPS);
  for (let i = 0; i < all; i++) {
    // (two at a time, from the two sides of the twist)
    const pair = i >> 1, half = i & 1;
    const d = Math.min(total, Math.max(0, ((pair + 0.5 + (rand() - 0.5) * 1.6) / (all / 2)) * total));
    let turn = (2 * Math.PI * d) / TWIST_MM + half * Math.PI + (rand() - 0.5) * 2.3;
    const wide = (0.3 + 0.32 * rand() * rand() + 0.08 * rand()) * thick, short = rand() < 0.05 + 0.08 * slop;
    const long = R * (short ? 0.35 + 0.35 * rand() : 0.82 + 0.26 * rand());
    // (they lie forward, as the needles of a fir twig do)
    const lean = 0.5 + (rand() - 0.5) * (0.85 + 0.4 * slop);
    const twist = rand() * Math.PI, bent = rand() < 0.07 + 0.2 * slop, knee = bent ? 0.35 + 0.35 * rand() : 0.5;
    const kink: Local = [(rand() - 0.5) * 2, (rand() - 0.5) * 2, (rand() - 0.5) * 2];
    const curl: Local = [(rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3];
    const tone = 0.86 + 0.24 * rand(), gone = rand();
    // (bare places where strips have come out: more of them the worse it was handled)
    if (noise(d / 2.2, half * 7 + 0.5, seed + 67) < -0.62 + 0.3 * slop && gone < 0.85) continue;
    // (fewer stand straight up, so that the wire is seen between them)
    let off = turn - Math.PI / 2;
    off -= 2 * Math.PI * Math.round(off / (2 * Math.PI));
    if (Math.abs(off) < 0.45) turn += (off < 0 ? -1 : 1) * (0.45 - Math.abs(off));
    const flat = 1 - squashed(d, seed, slop);
    const dir = unit([lean, Math.cos(turn), Math.sin(turn) * flat]);
    const on: Local = unit([dir[0] + curl[0] + (bent ? kink[0] * 0.8 : 0), dir[1] + curl[1] + (bent ? kink[1] * 0.8 : 0), dir[2] + curl[2] + (bent ? kink[2] * 0.8 : 0)]);
    const from: Local = [d, Math.cos(turn) * WIRE_OFF, Math.sin(turn) * WIRE_OFF * flat];
    const mid: Local = [from[0] + dir[0] * long * knee, from[1] + dir[1] * long * knee, from[2] + dir[2] * long * knee];
    const end: Local = [mid[0] + on[0] * long * (1 - knee), mid[1] + on[1] * long * (1 - knee), mid[2] + on[2] * long * (1 - knee)];
    const across: Local[] = [], face: Local[] = [];
    for (const [k, way] of [dir, on].entries()) {
      const u = unit(cross(way, [1, 0, 0.001])), v = cross(way, u), t = twist + k * (bent ? 1.1 : 0.25) * (kink[0] > 0 ? 1 : -1);
      const a: Local = unit([u[0] * Math.cos(t) + v[0] * Math.sin(t), u[1] * Math.cos(t) + v[1] * Math.sin(t), u[2] * Math.cos(t) + v[2] * Math.sin(t)]);
      let n = unit(cross(way, a));
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      across.push(a);
      face.push(n);
    }
    out.push({ d, line: [from, mid, end], across: across as [Local, Local], face: face as [Local, Local], wide, tone });
  }
  return out;
}

/** The painted picture of a stem. `line`: a point every 0.5 mm, px. */
export function paintTinsel(cv: Canvas, line: readonly P[], o: { sizeMm: number; colour: Rgb; seed: number; slop: number; lift: (s: number) => number }): void {
  const ppm = cv.ppm, R = o.sizeMm / 2;
  const pts = line.map(([x, y]): P => [x - cv.x0, y - cv.y0]);
  const total = (pts.length - 1) * 0.5;
  const at = (d: number): { x: number; y: number; tx: number; ty: number } => {
    const s = Math.min(total, Math.max(0, d)) * 2, i = Math.min(pts.length - 2, Math.floor(s)), t = s - i;
    const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t, tx: (b[0] - a[0]) / l, ty: (b[1] - a[1]) / l };
  };
  /** A flat piece of a strip from a to b (canvas px), its half width there, turned as `n` says. */
  const piece = (a: P, b: P, half: number, n: Local, c: Rgb, za: number, zb: number, floor: number, m: { gloss: number; rough: number; occ: number }): void => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-6, pad = half + 1;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) - pad)); y <= Math.min(cv.h - 1, Math.max(a[1], b[1]) + pad); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) - pad)); x <= Math.min(cv.w - 1, Math.max(a[0], b[0]) + pad); x++) {
        const px = x + 0.5 - a[0], py = y + 0.5 - a[1], along = (px * dx + py * dy) / l, side = Math.abs(px * dy - py * dx) / l;
        const cov = Math.min(1, Math.max(0, half - side + 0.5)) * Math.min(1, Math.max(0, along + 0.5)) * Math.min(1, Math.max(0, l - along + 0.5));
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
  for (const s of tinselStrips(total, o.sizeMm, o.seed, o.slop)) {
    const base = at(s.d), ground = o.lift(s.d) + R;
    const place = (p: Local): { at: P; z: number } => {
      // (along the wire it goes on the way the wire runs where it is caught)
      const run = (p[0] - s.d) * ppm;
      return { at: [base.x + base.tx * run - base.ty * p[1] * ppm, base.y + base.ty * run + base.tx * p[1] * ppm], z: Math.max(0.06, ground + p[2]) };
    };
    const turn = (v: Local): Local => [base.tx * v[0] - base.ty * v[1], base.ty * v[0] + base.tx * v[1], v[2]];
    const ps = s.line.map(place);
    for (let k = 0; k < 2; k++) {
      const a = ps[k], b = ps[k + 1], w = turn(s.across[k]), dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], l = Math.hypot(dx, dy) || 1;
      // (seen from above a strip on its edge is thin, but never nothing)
      const half = Math.max(0.055, (s.wide / 2) * Math.abs(w[0] * dy - w[1] * dx) / l) * ppm;
      const high = Math.min(1, Math.max(0, ((a.z + b.z) / 2 - o.lift(s.d)) / o.sizeMm));
      const c: Rgb = [Math.min(1, o.colour[0] * s.tone), Math.min(1, o.colour[1] * s.tone), Math.min(1, o.colour[2] * s.tone)];
      const n = turn(s.face[k]);
      draws.push({ z: (a.z + b.z) / 2, go: () => piece(a.at, b.at, half, n, c, a.z, b.z, o.lift(s.d) + R * 0.4, { gloss: 0.56, rough: 0.2, occ: 0.45 + 0.55 * high }) });
    }
  }
  // the two wires, twisted: short straight bits, each at its own height
  const wire = (p: P, q: P, z: number, n: Local, shade: number, floor: number): void => {
    draws.push({ z, go: () => piece(p, q, WIRE_R * ppm, n, [shade, shade, shade * 1.03], z, z, floor, { gloss: 0.58, rough: 0.3, occ: 0.95 }) });
  };
  for (let phase = 0; phase < 2; phase++) {
    let before: P | null = null;
    for (let d = 0; d <= total; d += 0.2) {
      const q = at(d), w = (2 * Math.PI * d) / TWIST_MM + phase * Math.PI, side = WIRE_OFF * Math.cos(w), up = WIRE_OFF * Math.sin(w);
      const p: P = [q.x - q.ty * side * ppm, q.y + q.tx * side * ppm];
      if (before) wire(before, p, o.lift(d) + R + up, [-q.ty * side * 4, q.tx * side * 4, 0.6], 0.62 + 0.24 * Math.sin(w), o.lift(d) + R * 0.4);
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
        wire([(ax - ty * s0) * ppm, (ay + tx * s0) * ppm], [(bx - ty * s1) * ppm, (by + tx * s1) * ppm], o.lift(0) + R + WIRE_OFF * Math.sin(w0), [-ty * s0 * 4, tx * s0 * 4, 0.6], 0.62 + 0.24 * Math.sin(w0), o.lift(0) + R * 0.4);
      }
      run += d;
    }
  }
  for (const q of draws.sort((a, b) => a.z - b.z)) q.go();
}
