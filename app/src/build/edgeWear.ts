/**
 * Print that is rubbed off where a piece of printed paper stands out and is touched (Project.rubbedAs, CUT-247): at its sharp corners, round the holes it got before it was glued down, and as
 * a hairline here and there along its edges. Seen on a photo of a real printed tree on a home-made card: the tip bare white for some tenths of a mm with an uneven rim, from there paler and paler,
 * further along the two edges than into the sheet; two corners in three, no two alike; round a punched hole a pale ring that is missing on a third of the way.
 *
 * It says only HOW MUCH of the paper one sees through the ink, dot by dot, as the folds of a wrinkled sheet do; worn.ts puts both on the picture at once, the stronger of the two, so that nothing
 * is rubbed twice where a fold runs out at a corner. Sizes as they were read off the photo, how many and how strong by eye. Pure; px of the piece's picture, `mm` of one of them.
 */
import { valueNoise2D } from '../geometry/noise';
import type { Ring } from '../geometry/polygon';
import { getPaperType } from '../model/papers';
import { colouredThrough } from '../model/paperSides';
import { handSkill } from '../model/tasks';
import type { PieceLook } from '../model/types';
import { along, cornersOf } from '../three/scene3d/corners';
import { hashSeed, mulberry32 } from '../util/random';

/** A hole: its middle, px, and its rim, mm from there. */
export interface WornHole { x: number; y: number; ring: readonly (readonly [number, number])[]; seed: number }
export interface EdgeWearOptions {
  w: number; h: number; mm: number;
  /** The outline, px of the picture; and how far each dot is from it, px, + inside (BuiltPiece.fields, 4 numbers a dot; no further than `pad`). */
  rings: readonly Ring[]; fields: Float32Array; pad: number;
  /** Where to write it: all 0, w x h or more. Without it a new one: for many pieces at once the fresh memory was the dearest part of it all. */
  into?: Float32Array;
  holes: readonly WornHole[];
  /** wearOf: 0 none, 1 a child's card, handled as usual. */
  much: number;
  seed: number;
  /** How large the speckle of a rubbed place is, mm. */
  speckle: number;
}
/** How much of the paper one sees at each dot, 0..1, and which dots those are. */
export interface EdgeWear { at: Float32Array; dots: number[] }

/** By skill: Daycare, Kindergarten, Weekend crafter, Master (a trace), God-like (nothing). */
const BY_SKILL = [1, 0.9, 0.7, 0.32, 0];
/** Handling of a card as it usually is (Finish.handling), and the most it does. */
const USUAL = 0.25, MOST = 1.3;
/** How worn the edges of a piece are. `skill`: the ladder value of the hand that looked after it. */
export function wearOf(handling: number, skill: number): number {
  const t = Math.min(1, Math.max(0, skill)) * 4, i = Math.min(3, Math.floor(t)), hand = BY_SKILL[i] + (BY_SKILL[i + 1] - BY_SKILL[i]) * (t - i);
  const much = handling > 0.01 ? Math.min(MOST, Math.sqrt(handling / USUAL)) * hand : 0;
  return much < 0.03 ? 0 : Math.round(100 * much) / 100;
}

/** Papers whose face is no print, or whose face does not break so: metal and glitter have looks of their own, felt has no skin. */
export const NO_PRINT: ReadonlySet<string> = new Set(['foil', 'glitter', 'felt', 'greyboard', 'cardboard']);
/** The same of a piece; 0 also where there is no cut print: paper dyed through has nothing on it that could come off, a sticker has a skin over it, and a tear or a burn has a pale or black rim of its own. */
export function edgeWearOf(look: PieceLook, sticker: boolean, handling: number): number {
  const { paper: { type, clearFilm, vinyl }, cut: { tool } } = look;
  return sticker || clearFilm || vinyl !== undefined || tool === 'torn' || tool === 'burned' || NO_PRINT.has(type) || colouredThrough(getPaperType(type), true) ? 0 : wearOf(handling, handSkill(look, 'tidiness'));
}

/** So many of the sharp corners are rubbed; a corner is sharp up to the first angle and blunt from the second, degrees. */
const CORNERS = 0.68, SHARP = 100, BLUNT = 116;
/** At a corner, mm from its tip: bare; paler along an edge; and paler into the sheet, from the edge. */
const BARE_MM = [0.3, 1] as const, ALONG_MM = [3, 8] as const, IN_MM = [1, 3] as const;
/** How much of the paper one sees beside the bare tip. */
const PALE = [0.5, 0.75] as const;
const RING_MM = [0.3, 1] as const, WHOLE = 1 / 3;
const HAIR_MM = [3, 9] as const, HAIR_WIDE_MM = [0.1, 0.2] as const, HAIRS = 1.1;
/** A corner is measured over so much of its edges, mm (less on a small piece): a hand's right angle is round at the very tip, and over 2 mm it was 105 to 120 degrees. */
const ARM_MM = 4, FAINT = 0.004, WANDER_MM = 2;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function edgeWear(o: EdgeWearOptions): EdgeWear | null {
  const { w, h, mm, much, fields } = o;
  if (!(much > 0) || !o.rings.length) return null;
  const at = o.into ?? new Float32Array(w * h), dots: number[] = [], seed = hashSeed(o.seed, 'edge wear') >>> 0, full = Math.min(1, much), grain = 1 / Math.max(0.12, o.speckle);
  const put = (k: number, v: number): void => { if (v < FAINT || !(fields[4 * k] > 0)) return; if (!at[k]) dots.push(k); if (v > at[k]) at[k] = Math.min(1, v); };
  /** Ink holds out in the hollows of the paper: a pale place is a speckle, the finer the less is left. */
  const speckled = (v: number, x: number, y: number): number => v * clamp01(0.55 + 0.9 * v + 0.75 * valueNoise2D(x * grain, y * grain, seed));
  /** Every dot of paper round a place that is no deeper in than `deep`, mm. */
  const box = (x: number, y: number, r: number, deep: number, each: (px: number, py: number, k: number) => void, to: readonly (readonly [number, number])[] = []): void => {
    // (`to`: no further than these places and `r`)
    const R = r / mm, xs = [x, ...to.map((q) => q[0])], ys = [y, ...to.map((q) => q[1])], x0 = Math.max(0, Math.floor(Math.min(...xs) - R)), x1 = Math.min(w - 1, Math.ceil(Math.max(...xs) + R)), y0 = Math.max(0, Math.floor(Math.min(...ys) - R)), y1 = Math.min(h - 1, Math.ceil(Math.max(...ys) + R)), least = deep / mm;
    for (let j = y0; j <= y1; j++) for (let i = x0, k = j * w + x0; i <= x1; i++, k++) { const f = fields[4 * k]; if (f > 0 && f < least) each(i + 0.5, j + 0.5, k); }
  };
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of o.rings) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  const short = Math.min(c - a, d - b) * mm, inMm = o.rings.map((r) => r.map(([x, y]): [number, number] => [x * mm, y * mm]));

  // the sharp corners, each with its two edges
  const arm = Math.min(ARM_MM, 0.22 * short);
  const sharp = cornersOf(inMm).flatMap((q, i) => {
    const r = mulberry32(hashSeed(seed, 'corner', i)), on = along(inMm[q.ring]), p = on(q.s - arm), n = on(q.s + arm), [x, y] = q.at;
    const pl = Math.hypot(p[0] - x, p[1] - y) || 1, nl = Math.hypot(n[0] - x, n[1] - y) || 1, one = [(p[0] - x) / pl, (p[1] - y) / pl], two = [(n[0] - x) / nl, (n[1] - y) / nl];
    const angle = (Math.acos(Math.max(-1, Math.min(1, one[0] * two[0] + one[1] * two[1]))) * 180) / Math.PI;
    return r() < 1 - smooth(SHARP, BLUNT, angle) ? [{ r, x, y, one, two, first: r() }] : [];
  });
  // (so many of them, and not each by its own luck: of four there were often four. A surer hand's sheets have fewer)
  const some = Math.floor(sharp.length * CORNERS * Math.min(1, 1.5 * much) + mulberry32(hashSeed(seed, 'corners'))());
  sharp.sort((m, n) => m.first - n.first).slice(0, some).forEach(({ r, x, y, one, two }) => {
    const pick = ([from, to]: readonly [number, number]): number => from + (to - from) * r(), size = 0.55 + 0.45 * full;
    const bare = much > 0.5 ? Math.min(pick(BARE_MM) * size, 0.1 * short) : 0, far = [Math.min(pick(ALONG_MM) * size, 0.4 * short), Math.min(pick(ALONG_MM) * size, 0.4 * short)];
    const deep = Math.min(pick(IN_MM) * size, 0.25 * short, 0.92 * o.pad * mm), pale = pick(PALE) * Math.min(1, 1.15 * much);
    // (the paper lies between its two edges, which wander a little: a whole square round the tip is mostly card)
    box(x / mm, y / mm, WANDER_MM, Math.max(deep, bare * 1.6), (px, py, k) => {
      const u = px * mm - x, v = py * mm - y, t = Math.hypot(u, v), side = u * one[0] + v * one[1] > u * two[0] + v * two[1] ? 0 : 1, e = fields[4 * k] * mm;
      if (t >= far[side] || (e >= deep && t >= 1.6 * bare)) return;
      let s = e >= deep ? 0 : speckled(pale * (1 - t / far[side]) ** 0.85 * (1 - e / deep), px * mm, py * mm);
      // (the rim of the bare tip goes by the grains it broke at)
      if (t < 1.6 * bare) s = Math.max(s, smooth(-0.08, 0.08, bare * (1 + 0.36 * valueNoise2D(px * mm * 3.1, py * mm * 3.1, seed ^ 0x1f)) - t));
      put(k, s);
    }, [one, two].map((q, i) => [(x + q[0] * far[i]) / mm, (y + q[1] * far[i]) / mm] as const));
  });

  for (const q of o.holes) {
    const r = mulberry32(hashSeed(seed, 'hole', q.seed)), N = 72, rim = new Float32Array(N), waves = [1, 2, 3, 5].map((f) => [f, 2 * Math.PI * r(), 0.5 + r()]), there = new Float32Array(N), wide = new Float32Array(N), turn = 2 * Math.PI * r();
    for (const [u, v] of q.ring) { const k = Math.floor(((Math.atan2(v, u) / (2 * Math.PI) + 1) % 1) * N) % N; rim[k] = Math.max(rim[k], Math.hypot(u, v)); }
    for (let k = 0; k < 2 * N; k++) if (!rim[k % N]) rim[k % N] = rim[(k + N - 1) % N];
    const big = Math.max(...rim);
    if (!(big > 0)) continue;
    for (let k = 0; k < N; k++) { const th = (2 * Math.PI * k) / N; for (const [f, p, s] of waves) there[k] += (s * Math.sin(f * th + p)) / f; wide[k] = RING_MM[0] + (RING_MM[1] - RING_MM[0]) * clamp01(0.5 + 0.42 * Math.sin(2 * th + turn) + 0.25 * Math.sin(5 * th + 2 * turn)); }
    // (it is whole on a third of the way: below what that third is, whatever this hole's waves are)
    const least = [...there].sort((m, n) => m - n)[Math.round(WHOLE * N)], most = (0.55 + 0.25 * r()) * Math.min(1, 1.15 * much), size = Math.min(1, 0.5 + big / 3) * (0.55 + 0.45 * full);
    box(q.x, q.y, big + RING_MM[1], Infinity, (px, py, k) => {
      const u = (px - q.x) * mm, v = (py - q.y) * mm, i = Math.floor(((Math.atan2(v, u) / (2 * Math.PI) + 1) % 1) * N) % N, off = Math.hypot(u, v) - rim[i], width = wide[i] * size;
      if (off < -0.15 || off >= width) return;
      put(k, speckled(most * smooth(least, least + 0.25, there[i]) * (1 - Math.max(0, off) / width) ** 0.8, px * mm, py * mm));
    });
  }

  // a hairline here and there, much fainter
  inMm.forEach((ring, i) => {
    let long = 0;
    ring.forEach(([x, y], k) => { const [u, v] = ring[(k + 1) % ring.length]; long += Math.hypot(u - x, v - y); });
    if (long < 20) return;
    const r = mulberry32(hashSeed(seed, 'hairs', i)), on = along(ring), n = Math.floor((HAIRS * full * long) / 100 + r());
    for (let k = 0; k < n; k++) {
      const s0 = r() * long, l = HAIR_MM[0] + (HAIR_MM[1] - HAIR_MM[0]) * r(), wide = HAIR_WIDE_MM[0] + (HAIR_WIDE_MM[1] - HAIR_WIDE_MM[0]) * r(), most = (0.14 + 0.16 * r()) * full, step = Math.max(mm, 0.15);
      for (let s = 0; s <= l; s += step) { const [x, y] = on(s0 + s), v = most * Math.min(1, (3 * Math.min(s, l - s)) / l + 0.2); box(x / mm, y / mm, wide + 0.7 * mm, wide + 0.5 * mm, (px, py, q) => { const e = fields[4 * q] * mm; if (Math.hypot(px * mm - x, py * mm - y) < wide + step) put(q, v * (1 - 0.6 * clamp01(e / wide))); }); }
    }
  });
  return dots.length ? { at, dots } : null;
}
