/**
 * Paper that has been wet dries in waves. The waves are a real height map (the same shape as a crumpled card's creases,
 * crumple/bake.ts), so the flat view lights them with the card's own lamps and 3D paper and ray traced build the sheet
 * with them. Uneven on purpose: their length and direction wander, and they are steeper where more lay.
 */
import { fbm2D } from '../geometry/noise';
import type { CreaseMap } from '../crumple/bake';
import { NO_CRACK_MM } from '../crumple/bake';
import { decodeSpill, hasSpill, sampleSpill } from '../model/spill';
import { layerScaleXY } from '../engine/layerGeometry';
import { pxPerMm } from '../model/units';
import { groupIndex } from '../model/groups';
import type { Project } from '../model/types';

export const RELIEF_PX_PER_MM = 2;
/** Crest to the flat sheet, mm, where it was soaked. */
const HEIGHT_MM = 0.7;

/** Canvas px -> a layer's own coordinates. */
function intoLayer(p: Project['layers'][number]): (x: number, y: number) => [number, number] {
  const t = p.transform;
  const [sx, sy] = layerScaleXY(t);
  const c = Math.cos(t.rotation), s = Math.sin(t.rotation), fx = t.flipX ? -sx : sx;
  return (x, y) => {
    const dx = x - t.x, dy = y - t.y;
    return [(dx * c + dy * s) / fx, (-dx * s + dy * c) / sy];
  };
}

function smooth(src: Float32Array, w: number, h: number, r: number): void {
  const line = new Float32Array(Math.max(w, h));
  for (let pass = 0; pass < 2; pass++)
    for (const [len, count, step, stride] of [[w, h, 1, w], [h, w, w, 1]])
      for (let j = 0; j < count; j++) {
        for (let i = 0; i < len; i++) line[i] = src[j * stride + i * step];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += line[Math.max(0, Math.min(len - 1, i))];
        for (let i = 0; i < len; i++) {
          src[j * stride + i * step] = sum / (2 * r + 1);
          sum += line[Math.min(len - 1, i + r + 1)] - line[Math.max(0, i - r)];
        }
      }
}

/** How wet the open card has been, on a grid over it: the card's map, and each piece's own where the piece lies now. */
function wetness(p: Project, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const k = pxPerMm(p.canvas.dpi);
  const lay = (map: NonNullable<Project['spill']>, into: ((x: number, y: number) => [number, number]) | null, over: boolean): void => {
    const g = decodeSpill(map);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let x = ((i + 0.5) / RELIEF_PX_PER_MM) * k, y = ((j + 0.5) / RELIEF_PX_PER_MM) * k;
        if (into) [x, y] = into(x, y);
        const v = sampleSpill(g, 2, x, y) / 255;
        if (!over || v > out[j * w + i]) out[j * w + i] = v;
      }
  };
  if (p.spill) lay(p.spill, null, false);
  const groups = groupIndex(p);
  for (const l of p.layers) if (l.spill && groups.visible(l)) lay(l.spill, intoLayer(l), true);
  return out;
}

let last: { key: unknown[]; map: CreaseMap | null } | null = null;

/** The waves of the open card, or null: nothing to wave. Cached: the same card gives the same object. */
export function spillRelief(p: Project): CreaseMap | null {
  if (!hasSpill(p)) return null;
  const groups = groupIndex(p);
  const key: unknown[] = [p.id, p.spill, p.canvas, ...p.layers.flatMap((l) => (l.spill ? [l.spill, l.transform, groups.visible(l)] : []))];
  if (last && last.key.length === key.length && last.key.every((v, i) => v === key[i])) return last.map;
  const k = pxPerMm(p.canvas.dpi);
  const w = Math.max(8, Math.round((p.canvas.widthPx / k) * RELIEF_PX_PER_MM)), h = Math.max(8, Math.round((p.canvas.heightPx / k) * RELIEF_PX_PER_MM));
  const wet = wetness(p, w, h);
  smooth(wet, w, h, 4);
  let any = false;
  const z = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = wet[j * w + i];
      if (a < 0.01) continue;
      any = true;
      const x = i / RELIEF_PX_PER_MM, y = j / RELIEF_PX_PER_MM;
      // the sheet's own wandering: waves bend, crowd and open out
      const bx = x + 11 * fbm2D(x, y, 71, 38, 2), by = y + 11 * fbm2D(x, y, 73, 38, 2);
      const long = fbm2D(bx, by * 0.62, 79, 19, 2), short = fbm2D(bx, by, 83, 7.5, 2), fine = fbm2D(x, y, 89, 2.6, 1);
      // ridged: paper buckles into crests with flatter troughs between, not into a sine
      const wave = 1.9 * long + 0.7 * (0.3 - Math.abs(short)) + 0.06 * fine;
      z[j * w + i] = HEIGHT_MM * Math.min(1, a * 1.7) * wave * (0.8 + 0.6 * (fbm2D(x, y, 97, 45, 1) + 0.5));
    }
  let map: CreaseMap | null = null;
  if (any) {
    const data = new Float32Array(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const c = j * w + i, q = c * 4;
        data[q] = ((z[j * w + Math.min(w - 1, i + 1)] - z[j * w + Math.max(0, i - 1)]) * RELIEF_PX_PER_MM) / 2;
        data[q + 1] = ((z[Math.min(h - 1, j + 1) * w + i] - z[Math.max(0, j - 1) * w + i]) * RELIEF_PX_PER_MM) / 2;
        data[q + 2] = z[c];
        data[q + 3] = NO_CRACK_MM;
      }
    map = { width: w, height: h, data };
  }
  last = { key, map };
  return map;
}
