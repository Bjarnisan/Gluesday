/**
 * The waves thin paper takes under wet brush paint (PAP-NEW-1; where the paint lies: spill/paintWet.ts). Paper swells across its
 * grain, so the sheet goes up and down in a few long waves that lie along the grain: they run from the wet part to the nearest
 * free edge, and die out further in. The card has its own waves and each painted piece its own, so that nothing under a piece
 * waves for it.
 *
 * They are heights to add to each real sheet (three/scene3d: 3D paper, ray traced, photos), which stands on the low points of its
 * waves. The flat view draws none: it cannot move an edge or its shadow, and the shading alone read there as grey smudges.
 */
import { noise1D } from '../geometry/noise';
import { pxPerMm } from '../model/units';
import { hashSeed } from '../util/random';
import { hasWetPaint, paintKey, wettings, type Wetting } from './paintWet';
import type { ID, Project } from '../model/types';

const PAINT_PX_PER_MM = 2;
/** Flat sheet to crest, mm, of plain copy paper soaked through (chosen by eye). */
const PAINT_MM = 0.45;
/** From one crest to the next, mm, before it is made uneven: three or four on an A5 sheet. */
const WAVE_MM = 40;

export interface PaintSwell {
  /** Changes whenever the waves do. */
  key: string;
  /** How far the card itself stands up, mm (0 or more); x, y = card mm from the left and the top. Null: the card lies flat. */
  card: ((x: number, y: number) => number) | null;
  /** The same for a painted piece, over and above what it lies on. */
  on(id: ID): ((x: number, y: number) => number) | null;
}

const ramp = (a: number): number => {
  const t = Math.min(1, Math.max(0, a));
  return t * t * (3 - 2 * t);
};

/** How high one sheet stands at each place of the grid, mm: its waves, standing on their low points. */
function waves(p: Project, lines: Wetting[], w: number, h: number): Float32Array {
  const s = PAINT_PX_PER_MM / pxPerMm(p.canvas.dpi);
  const W = w / PAINT_PX_PER_MM, H = h / PAINT_PX_PER_MM;
  const { grain, rings: outline } = lines[0];
  const rings = outline?.map((r) => r.map((v) => (v * s) / PAINT_PX_PER_MM));
  const c = Math.cos(grain), sn = Math.sin(grain);
  // v runs along the grain, u across it
  const uOf = (x: number, y: number) => y * c - x * sn, vOf = (x: number, y: number) => x * c + y * sn;
  const corners: [number, number][] = rings ? rings.flatMap((r) => Array.from({ length: r.length / 2 }, (_, i): [number, number] => [r[2 * i], r[2 * i + 1]])) : [[0, 0], [W, 0], [0, H], [W, H]];
  const us = corners.map(([x, y]) => uOf(x, y)), vs = corners.map(([x, y]) => vOf(x, y));
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  // across the grain, a bin per mm: how wet, and from where to where along it
  const n = Math.max(1, Math.ceil(u1 - u0) + 1);
  const wet = new Float32Array(n), from = new Float32Array(n).fill(Infinity), to = new Float32Array(n).fill(-Infinity);
  for (const { pts, half } of lines) {
    const r = (half * s) / PAINT_PX_PER_MM;
    for (const [px, py, amount] of pts) {
      const x = (px * s) / PAINT_PX_PER_MM, y = (py * s) / PAINT_PX_PER_MM, u = uOf(x, y) - u0, v = vOf(x, y);
      for (let i = Math.max(0, Math.floor(u - r)); i <= Math.min(n - 1, u + r); i++) {
        wet[i] = Math.max(wet[i], amount);
        from[i] = Math.min(from[i], v - r);
        to[i] = Math.max(to[i], v + r);
      }
    }
  }
  // the sheet beside takes it up: smoothed across
  const amp = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n);
  const R = 9;
  for (let i = 0; i < n; i++) {
    let sum = 0, weight = 0, here = 0, f = 0, t = 0;
    for (let k = -R; k <= R; k++) {
      const j = i + k, q = 1 - Math.abs(k) / (R + 1);
      weight += q;
      if (j < 0 || j >= n || !wet[j]) continue;
      sum += q * wet[j];
      here += q;
      f += q * wet[j] * from[j];
      t += q * wet[j] * to[j];
    }
    // (how much of the width around is wet, times how wet it is there)
    amp[i] = here ? Math.min(1, (1.4 * here) / weight) * (sum / here) : 0;
    a[i] = sum ? f / sum : (v0 + v1) / 2;
    b[i] = sum ? t / sum : (v0 + v1) / 2;
  }
  // (the waves' own widths and heights, not two alike)
  const seed = hashSeed(p.id, 'paint', rings ? Math.round(u1 - u0) : 0);
  const turn = (noise1D(0.5, seed) + 1) * Math.PI;
  const crest = new Float32Array(n), tall = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    crest[i] = (2 * Math.PI * i) / WAVE_MM + 1.3 * noise1D(i / 29, seed + 1) + turn;
    tall[i] = 0.8 + 0.35 * noise1D(i / 23, seed + 2);
  }
  // (toward an edge near by the wave runs right out to it; toward a far one it dies)
  const reach = (beyond: number, toEdge: number) => Math.max(ramp((65 - toEdge) / 30), 1 - ramp(beyond / 30));
  const env = new Float32Array(w * h), wave = new Float32Array(w * h);
  // (the part of the grid this sheet is on, and a little round it: its edge must not be a step in the heights)
  const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]), px = (mm: number) => Math.round(mm * PAINT_PX_PER_MM);
  const i0 = Math.max(0, px(Math.min(...xs) - 6)), i1 = Math.min(w, px(Math.max(...xs) + 6)), j0 = Math.max(0, px(Math.min(...ys) - 6)), j1 = Math.min(h, px(Math.max(...ys) + 6));
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const x = (i + 0.5) / PAINT_PX_PER_MM, y = (j + 0.5) / PAINT_PX_PER_MM;
      const u = uOf(x, y) - u0, v = vOf(x, y);
      const k = Math.min(n - 1, Math.max(0, Math.floor(u))), k1 = Math.min(n - 1, k + 1), t = Math.min(1, Math.max(0, u - k));
      let e = amp[k] + (amp[k1] - amp[k]) * t;
      if (e < 0.01) continue;
      const lo = a[k] + (a[k1] - a[k]) * t, hi = b[k] + (b[k1] - b[k]) * t;
      if (v < lo) e *= reach(lo - v, lo - v0);
      else if (v > hi) e *= reach(v - hi, v1 - hi);
      const edge = Math.min(v - v0, v1 - v, u, u1 - u0 - u);
      // a piece is glued down: held in the middle, free along its edges. A loose card goes a little more at its edge.
      e *= (rings ? 0.55 + 0.45 * ramp(1 - edge / 14) : 1 + 0.25 * ramp(1 - edge / 18)) * PAINT_MM * (tall[k] + (tall[k1] - tall[k]) * t);
      // (the crests wander a little along the grain)
      const phase = crest[k] + (crest[k1] - crest[k]) * t + 0.45 * Math.sin(v / 31 + turn);
      env[j * w + i] = e;
      wave[j * w + i] = Math.sin(phase);
    }
  // (from one millimetre across the grain to the next the paint may end far apart: the paper takes no such step)
  smooth(env, w, i0, i1, j0, j1, 8);
  return env.map((e, at) => e * (1 + wave[at]));
}

/** A box blur, twice, of one part of a grid. */
function smooth(src: Float32Array, w: number, i0: number, i1: number, j0: number, j1: number, r: number): void {
  const line = new Float32Array(Math.max(i1 - i0, j1 - j0, 0));
  for (let pass = 0; pass < 2; pass++)
    for (const [len, count, step, stride] of [[i1 - i0, j1 - j0, 1, w], [j1 - j0, i1 - i0, w, 1]])
      for (let n = 0; n < count; n++) {
        const at = j0 * w + i0 + n * stride;
        for (let i = 0; i < len; i++) line[i] = src[at + i * step];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += line[Math.max(0, Math.min(len - 1, i))];
        for (let i = 0; i < len; i++) {
          src[at + i * step] = sum / (2 * r + 1);
          sum += line[Math.min(len - 1, i + r + 1)] - line[Math.max(0, i - r)];
        }
      }
}

let last: { key: unknown[]; swell: PaintSwell | null } | null = null;
let made = 0;

const same = (a: unknown[], b: unknown[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
const keyOf = (p: Project): unknown[] => [p.id, p.canvas, ...paintKey(p)];

/** How long the paint is left alone before the view works the waves out anew, ms. */
export const CALM_MS = 600;

/**
 * The waves as a view that somebody paints in shows them: working them out and bending the sheets anew would hold back every
 * stroke, so the view keeps the waves it has until the paint has been left alone for a moment. A file never takes these: it asks
 * paintSwell, which is always up to date.
 */
export class CalmSwell {
  private card: string | null = null;
  private shown: PaintSwell | null = null;
  private seen: unknown[] = [];
  private due = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Resolves when newer waves than the ones shown are to be had; null while there is nothing to wait for. */
  wait: Promise<void> | null = null;

  of(p: Project): PaintSwell | null {
    if (!hasWetPaint(p)) {
      this.take(p, null, []);
      return null;
    }
    const key = keyOf(p);
    // (a card just opened, or the paint has been still long enough)
    if (this.card !== p.id || (same(key, this.seen) && this.due)) this.take(p, paintSwell(p), key);
    else if (!same(key, this.seen)) {
      // (one promise for one wait, however many strokes come in it)
      if (!this.wait || this.due) this.wait = new Promise<void>((res) => (this.wake = res));
      this.seen = key;
      this.due = false;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.due = true;
        this.wake();
      }, CALM_MS);
    }
    return this.shown;
  }

  private wake: () => void = () => {};

  private take(p: Project, swell: PaintSwell | null, key: unknown[]): void {
    clearTimeout(this.timer);
    this.card = p.id;
    this.shown = swell;
    this.seen = key;
    this.due = true;
    this.wake();
    this.wait = null;
  }
}

/** The waves of the wet paint on the card, or null: nothing waves. Cached: the same card gives the same object. */
export function paintSwell(p: Project): PaintSwell | null {
  if (!hasWetPaint(p)) return null;
  const key = keyOf(p);
  if (last && same(last.key, key)) return last.swell;
  const k = pxPerMm(p.canvas.dpi);
  const w = Math.max(8, Math.round((p.canvas.widthPx / k) * PAINT_PX_PER_MM)), h = Math.max(8, Math.round((p.canvas.heightPx / k) * PAINT_PX_PER_MM));
  const lines = wettings(p);
  let swell: PaintSwell | null = null;
  if (lines.length) {
    const sheets = new Map<ID | undefined, Wetting[]>();
    for (const l of lines) sheets.set(l.on, [...(sheets.get(l.on) ?? []), l]);
    const up = new Map<ID | undefined, (x: number, y: number) => number>();
    for (const [id, own] of sheets) {
      const z = waves(p, own, w, h);
      up.set(id, (x, y) => {
        const a = Math.min(w - 1.001, Math.max(0, x * PAINT_PX_PER_MM - 0.5)), b = Math.min(h - 1.001, Math.max(0, y * PAINT_PX_PER_MM - 0.5));
        const i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = j * w + i;
        return (z[o] * (1 - s) + z[o + 1] * s) * (1 - t) + (z[o + w] * (1 - s) + z[o + w + 1] * s) * t;
      });
    }
    swell = { key: `paint ${++made}`, card: up.get(undefined) ?? null, on: (id) => up.get(id) ?? null };
  }
  last = { key, swell };
  return swell;
}
