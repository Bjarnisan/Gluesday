/**
 * Writing and drawing made from now on (WrittenText.bite, StoredStroke.bite): the pen and the paper are kept apart. `layGrip` says, for every dot, what the tip would leave
 * where it touches (colour and how much) and how hard it bears down there: streaks along the stroke, less at the side of the tip, less where
 * it runs off. It knows nothing of the paper. What then stays is up to the sheet that lies there: `held` leaves the wax, graphite or ink on
 * whatever stands high enough, so the gaps are the hollows one sees and not a pattern of their own. Standard and 3D paper do it here with
 * Standard's bumps (relief.ts, build/settle.ts), a photo in its shader with the bumps of the photo (raytrace/matter/grip.ts, the same numbers).
 */
import type { PaperType } from '../../model/types';
import { mulberry32 } from '../../util/random';
import { intoMap, layDent, takes } from './dent';
import { handStroke, noise1, type Sample } from './hand';
import { PAPER_ROUGH, clamp01, corners, deeper, footprint, handOf, hexLin, noise2, penDepth, resting, smooth, weigh, type Ctx, type Foot, type Ink } from './media';
import type { MarkStroke, MarkTool } from './types';

/** What the tip would leave, before any paper is asked. */
export interface Grip {
  tool: 'crayon' | 'pencil' | 'felt' | 'rub';
  /** RGBA8: the medium's own colour (sRGB, straight), and how much of it lies where it touches (a felt pen, a rub: 255 = twice its full depth). */
  rgba: Uint8ClampedArray;
  /** How hard the tip bears down, 0..255. */
  press: Uint8ClampedArray;
  /** The groove it presses, whatever the sheet (dent.ts layDent), and by which pen. */
  dent?: Uint16Array;
  pen?: MarkTool;
  /** (felt pen) Crayon that lies under it: how hard it was borne down, 0..255. Where the bumps hold that wax, they do not take the ink (inkMix.ts). */
  wax?: Uint8ClampedArray;
}
/** A felt pen's full stroke is this byte of `rgba`'s fourth. */
export const FELT_FULL = 0.5;

/** The numbers both the CPU and the photo's shader go by. */
export const GRIP = {
  /** Share of the sheet the tip reaches at full weight: on glass, and how much less on the roughest paper. */
  wax: [1.5, 0.5],
  graphite: [1.65, 0.5],
  /** (a wet tip is soft and its ink runs down: only the deepest pits stay dry) */
  ink: [1.95, 0.85],
  /** How sharp the edge of a hollow is, in shares of the sheet: wax smears over it a little, graphite only gets fainter. */
  soft: 0.11,
  greySoft: 0.24,
  /** The highest bumps take this much more than those only just touched. */
  heap: 0.36,
  /** What is smeared over the hollows, share of the reach. */
  waxFilm: 0.1,
  graphiteFilm: 0.12,
  inkFilm: 0.2,
  /** Ink that did get there: how much more of it stands in a hollow than on a bump. */
  pooled: 0.3,
  /** Wax repels ink: from so much of it on, entirely from so much on, and what of the ink stays on it all the same. */
  repels: [0.12, 0.6, 0.1],
  /** (A photo, which is looked at closer, has more greys between: raytrace/matter/grip.ts, as dark on average.) Dry colour that a hand or another sheet left (src/marks): share it reaches, how soft it ends, how much more the highest bumps take, and the breath of it over the hollows. */
  rub: [1.5, 0.5],
  rubSoft: 0.46,
  rubHeap: 0.5,
  rubFilm: 0.42,
} as const;

/** How rough a sheet is to a pen: 0 glass, 1 watercolour paper. */
export const roughOf = (paper: string): number => PAPER_ROUGH[paper] ?? 0.5;

/** Share of the sheet's surface the tip touches. */
export function reachOf(tool: Grip['tool'], press: number, rough: number): number {
  const [glass, less] = tool === 'pencil' ? GRIP.graphite : tool === 'felt' ? GRIP.ink : tool === 'rub' ? GRIP.rub : GRIP.wax;
  return clamp01(press * (glass - less * Math.min(1.3, rough)));
}
/** How much stays on a bump that stands this high (0..1, relief.ts), of what a full touch leaves. */
export function held(tool: Grip['tool'], press: number, rough: number, high: number): number {
  const q = reachOf(tool, press, rough);
  if (q <= 0) return 0;
  if (tool === 'rub') {
    // (where little is left, it is a few bumps that have all of it, not all of them a little)
    const soft = GRIP.rubSoft * Math.min(1, 0.15 + 1.6 * q);
    return Math.max(smooth(1 - q - soft, 1 - q + soft, high) * Math.min(1, q * 8) * (1 - GRIP.rubHeap + GRIP.rubHeap * clamp01((high - (1 - q)) / Math.min(0.45, 0.8 * q))), GRIP.rubFilm * q);
  }
  const soft = tool === 'pencil' ? GRIP.greySoft : GRIP.soft, touch = smooth(1 - q - soft, 1 - q + soft, high) * Math.min(1, q * 5);
  if (tool === 'felt') return Math.max(touch * (1 + GRIP.pooled * rough * (0.5 - high)), GRIP.inkFilm * q);
  const most = 1 - GRIP.heap + GRIP.heap * clamp01((high - (1 - q)) / 0.45);
  return Math.max(touch * most, (tool === 'pencil' ? GRIP.graphiteFilm : GRIP.waxFilm) * q);
}

/** How much of a felt pen's ink stays where a bump holds this much of the wax under it. */
export const onWaxStays = (wax: number): number => 1 - (1 - GRIP.repels[2]) * smooth(GRIP.repels[0], GRIP.repels[1], wax);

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
  // (writing has the point of its pencil; in a drawing the width is picked)
  const { c } = b, half = st.bite ? Math.max(0.25, st.widthMm * 0.5 + 0.06) : Math.max(0.25, Math.min(0.4, st.widthMm * 0.36)), edge = noise2(seed + 1), turn = noise1(seed + 3);
  const lines = path.map((p) => ({ ...p, wide: (0.75 + 0.25 * (p.wide ?? 1)) * (1 + 0.14 * turn(p.s / 9)) }));
  const f = footprint(c, lines, half, 0.75, 0.3, (x, y) => [(edge(x * 3, y * 3) - 0.5) * 0.1, (edge(y * 3 + 9, x * 3) - 0.5) * 0.1], 0, true, true);
  if (!f) return;
  const { col, lead } = core(st.color), deep = lead > 0.5 ? col : deeper(col), streak = noise2(seed + 2), hand = handOf(st, path, seed);
  dots(c, f, (k, fk, on, prs) => {
    const s = f.arc[fk], dome = Math.pow(on, 0.55), lane = streak(f.across[fk] * 2.2 + 11, s / 3.5) - 0.5;
    const p = clamp01(prs * (0.1 + 0.95 * dome) + dome * (0.24 * lane + 0.08 * resting(hand, s, 0.7) + 0.12 * hand.rough * hand.tone(s)) + 0.16 * Math.min(1, f.prev[fk]) * dome) * Math.min(1, on * 5);
    const d = clamp01(p - 0.5);
    touch(b, k, [0, 1, 2].map((q) => col[q] + (deep[q] - col[q]) * d), clamp01((st.bite ? (lead > 0.5 ? 0.36 : 0.5) : 0.31) + 0.42 * p + 0.16 * lane), p);
  });
}

/** What a line that comes by drinks up less where the paper is wet already. */
function soak(b: Bed, k: number, col: readonly number[], d: number, press: number, takes: number): void {
  if (d <= 0.003) return;
  const had = b.laid[k], more = d * (1 - takes * Math.min(1, had)), of = more / (had + more);
  for (let q = 0; q < 3; q++) b.col[k * 3 + q] += (col[q] - b.col[k * 3 + q]) * of;
  b.laid[k] = Math.min(1 / FELT_FULL, had + more);
  b.bear[k] = Math.min(1, Math.max(b.bear[k], press) + 0.25 * Math.min(b.bear[k], press));
}
const near = (x: number, y: number, p: Sample, r: number): number => 1 - smooth(r * 0.35, r, Math.hypot(x - p.x, y - p.y));

/**
 * A felt pen: a wet tip of fibres. The ink stands deepest where the tip rested, at the end most of all, where it turned and where two lines cross;
 * a quick line is paler, with a dry lane in it now and then. In soft paper it creeps a hair's breadth along the fibres.
 */
function felt(b: Bed, st: MarkStroke, path: Sample[], seed: number, drinks: number): void {
  const { c } = b, clean = !!st.clean, wick = noise2(seed + 1), fibre = noise2(seed + 3), blot = noise2(seed + 6), lanes = noise1(seed + 4), dry = noise2(seed + 9), r = mulberry32(seed + 11);
  const soft = clean ? 0.12 : 0.16 + 0.3 * drinks, half = st.widthMm / 2 + (clean ? 0 : 0.1 * drinks);
  const f = footprint(c, path, half, soft, 0.16, clean ? null : (x, y) => [(wick(x * 1.4, y * 1.4) - 0.5) * 0.14, (wick(y * 1.4 + 60, x * 1.4) - 0.5) * 0.14], st.nib, true, true);
  if (!f) return;
  // (the darkest dyes let a little light back all the same: a line of black felt pen is not of one black)
  const col = hexLin(st.color).map((v) => Math.max(0.022, v)), dark = penDepth(st.color), first = path[0], last = path[path.length - 1], turns = clean ? [] : corners(path);
  const start = clean ? 0.05 : 0.1 + 0.2 * r(), stop = clean ? 0.1 : 0.24 + 0.24 * r(), load = clean ? 1 : 0.92 + 0.16 * r(), wide = st.widthMm * 0.85;
  dots(c, f, (k, fk, on, prs) => {
    const x = ((k % c.w) + c.ox) / c.pxmm, y = (Math.floor(k / c.w) + c.oy) / c.pxmm, s = f.arc[fk], mm = f.across[fk] * half;
    // where the tip only half touched, single fibres decide how far the ink runs
    const thread = 0.55 * fibre(x * 4.2, y * 9) + 0.45 * fibre(y * 4.6 + 30, x * 10), edge = on * (1 - on);
    const cur = clean ? on : clamp01(on + 2.6 * edge * (thread - 0.5) * (0.35 + drinks));
    let d = 0.5 + 0.5 * prs + start * near(x, y, first, wide) + stop * near(x, y, last, wide);
    for (const p of turns) d += 0.16 * near(x, y, p, wide);
    d += 0.05 * smooth(0.6, 0.95, Math.abs(f.across[fk])) + 0.05 * lanes(s / 5 + 3) + (clean ? 0.02 : 0.05) * lanes(mm * 4 + 20 + s / 9);
    d *= 1 + (clean ? 0.3 : 1) * drinks * (0.34 * (blot(x * 0.8 + 40, y * 0.8) - 0.5) + 0.36 * (blot(x * 2.6, y * 2.6 + 9) - 0.5) + 0.3 * (thread - 0.5));
    // it ran on fast: the side of the tip hardly touches
    const lane = clean ? 0 : (1 - Math.min(1, f.prev[fk])) * smooth(0.58, 0.8, dry(s / 3.2, mm * 3.4 + 7)) * smooth(0.95, 0.5, prs);
    d *= load * cur * (1 - 0.45 * lane);
    const under = Math.min(1, f.prev[fk]);
    d *= 1 + (clean ? 0.1 : 0.42) * (1 - 0.45 * dark) * Math.min(st.bite ? f.cur[fk] : on, under);
    soak(b, k, col, d, clamp01((0.42 + 0.6 * prs) * (0.55 + 0.5 * on) - 0.3 * lane) * Math.min(1, on * 6), 0.42 + 0.18 * dark);
  });
}

/**
 * A ballpoint: a steel ball rolls thick paste into the paper. A thin line of even width, darker along its sides than in its middle, that skips a
 * moment where the ball slips, starts now and then with a blob the ball had gathered, and drops a little one after a turn.
 */
function ballpoint(b: Bed, st: MarkStroke, path: Sample[], seed: number): void {
  const { c } = b, clean = !!st.clean, half = Math.max(0.17, st.widthMm / 2), r = mulberry32(seed + 11), slip = noise1(seed + 2), tone = noise1(seed + 3), grain = noise2(seed + 4);
  const f = footprint(c, path.map((p) => ({ ...p, wide: 1 })), half, 0.45, 0.22, null, 0, true, true);
  if (!f) return;
  const col = hexLin(st.color).map((v) => Math.max(0.03, v)), first = path[0], blobs: [Sample, number, number][] = [];
  const blob = (p: Sample, size: number): void => { const a = r() * 6.28; blobs.push([{ ...p, x: p.x + 0.4 * half * Math.cos(a), y: p.y + 0.4 * half * Math.sin(a) }, half * size, 0.7 + 0.5 * r()]); };
  if (!clean && r() < 0.09) blob(first, 1.2 + 0.6 * r());
  if (!clean) for (const p of corners(path)) if (r() < 0.03) blob(p, 1.1 + 0.4 * r());
  dots(c, f, (k, fk, on, prs) => {
    const x = ((k % c.w) + c.ox) / c.pxmm, y = (Math.floor(k / c.w) + c.oy) / c.pxmm, s = f.arc[fk], u = Math.abs(f.across[fk]);
    // (the ball needs a moment to roll at the start of a line)
    const skip = clean ? 0 : 0.75 * smooth(0.55, 0.85, slip(s / 2.3)) + 0.5 * smooth(0.35, 0, s) * smooth(0, 0.6, slip(7.5));
    const d = (0.42 + 0.62 * prs) * (0.8 + 0.24 * smooth(0.1, 0.7, u) + 0.12 * tone(s / 6) + 0.24 * (grain(x * 7, y * 7) - 0.5)) * Math.pow(on, 0.8) * (1 - 0.6 * skip);
    soak(b, k, col, d, clamp01((0.36 + 0.62 * prs) * (0.6 + 0.4 * on) - 0.35 * skip) * Math.min(1, on * 5), 0.35);
  });
  for (const [p, size, deep] of blobs) {
    const px = p.x * c.pxmm - c.ox, py = p.y * c.pxmm - c.oy, pr = size * c.pxmm;
    for (let j = Math.max(0, Math.floor(py - pr - 1)); j <= Math.min(c.h - 1, py + pr + 1); j++)
      for (let i = Math.max(0, Math.floor(px - pr - 1)); i <= Math.min(c.w - 1, px + pr + 1); i++) {
        const cov = 1 - smooth(pr - 0.9, pr + 0.7, Math.hypot(i + 0.5 - px, j + 0.5 - py));
        if (cov > 0) soak(b, j * c.w + i, col, deep * cov, cov, 0.2);
      }
  }
}

/** Tools whose writing takes hold of its sheet. (Poster paint covers it.) */
export const grips = (tool: MarkTool): boolean => tool !== 'poster';

export function layGrip(w: number, h: number, ox: number, oy: number, pxPerMm: number, strokes: MarkStroke[], paper: PaperType): Grip {
  const n = w * h, pen = strokes[0]?.tool, tool: Grip['tool'] = pen === 'crayon' || pen === 'pencil' ? pen : 'felt';
  const b: Bed = {
    tool, c: { w, h, ox, oy, pxmm: pxPerMm } as Ctx,
    rgba: new Uint8ClampedArray(n * 4), press: new Uint8ClampedArray(n),
    col: new Float32Array(n * 3), laid: new Float32Array(n), bear: new Float32Array(n),
  };
  const paths = strokes.map(handStroke);
  strokes.forEach((st, index) => {
    const path = paths[index], seed = (st.seed ?? 1) * 977 + index * 53;
    if (!path.length) return;
    if (pen === 'felt') felt(b, st, path, seed, paper.inkAbsorption);
    else if (pen === 'ballpoint') ballpoint(b, st, path, seed);
    else (pen === 'pencil' ? pencil : wax)(b, st, weigh(path, st, seed), seed);
  });
  for (let i = 0; i < n; i++) {
    if (!b.laid[i]) continue;
    for (let q = 0; q < 3; q++) b.rgba[i * 4 + q] = Math.pow(clamp01(b.col[i * 3 + q]), 1 / 2.2) * 255;
    b.rgba[i * 4 + 3] = b.laid[i] * (tool === 'felt' ? FELT_FULL : 1) * 255;
    b.press[i] = b.bear[i] * 255;
  }
  const dent = layDent(w, h, ox, oy, pxPerMm, paper, strokes, paths);
  return { tool, rgba: b.rgba, press: b.press, ...(dent ? { dent, pen } : {}) };
}

/** The ink as Standard and 3D paper draw it: what is held by a sheet this rough, this high at each dot. `presses`: what that sheet takes of the pen's dent. */
export function heldInk(g: Grip, n: number, of: (i: number) => { rough: number; high: number }, presses?: number | ((i: number) => number)): Ink {
  const rgba = new Uint8ClampedArray(n * 4), map = new Uint8ClampedArray(n * 4), pencil = g.tool === 'pencil', { dent } = g;
  if (dent && presses !== undefined) intoMap(map, dent, presses);
  const dented: { dent?: true } = dent && presses !== undefined ? { dent: true } : {};
  if (g.tool === 'felt') {
    // (it filters the light: what it lets through, as media.ts renderInk gives it)
    rgba.fill(255);
    for (let i = 0; i < n; i++) {
      if (!dented.dent) map[i * 4 + 3] = 255;
      rgba[i * 4 + 3] = 0;
      if (!g.press[i]) continue;
      const { rough, high } = of(i), d = (g.rgba[i * 4 + 3] / 255 / FELT_FULL) * held('felt', g.press[i] / 255, rough, high) * (g.wax?.[i] ? onWaxStays(held('crayon', g.wax[i] / 255, rough, high)) : 1);
      for (let q = 0; q < 3; q++) rgba[i * 4 + q] = 255 * Math.pow(g.rgba[i * 4 + q] / 255, d);
      rgba[i * 4 + 3] = 255 - Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    }
    return { rgba, map, multiply: true, ...dented };
  }
  for (let i = 0; i < n; i++) {
    if (!dented.dent) map[i * 4 + 3] = 255;
    if (!g.press[i]) continue;
    const { rough, high } = of(i), on = held(g.tool, g.press[i] / 255, rough, high), a = (g.rgba[i * 4 + 3] / 255) * on;
    if (a < 0.004) continue;
    for (let q = 0; q < 3; q++) rgba[i * 4 + q] = g.rgba[i * 4 + q] * a;
    rgba[i * 4 + 3] = a * 255;
    map[i * 4] = pencil ? 6 * on : 34 * on * (0.5 + 0.5 * high);
    map[i * 4 + 1] = (pencil ? 0.42 : 0.26) * on * g.press[i];
  }
  return { rgba, map, multiply: false, dry: true, ...dented };
}

/** Writing on one sheet of this paper, lying nowhere in particular (what is shown until the engine knows its sheets, build/settle.ts). */
export function onPaper(g: Grip, w: number, h: number, ox: number, oy: number, pxPerMm: number, paper: PaperType, high: (x: number, y: number) => number): Ink {
  const rough = roughOf(paper.id), press = g.dent ? takes(g.pen!, paper.id) : 0;
  return heldInk(g, w * h, (i) => ({ rough, high: high((ox + (i % w) + 0.5) / pxPerMm, (oy + Math.floor(i / w) + 0.5) / pxPerMm) }), g.dent && press);
}
