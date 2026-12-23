/**
 * The long folds of a piece that was glued down wet. It has grown, the rim is stuck first, and what is too much gathers in a few long, bent
 * ridges that follow the outline: round the hole of a D, along its back. Measured on the letters of the reference "dad": two to five in a letter,
 * up to half as long as it, a twentieth to a thirtieth of it wide.
 */
import type { BuiltPiece } from '../../build/types';
import { hashSeed, mulberry32 } from '../../util/random';

const STEP_MM = 2;

interface Fold { x: number[]; y: number[]; box: [number, number, number, number]; wide: number; high: number }

/** `wet`: how much there is to gather, about 0..1; `soft`: how easily the paper gives way; `lean`: the way they run where no edge is near. Heights in mm at (x, y) mm, y down; null: none. */
export function longFolds(p: BuiltPiece, mm: number, wet: number, soft: number, lean: number): ((x: number, y: number) => number) | null {
  if (wet < 0.05) return null;
  const rnd = mulberry32(hashSeed(p.seed, p.key, 'long folds')), W = p.width * mm, H = p.height * mm, short = Math.min(W, H) - 2 * p.pad * mm;
  /** Distance to the edge, mm (no more than the padding: further in it says nothing). */
  const inside = (x: number, y: number): number => {
    const i = Math.min(p.width - 1, Math.max(0, Math.round(x / mm))), j = Math.min(p.height - 1, Math.max(0, Math.round(y / mm)));
    return p.fields[4 * (j * p.width + i)] * mm;
  };
  const folds: Fold[] = [], count = Math.round(wet * (2 + 3.5 * rnd()));
  for (let k = 0; k < count; k++) {
    const long = short * (0.18 + 0.45 * rnd()), wide = Math.min(3.4, Math.max(1.1, short / (36 + 24 * rnd()))), high = wide * (0.09 + 0.1 * rnd()) * soft, turns = 0.035 * (rnd() - 0.5);
    let x = 0, y = 0, ok = false;
    for (let i = 0; i < 30 && !ok; i++) (x = rnd() * W), (y = rnd() * H), (ok = inside(x, y) > 1.6 * wide);
    if (!ok) continue;
    const go = (sign: number): [number, number][] => {
      const out: [number, number][] = [];
      let px = x, py = y, a = lean + (sign < 0 ? Math.PI : 0);
      for (let s = 0; s < long / 2; s += STEP_MM) {
        // along the edge where one is near: across the way to it
        const e = 2 * STEP_MM, gx = inside(px + e, py) - inside(px - e, py), gy = inside(px, py + e) - inside(px, py - e), g = Math.hypot(gx, gy) / (2 * e);
        if (g > 0.05) {
          let to = Math.atan2(gx, -gy);
          if (Math.cos(to - a) < 0) to += Math.PI;
          a += 0.45 * Math.min(1, g) * Math.atan2(Math.sin(to - a), Math.cos(to - a));
        }
        a += turns * sign;
        px += Math.cos(a) * STEP_MM; py += Math.sin(a) * STEP_MM;
        if (inside(px, py) < 0.6 * wide) break;
        out.push([px, py]);
      }
      return out;
    };
    const line = [...go(-1).reverse(), [x, y] as [number, number], ...go(1)];
    if (line.length < 4) continue;
    const xs = line.map((q) => q[0]), ys = line.map((q) => q[1]), r = 3 * wide;
    folds.push({ x: xs, y: ys, wide, high, box: [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r] });
  }
  if (!folds.length) return null;
  return (x, y) => {
    let z = 0;
    for (const f of folds) {
      if (x < f.box[0] || y < f.box[1] || x > f.box[2] || y > f.box[3]) continue;
      let best = Infinity, at = 0;
      for (let i = 0; i + 1 < f.x.length; i++) {
        const dx = f.x[i + 1] - f.x[i], dy = f.y[i + 1] - f.y[i], s = Math.min(1, Math.max(0, ((x - f.x[i]) * dx + (y - f.y[i]) * dy) / (dx * dx + dy * dy))), d = (x - f.x[i] - s * dx) ** 2 + (y - f.y[i] - s * dy) ** 2;
        if (d < best) (best = d), (at = (i + s) / (f.x.length - 1));
      }
      const d2 = best / (f.wide * f.wide);
      // (it runs out at both ends)
      if (d2 < 9) z += f.high * Math.sin(Math.PI * at) ** 0.7 * Math.exp(-d2);
    }
    return z;
  };
}
