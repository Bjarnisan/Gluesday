/**
 * A pipe cleaner (chenille stem) as a craft box sprite: a wire of two twisted strands with short dense fibres standing
 * out all round. It is laid like yarn (sprites.ts gives the line). It is round, so it touches the card only along a line.
 */
import type { YarnLine } from './sprites';
import { noise, rng, type Canvas } from './sprites';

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

/** The bare wire that sticks out of an end, mm from it: longer and more bent from a poor hand. */
export function wireStub(end: P, before: P, seed: number, slop: number): P[] {
  const rand = rng(seed + 11), long = 0.9 + 5 * slop * slop, bend = (rand() - 0.5) * 2.4 * slop;
  let a = Math.atan2(end[1] - before[1], end[0] - before[0]), [x, y] = end;
  return Array.from({ length: 9 }, (_, i): P => {
    if (i === 4) a += bend;
    if (i) (x += (Math.cos(a) * long) / 8), (y += (Math.sin(a) * long) / 8);
    return [x, y];
  });
}

/** How much the fur is pressed down at a place along it (mm), 0..1: a small child's has been squashed here and there. */
export const squashed = (s: number, seed: number, slop: number): number => 0.6 * slop * Math.min(1, Math.max(0, noise(s / 7, 0.4, seed + 9) * 2));

export function paintPipe(cv: Canvas, line: readonly P[], o: { sizeMm: number; colour: Rgb; seed: number; slop: number; lift: (s: number) => number }): void {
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
  // the packed middle: round, resting on the card along one line
  pts.forEach(([x, y], i) => {
    const s = i * 0.5, low = o.lift(s), r = R * 0.52 * (1 - 0.4 * squashed(s, o.seed, o.slop));
    for (let q = 5; q >= 1; q--) {
      const d = q / 5, round = Math.sqrt(1 - (d * d) * 0.92), k = (0.55 + 0.25 * round) * (1 + 0.22 * noise(s * 2.3, q * 3.1, o.seed + 4));
      dot(x, y, r * d, low + R + r * round, [o.colour[0] * k, o.colour[1] * k, o.colour[2] * k], 0, 0, 0, 1, low + R * (1 - round));
    }
  });
  // the fur, the lowest first: each fibre from the wire outwards, round the whole of it
  const rand = rng(o.seed + 3);
  const fibres = Array.from({ length: Math.round(total * 110) }, () => ({ at: rand() * (pts.length - 1), turn: rand() * 2 * Math.PI, long: 0.68 + 0.4 * rand(), lean: (rand() - 0.5) * (0.5 + 1.2 * o.slop), tone: 0.8 + 0.4 * rand() }))
    .sort((a, b) => Math.sin(a.turn) - Math.sin(b.turn));
  for (const f of fibres) {
    const i = Math.floor(f.at), t = f.at - i, j = Math.min(pts.length - 1, i + 1), [tx, ty] = along(i), s = f.at * 0.5;
    const flat = 1 - squashed(s, o.seed, o.slop), out = Math.cos(f.turn), up = Math.sin(f.turn) * flat;
    const x = pts[i][0] + (pts[j][0] - pts[i][0]) * t, y = pts[i][1] + (pts[j][1] - pts[i][1]) * t, len = R * f.long * (s < 1 || s > total - 1 ? 0.8 : 1);
    const dx = -ty * out + tx * f.lean, dy = tx * out + ty * f.lean;
    // (lit from the upper left, darker where it is underneath)
    const k = f.tone * (0.78 + 0.22 * Math.sin(f.turn) - 0.14 * (dx + dy) * 0.7);
    const c: Rgb = [o.colour[0] * k + 0.03, o.colour[1] * k + 0.03, o.colour[2] * k + 0.03];
    const steps = Math.max(3, Math.ceil((len * Math.hypot(dx, dy) * ppm) / 1.2));
    for (let q = 1; q <= steps; q++) {
      const u = q / steps;
      dot(x + dx * len * u * ppm, y + dy * len * u * ppm, 0.08 * (1 - 0.55 * u), o.lift(s) + R + up * len * u, c, 0.04, -ty * out * 0.7 * u, tx * out * 0.7 * u, 0.75);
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
