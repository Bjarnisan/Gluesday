/**
 * A crumpled card for the final picture. What is baked (crumple/bake.ts) holds the paper twice: its slopes, with every fold drawn out
 * sharp and the fine line it leaves, which is what the flat view lights; and its height, straight from the simulation's mesh, with
 * the mesh's facets and without those lines. A real sheet built on that height looked like heavy cloth. Here the height is made to
 * fit the slopes: least squares, held to the baked height over anything longer than `HOLD_MM`, so the sheet stands as high as it did.
 */
import type { CreaseMap } from '../../crumple/bake';
import { creaseHeights } from '../../crumple/heights';
import { creaseMap } from '../../crumple/maps';
import { creaseView } from '../../crumple/record';
import type { Project } from '../../model/types';
import type { Folds } from '../../three/scene3d/photo';

const HOLD_MM = 4;
const ROUNDS = 70, OVER = 1.75;
/** Where the paper turns this fast (slope per mm) there is a fold, and the mesh is fine so far around it (map texels). */
const TURN = 0.22, AROUND = 2;

interface Sharp { map: CreaseMap; folds: Uint8Array }
const made = new WeakMap<CreaseMap, Sharp>();

/** The same map with a height that fits its slopes, and where its folds are. `mmPerPx`: of a texel. */
export function* sharpen(m: CreaseMap, mmPerPx: number): Generator<void, Sharp> {
  const old = made.get(m);
  if (old) return old;
  const { width: w, height: h, data: d } = m, n = w * h, hold = (mmPerPx / HOLD_MM) ** 2;
  const z = new Float32Array(n), want = new Float32Array(n);
  for (let k = 0; k < n; k++) z[k] = d[4 * k + 2];
  // (half steps between texels, so that what flows into one flows out of the next)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    let s = hold * z[k];
    if (x + 1 < w) s -= 0.5 * mmPerPx * (d[4 * k] + d[4 * k + 4]);
    if (x > 0) s += 0.5 * mmPerPx * (d[4 * k] + d[4 * k - 4]);
    if (y + 1 < h) s -= 0.5 * mmPerPx * (d[4 * k + 1] + d[4 * (k + w) + 1]);
    if (y > 0) s += 0.5 * mmPerPx * (d[4 * k + 1] + d[4 * (k - w) + 1]);
    want[k] = s;
  }
  for (let r = 0; r < 2 * ROUNDS; r++) {
    if (r % 8 === 7) yield;
    for (let y = 0; y < h; y++) {
      const up = y > 0, low = y + 1 < h;
      for (let x = (y + r) & 1; x < w; x += 2) {
        const k = y * w + x;
        let s = want[k], c = hold;
        if (x > 0) { s += z[k - 1]; c++; }
        if (x + 1 < w) { s += z[k + 1]; c++; }
        if (up) { s += z[k - w]; c++; }
        if (low) { s += z[k + w]; c++; }
        z[k] += OVER * (s / c - z[k]);
      }
    }
  }
  yield;
  const data = d.slice(), folds = new Uint8Array(n);
  for (let k = 0; k < n; k++) data[4 * k + 2] = z[k];
  const turn = 2 * mmPerPx * TURN;
  for (let y = 1; y + 1 < h; y++) for (let x = 1; x + 1 < w; x++) {
    const o = 4 * (y * w + x), r = 4 * w;
    if (Math.hypot(d[o + 4] - d[o - 4], d[o + 5] - d[o - 3], d[o + r] - d[o - r], d[o + r + 1] - d[o - r + 1]) < turn) continue;
    for (let b = Math.max(0, y - AROUND); b <= Math.min(h - 1, y + AROUND); b++) folds.fill(1, b * w + Math.max(0, x - AROUND), b * w + Math.min(w, x + AROUND + 1));
  }
  const out = { map: { ...m, data }, folds };
  made.set(m, out);
  return out;
}

/** The heights the final picture builds its sheets on; null without creases. */
export function* foldsOf(p: Project): Generator<void, Folds | null> {
  const sharp = new Map<CreaseMap, Sharp>(), W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  for (const id of p.crease?.sheets ?? []) {
    const m = creaseMap(id);
    if (m) sharp.set(m, yield* sharpen(m, W / m.width));
  }
  const heights = creaseHeights(p, (m) => sharp.get(m)?.map ?? m);
  if (!heights) return null;
  const { fx, fy } = p.crease ? creaseView(p.crease, p.opening?.open, p.opening?.fold) : { fx: false, fy: false };
  const all = [...sharp.values()];
  return {
    ...heights,
    sharp: (x, y) => {
      const u = fx ? 1 - x / W : x / W, v = fy ? 1 - y / H : y / H;
      if (!(u >= 0 && v >= 0 && u < 1 && v < 1)) return false;
      for (const { map: m, folds } of all) if (folds[Math.floor(v * m.height) * m.width + Math.floor(u * m.width)]) return true;
      return false;
    },
  };
}
