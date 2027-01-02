/**
 * Print that is gone from a worn piece (pieces made from now on, layer.coreV): at its corners, where it was knocked and held, and along a crease, where the ink cracked off the ridge. The
 * pale core of the sheet lies open there, in grains, because ink stays in the hollows of the paper longest. Painted into the picture of the piece: the ink is really gone, so every view
 * has it. (The cut side itself is no paint: cut/lean.ts.) Sizes by eye. Pure.
 */
import { cornersOf } from '../three/scene3d/corners';
import { fbm2D } from '../geometry/noise';
import type { Ring } from '../geometry/polygon';
import { hashSeed, mulberry32 } from '../util/random';
import type { CutResult } from './types';

/** Grains of the paper, mm, and how far in from the tip a corner is rubbed at the most, mm. */
const GRAIN_MM = 0.42, CORNER_MM = 2.6;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface RubOptions { mm: number; /** 0..1, model/look.ts PaperParams.rub. */ much: number; seed: number; core: readonly [number, number, number] }

/** `data`: w x h px from ox, oy. */
export function paintRubbed(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, cut: Pick<CutResult, 'rings' | 'creases'>, o: RubOptions): void {
  const { mm, core } = o, much = Math.min(1, Math.max(0, o.much));
  if (!(much > 0)) return;
  const seed = hashSeed(o.seed, 'rubbed'), grain = (x: number, y: number): number => 0.5 + 0.5 * fbm2D(x, y, seed, GRAIN_MM, 2);
  /** So much of the ink is gone at a pixel, 0..1. */
  const off = (k: number, by: number): void => { if (by > 0) for (let q = 0; q < 3; q++) data[4 * k + q] += (core[q] - data[4 * k + q]) * by; };
  const box = (x0: number, y0: number, x1: number, y1: number, each: (x: number, y: number) => number): void => {
    for (let y = Math.max(0, Math.floor(y0 * mm - oy)); y <= Math.min(h - 1, Math.ceil(y1 * mm - oy)); y++) for (let x = Math.max(0, Math.floor(x0 * mm - ox)); x <= Math.min(w - 1, Math.ceil(x1 * mm - ox)); x++) off(y * w + x, each((x + 0.5 + ox) / mm, (y + 0.5 + oy) / mm));
  };
  cornersOf(cut.rings.map((r) => r.map(([x, y]): [number, number] => [x / mm, y / mm])) as Ring[]).forEach((c, i) => {
    const r = mulberry32(hashSeed(seed, 'corner', i));
    if (r() > 0.3 + 0.7 * much) return;
    // (one side of a tip more than the other)
    const far = CORNER_MM * (0.35 + 0.65 * much) * (0.45 + 0.55 * r()), lean = 0.7 * (r() - 0.5), ix = c.in[0] * Math.cos(lean) - c.in[1] * Math.sin(lean), iy = c.in[0] * Math.sin(lean) + c.in[1] * Math.cos(lean);
    box(c.at[0] - far, c.at[1] - far, c.at[0] + far, c.at[1] + far, (x, y) => {
      const dx = x - c.at[0], dy = y - c.at[1], d = (0.55 * Math.hypot(dx, dy) + 0.45 * Math.abs(dx * ix + dy * iy)) / far;
      return d < 1 ? 0.92 * smooth(0, 0.22, 0.98 - d - 0.75 * grain(x, y)) : 0;
    });
  });
  for (const { a, b, strength } of cut.creases) {
    const ax = a[0] / mm, ay = a[1] / mm, dx = b[0] / mm - ax, dy = b[1] / mm - ay, long = Math.hypot(dx, dy), wide = 0.1 + 0.22 * much, some = Math.min(1, 1.6 * strength + 0.5 * much);
    if (long < 1) continue;
    box(Math.min(ax, ax + dx) - 1, Math.min(ay, ay + dy) - 1, Math.max(ax, ax + dx) + 1, Math.max(ay, ay + dy) + 1, (x, y) => {
      const s = ((x - ax) * dx + (y - ay) * dy) / long, d = Math.abs((x - ax) * dy - (y - ay) * dx) / long;
      if (s < 0 || s > long || d > 2 * wide) return 0;
      // (in stretches: where the ridge was pressed hardest, dying away towards its ends)
      const here = 0.5 + 0.5 * fbm2D(s, 3.7, seed ^ 0x3c5, 3.5, 2), ends = smooth(0, 0.2, Math.min(s, long - s) / long);
      return 0.85 * some * ends * smooth(0.4, 0.62, here) * (1 - smooth(0.5 * wide, 1.5 * wide, d)) * smooth(0.25, 0.5, 1 - grain(x, y));
    });
  }
}
