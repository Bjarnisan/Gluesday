/**
 * The upper half of the Roughness slider, felt by every hand tool (SKL-70; pieces made from now on, drawV 4): the line a hand
 * follows with a flame or a blade goes in and out in lumps of a finger's width and more. Nothing is added up to
 * the usual roughness, so a card with the defaults is as it was; a perfect hand has no lumps at any setting.
 */
import { removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import { hashSeed, Rng } from '../util/random';
import { roughFactor } from './scale';

/** Where nothing is added: the roughest setting a style starts with is not far above it. */
const FROM = 0.2;
/** The lumps (mm, the usual swing) for each step of roughFactor above FROM: Daycare .. Master paper artist, God-like. */
const SWING_MM = [1.15, 0.95, 0.65, 0.3, 0];

const at = (table: number[], ladder: number): number => {
  const t = Math.min(1, Math.max(0, ladder)) * 4, i = Math.min(3, Math.floor(t));
  return table[i] + (table[i + 1] - table[i]) * (t - i);
};

/** How far (mm) the lumps swing at this roughness and level. 0 = none. */
export const lumpMm = (rough: number, ladder: number): number => Math.max(0, roughFactor(rough) - roughFactor(FROM)) * at(SWING_MM, ladder);

export function roughLine(ring: Ring, pxPerMm: number, swingMm: number, seed: number): Ring {
  const mm = pxPerMm;
  if (!(swingMm > 0) || ring.length < 8) return ring;
  const pts = resample(ring, 0.5 * mm, true, 25), n = pts.length;
  if (n < 12) return ring;
  const arc = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) arc[i] = arc[i - 1] + Math.hypot(pts[i % n][0] - pts[i - 1][0], pts[i % n][1] - pts[i - 1][1]);
  const P = arc[n];
  const rng = new Rng(hashSeed(seed, 'rough-line'));
  // long waves, middle bumps: smooth steps between random values round the ring
  const wave = (lengthMm: number): ((s: number) => number) => {
    const k = Math.max(3, Math.round(P / (lengthMm * mm)));
    const v = Array.from({ length: k }, () => rng.range(-1, 1));
    const from = rng.float();
    return (s) => {
      const u = ((s / P + from) % 1) * k, i = Math.floor(u) % k, t = u - Math.floor(u), e = t * t * (3 - 2 * t);
      return v[i] + (v[(i + 1) % k] - v[i]) * e;
    };
  };
  const long = wave(19), middle = wave(8), fine = wave(3.5);
  // (a small piece has small lumps: it is not to be eaten up)
  const swing = Math.min(swingMm, (P / mm) * 0.012) * mm;
  const out: Ring = pts.map((p, i) => {
    const a = pts[(i + n - 2) % n], b = pts[(i + 2) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    // (away from the paper, and a little more out than in: a rough hand leaves more than it takes)
    const d = swing * (0.25 + long(arc[i]) + 0.55 * middle(arc[i]) + 0.25 * fine(arc[i]));
    return [p[0] + (dy / L) * d, p[1] - (dx / L) * d];
  });
  const clean = removeSelfIntersections(out, 200);
  return clean.length >= 3 && signedArea(clean) < 0 === signedArea(pts) < 0 ? clean : ring;
}
