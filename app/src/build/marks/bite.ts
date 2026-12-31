/**
 * Writing made from now on (WrittenText.bite): the pen and the paper are kept apart. `layGrip` says, for every dot, what the tip would leave
 * where it touches (colour and how much) and how hard it bears down there: streaks along the stroke, less at the side of the tip, less where
 * it runs off. It knows nothing of the paper. What then stays is up to the sheet that lies there: `held` leaves the wax, graphite or ink on
 * whatever stands high enough, so the gaps are the hollows one sees and not a pattern of their own. Standard and 3D paper do it here with
 * Standard's bumps (relief.ts, build/settle.ts), a photo in its shader with the bumps of the photo (raytrace/matter/grip.ts, the same numbers).
 */
import type { PaperType } from '../../model/types';
import { mulberry32 } from '../../util/random';
import { handStroke, noise1, type Sample } from './hand';
import { PAPER_ROUGH, clamp01, deeper, footprint, handOf, hexLin, noise2, resting, smooth, weigh, type Ctx, type Foot, type Ink } from './media';
import type { MarkStroke, MarkTool } from './types';

/** What the tip would leave, before any paper is asked. */
export interface Grip {
  tool: 'crayon' | 'pencil' | 'felt';
  /** RGBA8: the medium's own colour (sRGB, straight), and how much of it lies where it touches (a felt pen: 255 = twice its full depth). */
  rgba: Uint8ClampedArray;
  /** How hard the tip bears down, 0..255. */
  press: Uint8ClampedArray;
}
/** A felt pen's full stroke is this byte of `rgba`'s fourth. */
export const FELT_FULL = 0.5;

/** The numbers both the CPU and the photo's shader go by. */
export const GRIP = {
  /** Share of the sheet the tip reaches at full weight: on glass, and how much less on the roughest paper. */
  wax: [1.5, 0.5],
  graphite: [1.65, 0.5],
  /** How sharp the edge of a hollow is, in shares of the sheet: wax smears over it a little, graphite only gets fainter. */
  soft: 0.11,
  greySoft: 0.24,
  /** The highest bumps take this much more than those only just touched. */
  heap: 0.36,
  /** What is smeared over the hollows, share of the reach. */
  waxFilm: 0.1,
  graphiteFilm: 0.12,
} as const;

/** How rough a sheet is to a pen: 0 glass, 1 watercolour paper. */
export const roughOf = (paper: string): number => PAPER_ROUGH[paper] ?? 0.5;

/** Share of the sheet's surface the tip touches. */
export function reachOf(tool: Grip['tool'], press: number, rough: number): number {
  const [glass, less] = tool === 'pencil' ? GRIP.graphite : GRIP.wax;
  return clamp01(press * (glass - less * Math.min(1.3, rough)));
}
/** How much stays on a bump that stands this high (0..1, relief.ts), of what a full touch leaves. */
export function held(tool: Grip['tool'], press: number, rough: number, high: number): number {
  const q = reachOf(tool, press, rough);
  if (q <= 0) return 0;
  const soft = tool === 'pencil' ? GRIP.greySoft : GRIP.soft, touch = smooth(1 - q - soft, 1 - q + soft, high) * Math.min(1, q * 5);
  const most = 1 - GRIP.heap + GRIP.heap * clamp01((high - (1 - q)) / 0.45);
  return Math.max(touch * most, (tool === 'pencil' ? GRIP.graphiteFilm : GRIP.waxFilm) * q);
}

interface Bed extends Grip {
  c: Ctx;
  /** Linear colour, summed by how much lies there. */
  col: Float32Array;
  laid: Float32Array;
  bear: Float32Array;
}

/** Adds a touch of the tip to a dot. Going over it again reaches deeper into the hollows and leaves more. */
function touch(b: Bed, k: number, col: readonly number[], laid: number, press: number): void {
  if (press <= 0.004 || laid <= 0) return;
  const had = b.laid[k] * Math.min(1, b.bear[k] * 1.3), now = laid * Math.min(1, press * 1.3), of = now / Math.max(1e-4, now + had * (1 - now));
  for (let q = 0; q < 3; q++) b.col[k * 3 + q] += (col[q] - b.col[k * 3 + q]) * of;
  const lo = Math.min(b.bear[k], press);
  b.laid[k] = Math.max(b.laid[k], laid) + 0.25 * Math.min(b.laid[k], laid) * (1 - Math.max(b.laid[k], laid));
  b.bear[k] = Math.min(1, Math.max(b.bear[k], press) + 0.3 * lo);
}

/** `on`, `prs`: how well the tip covers the dot and how hard, now or when the stroke came by before (where a line runs over itself it takes nothing off what lies there). */
function dots(c: Ctx, f: Foot, fn: (k: number, fk: number, on: number, prs: number) => void): void {
  for (let j = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++) {
      const fk = j * f.w + i;
      if (f.cur[fk] > 0) fn((j + f.y0) * c.w + i + f.x0, fk, Math.max(f.cur[fk], 0.95 * Math.min(1, f.prev[fk])), Math.max(f.prs[fk], 0.76 * Math.min(1, f.prev[fk])));
    }
}

/**
 * A wax stick. Its worn end is round: it bears down in the middle and only grazes at the side, so a line has no outline, it thins out. Grit and
 * facets on it leave lanes that run along the stroke for some millimetres and are gone again.
 */
function wax(b: Bed, st: MarkStroke, path: Sample[], seed: number): void {
  const { c } = b, half = st.widthMm / 2, edge = noise2(seed + 1);
  const f = footprint(c, path, half * 1.12, 0.8, 0.3, (x, y) => [(edge(x * 1.3, y * 1.3) - 0.5) * 0.22, (edge(y * 1.3 + 40, x * 1.3) - 0.5) * 0.22], st.nib, true, true);
  if (!f) return;
  const col = hexLin(st.color), deep = deeper(col), broad = noise2(seed + 2), thin = noise2(seed + 6), slow = noise1(seed + 5);
  const hand = handOf(st, path, seed), rough = hand.rough, own = 0.55 + 0.75 * Math.min(1, rough + 0.2);
  dots(c, f, (k, fk, on, prs) => {
    const s = f.arc[fk], mm = f.across[fk] * half * 1.12;
    const lane = (broad(mm * 2.3 + 20, s / 6.5) - 0.5) * 0.85 + (thin(mm * 5.6 + 60, s / 2.4) - 0.5) * 0.75;
    const dome = Math.pow(on, 0.7), again = Math.min(1, f.prev[fk]);
    const press = prs * (0.12 + 0.98 * dome) + dome * (own * 0.42 * lane + 0.1 * resting(hand, s, st.widthMm * 0.8) + 0.12 * rough * hand.tone(s) + 0.2 * rough * rough * slow(s / 5 + 7))
      + 0.24 * again * dome;
    const p = clamp01(press) * Math.min(1, on * 6);
    const d = clamp01(1.2 * (p - 0.62) + 0.5 * lane);
    touch(b, k, [0, 1, 2].map((q) => col[q] + (deep[q] - col[q]) * d), Math.min(0.96, 0.58 + 0.34 * p + 0.16 * lane), p);
  });
  if (st.clean) return;
  // crumbs that broke off the stick
  const r = mulberry32(seed + 9), count = Math.round(hand.length * 0.05 * (0.4 + 1.2 * rough));
  for (let n = 0; n < count; n++) {
    const q = path[Math.floor(r() * path.length)], d = st.widthMm * (0.42 + 0.4 * r() * r()) * (r() < 0.5 ? -1 : 1);
    const px = (q.x - q.ty * d) * c.pxmm - c.ox, py = (q.y + q.tx * d) * c.pxmm - c.oy, pr = (0.05 + 0.09 * r() * r()) * c.pxmm;
    for (let j = Math.max(0, Math.floor(py - pr - 1)); j <= Math.min(c.h - 1, py + pr + 1); j++)
      for (let i = Math.max(0, Math.floor(px - pr - 1)); i <= Math.min(c.w - 1, px + pr + 1); i++) {
        const cov = 1 - smooth(pr - 0.6, pr + 0.6, Math.hypot(i + 0.5 - px, j + 0.5 - py));
        if (cov > 0) touch(b, j * c.w + i, deep, 0.8 * cov, cov);
      }
  }
}

/** Graphite is grey, however hard one presses: a dark pencil is no darker than that. A coloured one keeps its colour. */
function core(color: string): { col: [number, number, number]; lead: number } {
  const c = hexLin(color), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], far = Math.max(...c) - Math.min(...c);
  const lead = (1 - smooth(0.02, 0.09, far)) * (1 - smooth(0.12, 0.3, y)), grey = [0.115, 0.114, 0.117];
  return { col: [0, 1, 2].map((q) => c[q] + (Math.max(c[q], grey[q]) - c[q]) * lead) as [number, number, number], lead };
}
export const isLead = (color: string): boolean => core(color).lead > 0.5;

/** A pencil: a thin line (half a millimetre and a little more), of the same weight almost to its edge, its point turned now and then to a sharper side. */
function pencil(b: Bed, st: MarkStroke, path: Sample[], seed: number): void {
  const { c } = b, half = Math.max(0.25, Math.min(0.4, st.widthMm * 0.36)), edge = noise2(seed + 1), turn = noise1(seed + 3);
  const lines = path.map((p) => ({ ...p, wide: (0.75 + 0.25 * (p.wide ?? 1)) * (1 + 0.14 * turn(p.s / 9)) }));
  const f = footprint(c, lines, half, 0.75, 0.3, (x, y) => [(edge(x * 3, y * 3) - 0.5) * 0.1, (edge(y * 3 + 9, x * 3) - 0.5) * 0.1], 0, true, true);
  if (!f) return;
  const { col, lead } = core(st.color), deep = lead > 0.5 ? col : deeper(col), streak = noise2(seed + 2), hand = handOf(st, path, seed);
  dots(c, f, (k, fk, on, prs) => {
    const s = f.arc[fk], dome = Math.pow(on, 0.55), lane = streak(f.across[fk] * 2.2 + 11, s / 3.5) - 0.5;
    const p = clamp01(prs * (0.1 + 0.95 * dome) + dome * (0.24 * lane + 0.08 * resting(hand, s, 0.7) + 0.12 * hand.rough * hand.tone(s)) + 0.16 * Math.min(1, f.prev[fk]) * dome) * Math.min(1, on * 5);
    const d = clamp01(p - 0.5);
    touch(b, k, [0, 1, 2].map((q) => col[q] + (deep[q] - col[q]) * d), clamp01(0.31 + 0.42 * p + 0.16 * lane), p);
  });
}

/** Tools whose writing takes hold of its sheet. (Poster paint covers it.) */
export const grips = (tool: MarkTool): tool is Grip['tool'] => tool === 'crayon' || tool === 'pencil';

export function layGrip(w: number, h: number, ox: number, oy: number, pxPerMm: number, strokes: MarkStroke[]): Grip {
  const n = w * h, tool = strokes[0]?.tool as Grip['tool'];
  const b: Bed = {
    tool, c: { w, h, ox, oy, pxmm: pxPerMm } as Ctx,
    rgba: new Uint8ClampedArray(n * 4), press: new Uint8ClampedArray(n),
    col: new Float32Array(n * 3), laid: new Float32Array(n), bear: new Float32Array(n),
  };
  strokes.forEach((st, index) => {
    const path = handStroke(st, index), seed = (st.seed ?? 1) * 977 + index * 53;
    if (path.length) (tool === 'pencil' ? pencil : wax)(b, st, weigh(path, st, seed), seed);
  });
  for (let i = 0; i < n; i++) {
    if (!b.laid[i]) continue;
    for (let q = 0; q < 3; q++) b.rgba[i * 4 + q] = Math.pow(clamp01(b.col[i * 3 + q]), 1 / 2.2) * 255;
    b.rgba[i * 4 + 3] = b.laid[i] * 255;
    b.press[i] = b.bear[i] * 255;
  }
  return { tool, rgba: b.rgba, press: b.press };
}

/** The ink as Standard and 3D paper draw it: what is held by a sheet this rough, this high at each dot. */
export function heldInk(g: Grip, n: number, of: (i: number) => { rough: number; high: number }): Ink {
  const rgba = new Uint8ClampedArray(n * 4), map = new Uint8ClampedArray(n * 4), pencil = g.tool === 'pencil';
  for (let i = 0; i < n; i++) {
    map[i * 4 + 3] = 255;
    if (!g.press[i]) continue;
    const { rough, high } = of(i), on = held(g.tool, g.press[i] / 255, rough, high), a = (g.rgba[i * 4 + 3] / 255) * on;
    if (a < 0.004) continue;
    for (let q = 0; q < 3; q++) rgba[i * 4 + q] = g.rgba[i * 4 + q] * a;
    rgba[i * 4 + 3] = a * 255;
    map[i * 4] = pencil ? 6 * on : 34 * on * (0.5 + 0.5 * high);
    map[i * 4 + 1] = (pencil ? 0.42 : 0.26) * on * g.press[i];
  }
  return { rgba, map, multiply: false, dry: true };
}

/** Writing on one sheet of this paper, lying nowhere in particular (what is shown until the engine knows its sheets, build/settle.ts). */
export function onPaper(g: Grip, w: number, h: number, ox: number, oy: number, pxPerMm: number, paper: PaperType, high: (x: number, y: number) => number): Ink {
  const rough = roughOf(paper.id);
  return heldInk(g, w * h, (i) => ({ rough, high: high((ox + (i % w) + 0.5) / pxPerMm, (oy + Math.floor(i / w) + 0.5) / pxPerMm) }));
}
