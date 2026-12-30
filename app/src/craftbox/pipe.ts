/**
 * A pipe cleaner (chenille stem) as a craft box sprite. No core: two thin wires are twisted and every hair is caught between
 * them and runs all the way out, square to them, trimmed to one length, in a bundle for each half turn of the twist, winding
 * round as a screw. So it is full by the wire and airy at the rim, the paper showing through. It is laid like yarn (sprites.ts gives the line). It is round, so it touches the card only along a line.
 */
import type { YarnLine } from './sprites';
import { noise, rng, type Canvas } from './canvas';

type Rgb = [number, number, number];
type P = [number, number];

/** A hand's kinks: sharp bends now and then, none from a God-like hand. `pts`: every 0.5 mm, px. */
export function kinked(pts: readonly P[], seed: number, slop: number, ppm: number): P[] {
  const rand = rng(seed + 5), every = 34, knots = Array.from({ length: Math.ceil(pts.length / every) + 2 }, () => (rand() - 0.5) * 2);
  const amp = 3.2 * slop * slop * ppm;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const k = Math.floor(i / every), t = i / every - k, w = amp * (knots[k] * (1 - t) + knots[k + 1] * t);
    return [p[0] - ((b[1] - a[1]) / l) * w, p[1] + ((b[0] - a[0]) / l) * w];
  });
}

/** A bundle of hair every so much of the thickness (a ridge on a real straight one), which is half a turn of the twist. */
export const PITCH = 0.3;
/**
 * Made since 30 Dec 2026 (CraftLayer.pipeV 2): the twist is tighter and its bundles stand clear of one another, so that the screw is seen as a
 * row of fine slanted slits. (One real stem under a hard lamp, about 6 mm thick: a slit every 1 to 1.2 mm.) The number is the pitch, as PITCH.
 */
export const PITCH_CRISP = 0.19;
/** How far to each side of the top the hairs part (radians): a narrow valley along the middle, the wire at the bottom. */
const PARTING = 0.05;

/**
 * The hairs are caught in the twist: where one that would stand at `d` mm along the wire, `turn` (radians) round it, stands.
 * They gather into bundles that wind round as a screw, a thin place between them, no two quite even; on top they part to
 * both sides.
 */
export function tufted(d: number, turn: number, pitch: number, seed: number, crisp = false): { d: number; turn: number } {
  const phase = d / pitch - turn / (2 * Math.PI), k = Math.floor(phase), f = phase - k - 0.5;
  const at = k + 0.5 + f * (crisp ? 0.6 : 0.86) + (crisp ? 0.09 : 0.16) * noise(k * 1.7, 0.3, seed + 31) + (crisp ? 0.04 : 0.07) * noise(turn * 2.2, k * 3.1, seed + 32);
  let off = turn - Math.PI / 2;
  off -= 2 * Math.PI * Math.round(off / (2 * Math.PI));
  // (crisp: no parting; with the slits to be seen, a valley of dots along the middle was one line too many)
  const part = crisp ? 0 : PARTING * (1 + 0.6 * noise(d / 1.3, 0.8, seed + 33));
  if (Math.abs(off) < part) turn = Math.PI / 2 + (off < 0 ? -1 : 1) * (part + 0.45 * (part - Math.abs(off)));
  return { d: (at + turn / (2 * Math.PI)) * pitch, turn };
}

/** The bare wire that sticks out of an end, mm from it: cut with scissors where the fur ends, a short stub from a poor hand. */
export function wireStub(end: P, before: P, seed: number, slop: number): P[] {
  const rand = rng(seed + 11), long = 0.3 + 1.6 * slop * slop, bend = (rand() - 0.5) * 1.2 * slop;
  let a = Math.atan2(end[1] - before[1], end[0] - before[0]), [x, y] = end;
  return Array.from({ length: 9 }, (_, i): P => {
    if (i === 4) a += bend;
    if (i) (x += (Math.cos(a) * long) / 8), (y += (Math.sin(a) * long) / 8);
    return [x, y];
  });
}

/** How much the fur is pressed down at a place along it (mm), 0..1: a small child's has been squashed here and there. */
export const squashed = (s: number, seed: number, slop: number): number => 0.6 * slop * Math.min(1, Math.max(0, noise(s / 7, 0.4, seed + 9) * 2));

export function paintPipe(cv: Canvas, line: readonly P[], o: { sizeMm: number; colour: Rgb; seed: number; slop: number; lift: (s: number) => number; crisp?: boolean }): void {
  const ppm = cv.ppm, R = o.sizeMm / 2;
  const pts = line.map(([x, y]): P => [x - cv.x0, y - cv.y0]);
  const total = (pts.length - 1) * 0.5;
  const dot = (cx: number, cy: number, rMm: number, z: number, c: Rgb, gloss: number, nx0: number, ny0: number, cover = 1, under?: number): void => {
    const r = rMm * ppm;
    for (let y = Math.max(0, Math.floor(cy - r - 1)); y <= Math.min(cv.h - 1, cy + r + 1); y++)
      for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(cv.w - 1, cx + r + 1); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy), cov = Math.min(1, Math.max(0, r - d + 0.5)) * cover;
        if (cov <= 0) continue;
        const i = y * cv.w + x;
        cv.put(i, cov, c, z, { gloss, rough: gloss > 0.3 ? 0.3 : 0.85, occ: 0.9, wrap: 0.6, op: 0.9 });
        cv.nx[i] = nx0;
        cv.ny[i] = ny0;
        cv.nz[i] = Math.sqrt(Math.max(0.1, 1 - nx0 * nx0 - ny0 * ny0));
        cv.sx[i] = cv.nx[i];
        cv.sy[i] = cv.ny[i];
        if (under !== undefined) cv.bot[i] = under;
      }
  };
  const along = (i: number): P => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  // the hairs, the lowest first: each from the wire outwards, square to it, all to one length
  const rand = rng(o.seed + 3), pitch = (o.crisp ? PITCH_CRISP : PITCH) * o.sizeMm;
  const hairs = Array.from({ length: Math.round(total * 620) }, () => {
    const turn = rand() * 2 * Math.PI, stray = rand() < 0.004, t = tufted(rand() * total, turn, pitch, o.seed, o.crisp);
    return { s: Math.min(total, Math.max(0, t.d)), turn: t.turn, stray, long: stray ? 1.06 + 0.1 * rand() : 0.93 + 0.1 * rand(), wave: (rand() - 0.5) * 0.24, lean: (rand() - 0.5) * (0.34 + 0.3 * o.slop), tone: 0.92 + 0.16 * rand() };
  }).sort((a, b) => Math.sin(a.turn) - Math.sin(b.turn));
  for (const f of hairs) {
    const at = f.s * 2, i = Math.min(pts.length - 1, Math.floor(at)), t = at - i, j = Math.min(pts.length - 1, i + 1), [ax, ay] = along(i), [bx, by] = along(j), tx = ax + (bx - ax) * t, ty = ay + (by - ay) * t;
    const flat = 1 - squashed(f.s, o.seed, o.slop), out = Math.cos(f.turn), up = Math.sin(f.turn) * flat;
    const x = pts[i][0] + (pts[j][0] - pts[i][0]) * t, y = pts[i][1] + (pts[j][1] - pts[i][1]) * t, len = R * f.long;
    // (at the very ends they fan out over the end)
    const end = Math.max(0, 1 - Math.min(f.s, total - f.s) / 0.9), lean = f.lean + (f.s < total / 2 ? -0.4 : 0.4) * end * end;
    const dx = -ty * out + tx * lean, dy = tx * out + ty * lean;
    // (lit from the upper left, a little darker underneath)
    const k = f.tone * (1 + 0.08 * Math.sin(f.turn) - 0.05 * (dx + dy) * 0.7);
    const steps = Math.max(4, Math.ceil((len * Math.hypot(dx, dy) * ppm) / 1.1));
    for (let q = 1; q <= steps; q++) {
      const u = q / steps;
      // (deep colour down by the wire, pale and bright at the tips, which light comes through)
      const v = k * (0.82 + 0.24 * u), pale = 0.05 * u * u, bow = f.wave * Math.sin(Math.PI * u);
      const c: Rgb = [Math.min(1, o.colour[0] * v * (1 - pale) + pale), Math.min(1, o.colour[1] * v * (1 - pale) + pale), Math.min(1, o.colour[2] * v * (1 - pale) + pale)];
      dot(x + (dx * len * u + tx * bow) * ppm, y + (dy * len * u + ty * bow) * ppm, f.stray ? 0.025 : 0.042 - 0.016 * u, o.lift(f.s) + R + up * len * u, c, 0.02, -ty * out * 0.45 * u, tx * out * 0.45 * u, f.stray ? 0.5 : 0.85 - 0.2 * u, o.lift(f.s) + R * 0.5);
    }
  }
  // down in the parting, a short glint of the wire for each half turn
  for (let s = pitch * 0.6, k = 0; s < total - 0.6; s += pitch, k++) {
    if (rng(o.seed + 45 + 613 * k)() < 0.72) continue;
    const i = Math.min(pts.length - 1, Math.floor(s * 2)), [tx, ty] = along(i), [x, y] = pts[i], long = 0.24 + 0.14 * noise(k * 3.7, 0.9, o.seed + 41);
    for (let q = -3; q <= 3; q++) {
      const u = q / 3, k2 = 0.68 - 0.24 * u * u + 0.12 * noise(k * 1.3, 2.2, o.seed + 43);
      dot(x + (tx * long - ty * 0.2) * u * ppm, y + (ty * long + tx * 0.2) * u * ppm, 0.11, o.lift(s) + R * 1.6, [k2, k2, k2 * 1.03], 0.7, 0, 0, 0.8);
    }
  }
  // the two strands of wire, where they stick out of the ends
  for (const [end, before] of [[pts[0], pts[Math.min(8, pts.length - 1)]], [pts[pts.length - 1], pts[Math.max(0, pts.length - 9)]]]) {
    const stub = wireStub([end[0] / ppm, end[1] / ppm], [before[0] / ppm, before[1] / ppm], o.seed + (end === pts[0] ? 0 : 1), o.slop);
    let s = 0;
    for (let i = 1; i < stub.length; i++) {
      const [ax, ay] = stub[i - 1], [bx, by] = stub[i], d = Math.hypot(bx - ax, by - ay) || 1e-6, tx = (bx - ax) / d, ty = (by - ay) / d;
      const n = Math.ceil((d * ppm) / 0.8);
      for (let k = 0; k <= n; k++) {
        const u = k / n, w = (s + d * u) * 5;
        for (const phase of [0, Math.PI]) {
          const side = 0.17 * Math.sin(w + phase), k2 = 0.5 + 0.22 * Math.cos(w + phase);
          dot((ax + (bx - ax) * u - ty * side) * ppm, (ay + (by - ay) * u + tx * side) * ppm, 0.15, o.lift(0) + R + 0.2 * Math.cos(w + phase), [k2, k2, k2 * 1.03], 0.7, -ty * Math.sin(w + phase) * 0.6, tx * Math.sin(w + phase) * 0.6);
        }
      }
      s += d;
    }
  }
}

export type PipeLine = YarnLine;
