/**
 * One hand holding the nozzle (owner, 22 Dec: "Day care ... needs to have a harder time sucking to the path. Since it's wobbly
 * in output it should also wobble in position, height as well").
 *
 * The drawn path is the intention; this is what the hand did with it. Position, height, speed and trigger come from the same
 * walk along the path, so they belong together:
 *  - position: the hand drifts off the line and corrects late (slow away, hurried back), cuts corners and overshoots in
 *    curves, trembles a little, and at Daycare sometimes backs up and goes again;
 *  - speed: it hesitates where it corrects or turns, so the glue piles there, and hurries between, so the line is thin;
 *  - height: close to the paper the bead is pressed flat and wide with a furrow; held high it falls narrow and round and
 *    lands off to the side, and a slow high hand coils it; lifted for a moment it leaves a thin neck.
 * God-like is exactly on the path and even. Amounts are estimates (the levels' order follows docs/SKILL_MODEL.md B.1
 * steadiness; the sizes were judged by eye). Repeatable from the seed. Pure and DOM-free.
 */
import { hash1, noise1, smoothstep } from './noise';

/** Values at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
type L5 = readonly [number, number, number, number, number];
const at = (v: L5, skill: number): number => {
  const q = Math.max(0, Math.min(1, skill)) * 4, i = Math.min(3, Math.floor(q));
  return v[i] + (v[i + 1] - v[i]) * (q - i);
};

/** Sideways wander off the drawn line (mm, about the largest usual excursion). */
const WANDER: L5 = [3.6, 1.8, 0.6, 0.18, 0];
const TREMOR: L5 = [0.45, 0.28, 0.1, 0.03, 0];
/** How far the nozzle's height strays from the good one (1 = touching the paper or twice as high). */
const HEIGHT: L5 = [0.9, 0.55, 0.25, 0.08, 0];
/** How unevenly the hand moves (0 = one steady speed). */
const PACE: L5 = [0.75, 0.5, 0.25, 0.08, 0];
/** Per 100 mm: backing up, and lifting off for a moment. */
const BACKTRACK: L5 = [2.2, 0.6, 0, 0, 0];
const LIFT: L5 = [1.6, 0.5, 0, 0, 0];

export interface HandPath {
  /** Where the nozzle went (same units as the drawn points: mm). */
  pts: [number, number][];
  /** Factors on the bead along the arc length of `pts`, sampled every `ds` mm. */
  ds: number;
  widen: Float32Array;
  thick: Float32Array;
  /** 0..1: the furrow of a nozzle dragged close to the paper. */
  groove: Float32Array;
  /** Thinner bits beside the main line: coils and second passes. They melt into it. */
  extra: [number, number][][];
}

/** Three box blurs of radius `r` samples, ends held: the glue is soft and nothing changes at a knife edge. */
function soften(a: Float32Array, r: number): void {
  const n = a.length, src = new Float32Array(n);
  for (let pass = 0; pass < 3; pass++) {
    src.set(a);
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[Math.max(0, Math.min(n - 1, k))];
    for (let i = 0; i < n; i++) {
      a[i] = sum / (2 * r + 1);
      sum += src[Math.min(n - 1, i + r + 1)] - src[Math.max(0, i - r)];
    }
  }
}

const DS = 0.5;

/** null when this hand follows the line exactly (God-like). `pts` in mm. */
export function handPath(pts: readonly (readonly [number, number])[], skill: number, seed: number): HandPath | null {
  const A = at(WANDER, skill);
  if (A <= 0.001 || pts.length < 2) return null;
  // the intention, resampled, with its direction and curvature
  const q: [number, number][] = [[pts[0][0], pts[0][1]]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const l = Math.hypot(bx - ax, by - ay);
    let s = DS - carry;
    for (; s <= l; s += DS) q.push([ax + ((bx - ax) * s) / l, ay + ((by - ay) * s) / l]);
    carry = l - (s - DS);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - q[q.length - 1][0], last[1] - q[q.length - 1][1]) > 0.05) q.push([last[0], last[1]]);
  const n = q.length;
  const total = (n - 1) * DS;
  if (total < 2) return null;
  const dirAt = (i: number): [number, number] => {
    const a = q[Math.max(0, i - 3)], b = q[Math.min(n - 1, i + 3)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  // signed turn per mm
  const curv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [ax, ay] = dirAt(Math.max(0, i - 6)), [bx, by] = dirAt(Math.min(n - 1, i + 6));
    curv[i] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) / (12 * DS);
  }
  // where the hand notices and corrects: uneven intervals
  const knots: { u: number; off: number }[] = [{ u: 0, off: (hash1(1, seed) - 0.5) * A * 0.5 }];
  for (let k = 1, u = 0; u < total; k++) {
    u += 9 + 16 * hash1(10 + k, seed);
    // (the next miss tends to lie on the other side: that is what correcting too late does)
    const side = k % 2 ? 1 : -1;
    knots.push({ u, off: side * A * (0.25 + 0.95 * hash1(40 + k, seed)) * (hash1(70 + k, seed) < 0.2 ? -0.5 : 1) });
  }
  const short = Math.min(1, total / 30);
  const pace = at(PACE, skill), high = at(HEIGHT, skill), trem = at(TREMOR, skill);
  const out: [number, number][] = [];
  const widen: number[] = [], thick: number[] = [], groove: number[] = [];
  let k = 0;
  const push = (i: number, fw: number, ft: number) => {
    const u = i * DS;
    while (k < knots.length - 2 && u > knots[k + 1].u) k++;
    const a = knots[k], b = knots[k + 1] ?? a;
    const t = Math.max(0, Math.min(1, (u - a.u) / Math.max(1e-6, b.u - a.u)));
    // slow away from the line, hurried back to it
    const drift = a.off + (b.off - a.off) * Math.pow(t, 2.3);
    const shake = trem * (2 * noise1(u / 2.3, seed + 5) - 1);
    // corners are cut and curves overshot, a moment late
    const lag = curv[Math.max(0, i - 8)];
    const over = -Math.max(-1, Math.min(1, lag * 14)) * A * 0.7;
    // speed: a hesitation at every correction and in tight turns, hurry between
    const near = Math.min(Math.abs(u - a.u), Math.abs(u - b.u));
    const stall = Math.exp(-((near / 3) ** 2)) * (0.4 + 0.6 * hash1(90 + k, seed)) + Math.min(1, Math.abs(curv[i]) * 9) * 0.5;
    const hurry = smoothstep(4, 9, near) * (0.5 + noise1(u / 11, seed + 9));
    const speed = Math.max(0.35, 1 - pace * stall + pace * 0.8 * hurry);
    // height: below 0 the nozzle is down near the paper, above 0 it is held high
    const z = high * Math.max(-1, Math.min(1, 3.2 * (noise1(u / 17, seed + 13) - 0.5) + 1.2 * (noise1(u / 6, seed + 14) - 0.5)));
    const down = Math.max(0, -z), up = Math.max(0, z);
    const off = (drift + over + shake) * short + up * A * 0.35 * (2 * noise1(u / 7, seed + 17) - 1);
    const [dx, dy] = dirAt(i);
    out.push([q[i][0] - dy * off, q[i][1] + dx * off]);
    const vol = Math.pow(speed, -0.55);
    widen.push(vol * (1 + 0.75 * down) * (1 - 0.28 * up) * fw);
    thick.push(vol * (1 - 0.45 * down) * (1 + 0.12 * up) * ft);
    groove.push(smoothstep(0.25, 0.7, down));
    // a slow hand held high: the falling glue coils on itself
    return up > 0.4 && speed < 0.75;
  };
  const backEvery = at(BACKTRACK, skill), liftEvery = at(LIFT, skill);
  const extra: [number, number][][] = [];
  let lastBack = 0, lastCoil = -20;
  for (let i = 0; i < n; i++) {
    const u = i * DS;
    // a lift: a thin neck over a couple of millimetres
    let neck = 0;
    for (let j = Math.floor(u / 40) - 1; j <= Math.floor(u / 40) + 1; j++) {
      if (j < 0 || hash1(300 + j, seed) > liftEvery * 0.4) continue;
      const c = (j + 0.2 + 0.6 * hash1(330 + j, seed)) * 40;
      neck = Math.max(neck, Math.exp(-(((u - c) / 1.8) ** 2)));
    }
    const coil = push(i, 1 - 0.78 * neck, 1 - 0.75 * neck);
    const [x, y] = out[out.length - 1];
    const [dx, dy] = dirAt(i);
    if (coil && u - lastCoil > 22 && skill < 0.4) {
      lastCoil = u;
      const R = 1.3 + 0.9 * hash1(360 + i, seed);
      const loop: [number, number][] = [];
      for (let j = 0; j <= 14; j++) {
        const w = (j / 14) * Math.PI * 2;
        const along = R * Math.sin(w), off = R * (1 - Math.cos(w));
        loop.push([x - dy * off + dx * along, y + dx * off + dy * along]);
      }
      extra.push(loop);
    }
    // backs up a few millimetres and goes over it again, a little beside the first pass
    const b = Math.floor(u / 30);
    if (b > lastBack && hash1(400 + b, seed) < backEvery * 0.3) {
      lastBack = b;
      const back = Math.min(out.length - 1, Math.round((2 + 2.5 * hash1(430 + b, seed)) / DS));
      const side = (hash1(460 + b, seed) - 0.5) * A * 0.9;
      const chain: [number, number][] = [[x, y]];
      for (let j = 1; j <= back; j++) {
        const [px, py] = out[out.length - 1 - j];
        const off = side * Math.sin((j / back) * Math.PI);
        chain.push([px - dy * off, py + dx * off]);
      }
      extra.push(chain);
    }
  }
  // (no kinks: the wrist rounds every correction off)
  const xs = Float32Array.from(out, (p) => p[0]), ys = Float32Array.from(out, (p) => p[1]);
  soften(xs, 2);
  soften(ys, 2);
  const path: [number, number][] = out.map((_, i) => [xs[i], ys[i]]);
  // factors by arc length of the path actually walked
  const S: number[] = [0];
  for (let i = 1; i < path.length; i++) S.push(S[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const ds = 0.25, m = Math.max(2, Math.ceil(S[S.length - 1] / ds) + 1);
  const R: HandPath = { pts: path, ds, widen: new Float32Array(m), thick: new Float32Array(m), groove: new Float32Array(m), extra };
  for (let i = 0, j = 0; i < m; i++) {
    const s = i * ds;
    while (j < S.length - 2 && S[j + 1] < s) j++;
    const t = Math.max(0, Math.min(1, (s - S[j]) / Math.max(1e-6, S[j + 1] - S[j])));
    R.widen[i] = widen[j] + (widen[j + 1] - widen[j]) * t;
    R.thick[i] = thick[j] + (thick[j + 1] - thick[j]) * t;
    R.groove[i] = groove[j] + (groove[j + 1] - groove[j]) * t;
  }
  soften(R.widen, 4);
  soften(R.thick, 4);
  soften(R.groove, 4);
  return R;
}

/** A single squeeze (a dot): how much too much or too little came out, and how far from the mark it landed (mm). */
export function handDot(skill: number, seed: number): { size: number; dx: number; dy: number } {
  const cv = at([0.55, 0.32, 0.16, 0.06, 0], skill), A = at(WANDER, skill) * 0.55;
  const a = hash1(501, seed) * Math.PI * 2, r = A * hash1(502, seed);
  return { size: Math.max(0.45, 1 + cv * (hash1(503, seed) + hash1(504, seed) - 1) * 2.4), dx: Math.cos(a) * r, dy: Math.sin(a) * r };
}
