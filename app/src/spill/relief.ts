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
import { hasWetPaint, paintKey, wettings } from './paintWet';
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

/**
 * How much the paint on it makes the sheet wave, on the same grid. Smoothed widely: the water creeps beyond the line, the
 * sheet around holds it, so the waves do not trace what was painted.
 */
function painted(p: Project, w: number, h: number): Float32Array | null {
  const lines = wettings(p);
  if (!lines.length) return null;
  const out = new Float32Array(w * h);
  const s = RELIEF_PX_PER_MM / pxPerMm(p.canvas.dpi);
  for (const { pts, half } of lines) {
    const r = Math.max(1, half * s);
    for (const [px, py, v] of pts) {
      const x = px * s, y = py * s;
      for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(h - 1, y + r); j++)
        for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(w - 1, x + r); i++)
          if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r && v > out[j * w + i]) out[j * w + i] = v;
    }
  }
  smooth(out, w, h, 10);
  return out;
}

/** Crest to the flat sheet, mm, of thin paper under a broad patch of poster paint (chosen by eye: see PAP rows). */
const PAINT_MM = 0.4;

let swellsOf: { w: number; h: number; z: Float32Array } | null = null;

/** Broad and low: a sheet of paper pushes out into swells some centimetres apart, not into crests. Kept: every card has the same. */
function swells(w: number, h: number): Float32Array {
  if (swellsOf?.w === w && swellsOf.h === h) return swellsOf.z;
  const z = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i / RELIEF_PX_PER_MM, y = j / RELIEF_PX_PER_MM;
      const bx = x + 9 * fbm2D(x, y, 171, 40, 1), by = y + 9 * fbm2D(x, y, 173, 40, 1);
      z[j * w + i] = 1.9 * fbm2D(bx, by * 0.65, 179, 26, 1) + 0.25 * fbm2D(bx, by, 183, 12, 1);
    }
  swellsOf = { w, h, z };
  return z;
}

let last: { key: unknown[]; map: CreaseMap | null } | null = null;

/** Whether this card's paper may stand in waves: it was wet (a spill), or has wet paint on it. */
export const hasWaves = (p: Project): boolean => hasSpill(p) || hasWetPaint(p);

/** The waves of the open card, or null: nothing to wave. Cached: the same card gives the same object. */
export function spillRelief(p: Project): CreaseMap | null {
  if (!hasWaves(p)) return null;
  const groups = groupIndex(p);
  const key: unknown[] = [p.id, p.spill, p.canvas, ...p.layers.flatMap((l) => (l.spill ? [l.spill, l.transform, groups.visible(l)] : [])), ...paintKey(p)];
  if (last && last.key.length === key.length && last.key.every((v, i) => v === key[i])) return last.map;
  const k = pxPerMm(p.canvas.dpi);
  const w = Math.max(8, Math.round((p.canvas.widthPx / k) * RELIEF_PX_PER_MM)), h = Math.max(8, Math.round((p.canvas.heightPx / k) * RELIEF_PX_PER_MM));
  const wet = hasSpill(p) ? wetness(p, w, h) : new Float32Array(w * h);
  smooth(wet, w, h, 4);
  let any = false;
  const z = new Float32Array(w * h);
  const paint = painted(p, w, h);
  if (paint) {
    const swell = swells(w, h);
    for (let c = 0; c < z.length; c++) {
      if (paint[c] < 0.02) continue;
      any = true;
      z[c] = PAINT_MM * Math.min(1, paint[c] * 1.5) * swell[c];
    }
  }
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
      z[j * w + i] += HEIGHT_MM * Math.min(1, a * 1.7) * wave * (0.8 + 0.6 * (fbm2D(x, y, 97, 45, 1) + 0.5));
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
