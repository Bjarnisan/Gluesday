/**
 * The pencil line round the template (pieces made from now on: drawV 5, PaperParams.template).
 *
 * A child draws round a shape and then cuts it out, so the line is where the SHAPE was, not where the scissors went: a hand that
 * cuts outside the line leaves it on the piece, a little way in; where it cuts inside, the line went off with the offcut. It is
 * therefore drawn along the outline the hand was following and printed on the paper before anything is cut. (Pieces made before
 * have it drawn by the renderer at a set distance from the cut edge, so it turns every corner of every notch.)
 *
 * On a card with the mark tracedAs only short remains of it are left, where they touch the cut (paintRemains below).
 *
 * Who draws one, and how often: as the renderer's own line (render/imperfections.ts): coloured shapes and letters, hands below
 * Weekend crafter.
 */
import type { Ring } from '../geometry/polygon';
import { beyondHumanScale, ladderToResearch } from '../model/skill';
import { hashSeed, Rng } from '../util/random';

/** How often the youngest draw one (at a card's usual handling, as the renderer's line has it). */
const OFTEN = 0.4;
/** Graphite on paper. */
const LEAD = [88, 86, 92] as const;
const WIDE_MM = 0.32;
/** How far a small hand's pencil strays off the template's edge (mm), and how long it draws before it is lifted and set down again. */
const STRAY_MM = 0.6;
const STROKE_MM = 36;
const AGAIN_MM = 0.55;

/** Whether the maker of this piece drew round it. `pieceKey`: `${seed}:${key}` of the piece. */
export function drewRound({ skill }: { skill: number }, pieceKey: number): boolean {
  const k = ladderToResearch(skill);
  return beyondHumanScale(skill) > 0 && k < 0.5 && new Rng(hashSeed(pieceKey, 'template-line')).float() < (1 - k / 0.5) * OFTEN;
}

/** Smooth noise -1..1 along a line, one knot per `every` mm. */
function along(seed: number, every: number): (mm: number) => number {
  const knot = (i: number) => (hashSeed(seed, i) / 4294967296) * 2 - 1;
  return (s) => {
    const t = s / every, i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
    return knot(i) * (1 - u) + knot(i + 1) * u;
  };
}

/** Draws the line along `outline` into `rgba` (w x h, its corner at ox, oy of the outline's px). */
export function paintTemplateLine(rgba: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, outline: readonly Ring[], seed: number): void {
  const mm = pxPerMm, half = (WIDE_MM / 2) * mm, reach = half + 1;
  const cover = new Float32Array(w * h);
  outline.forEach((ring, r) => {
    if (ring.length < 3) return;
    const stray = along(hashSeed(seed, 'stray', r), 7), shake = along(hashSeed(seed, 'shake', r), 1.6), press = along(hashSeed(seed, 'press', r), 11);
    const lifted = (hashSeed(seed, 'lift', r) / 4294967296) * STROKE_MM;
    let s = 0, stroke = -1, again = 0, last: [number, number] | null = null;
    for (let i = 0; i <= ring.length; i++) {
      const a = ring[i % ring.length], b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (!(len > 0)) continue;
      const nx = dy / len, ny = -dx / len, steps = Math.max(1, Math.ceil(len / (0.6 * mm)));
      for (let k = 0; k < steps; k++) {
        const f = k / steps, at = s + (f * len) / mm;
        // (set down again it is a little to one side of where it left off)
        const now = Math.floor((at + lifted) / STROKE_MM);
        if (now !== stroke) {
          stroke = now;
          again = ((hashSeed(seed, 'again', r, now) / 4294967296) * 2 - 1) * AGAIN_MM;
          last = null;
        }
        const off = (stray(at) * STRAY_MM + shake(at) * 0.13 + again) * mm;
        const p: [number, number] = [a[0] + dx * f + nx * off - ox, a[1] + dy * f + ny * off - oy];
        if (last) segment(cover, w, h, last, p, half, reach, 0.68 + 0.32 * press(at));
        last = p;
      }
      s += len / mm;
    }
  });
  graphite(cover, rgba, w, h, ox, oy, mm, seed);
}

/** Graphite catches on the tops of the tooth: broken and grainy, never a solid stroke. */
function graphite(cover: Float32Array, rgba: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, mm: number, seed: number): void {
  const grain = hashSeed(seed, 'grain') | 0, cell = Math.max(1, 0.12 * mm);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = cover[y * w + x];
      if (!(c > 0)) continue;
      const gx = Math.floor((x + ox) / cell), gy = Math.floor((y + oy) / cell);
      const n = (Math.imul(Math.imul(gx, 374761393) ^ Math.imul(gy, 668265263) ^ grain, 1274126177) >>> 0) / 4294967296;
      const alpha = 0.6 * c * (0.35 + 0.65 * n), j = (y * w + x) * 4;
      for (let q = 0; q < 3; q++) rgba[j + q] += (LEAD[q] - rgba[j + q]) * alpha;
    }
}

/*
 * What is left of the pencil line on a card with the mark tracedAs (CUT-239): the scissors took nearly all of it off with the
 * offcut. Here and there a short piece of it comes onto the paper out of the cut at a small angle, and goes off it again or
 * dies away. Never a second outline beside the edge.
 */

/** How likely a large piece keeps any of it, by the ladder value: more from unsure hands, none from the best. */
const ANY: readonly (readonly [number, number])[] = [[0, 0.7], [0.25, 0.55], [0.5, 0.3], [0.75, 0.12], [0.99, 0]];
/** A piece with less edge than this (mm) hardly ever keeps any, one with this much more as often as large ones do. */
const SMALL_MM = 60, LARGE_MM = 200;
/** How far outside the cut it begins (mm): off the paper, so it runs into the edge. */
const OFF_MM = 0.35;

export interface Remain {
  /** Where it begins along the outline and how long it is, mm. */
  at: number;
  long: number;
  /** How far in from the cut it gets, mm. */
  deep: number;
  /** It comes out of the cut again (else it dies away on the paper). */
  back: boolean;
  /** The hand went along the outline the other way. */
  turned: boolean;
}

/** The pieces of line left on a piece whose edge is `perimeterMm` long. */
export function remainsOf({ skill }: { skill: number }, perimeterMm: number, pieceKey: number): Remain[] {
  const s = Math.min(0.99, Math.max(0, skill)), k = Math.max(1, ANY.findIndex(([x]) => x >= s));
  const [x0, a] = ANY[k - 1], [x1, b] = ANY[k], often = beyondHumanScale(skill) > 0 ? a + ((b - a) * (s - x0)) / (x1 - x0) : 0;
  const r = new Rng(hashSeed(pieceKey, 'remains'));
  const size = Math.min(1, Math.max(0.12, (perimeterMm - SMALL_MM) / (LARGE_MM - SMALL_MM)));
  if (!(r.float() < often * size)) return [];
  const unsure = Math.max(0, 0.75 - s), n = 1 + (r.float() < unsure && perimeterMm > LARGE_MM ? 1 : 0) + (r.float() < unsure - 0.25 && perimeterMm > LARGE_MM ? 1 : 0);
  return Array.from({ length: n }, (_, i) => {
    const deep = 0.15 + (0.35 + 0.6 * unsure) * r.float(), back = r.float() < 0.5;
    // (no longer than lets it meet the edge at some 6 degrees or more: flatter, and it runs beside it)
    const long = Math.min(0.2 * perimeterMm, Math.min(3 + 8 * r.float() ** 2, (deep + OFF_MM) * (back ? 18 : 9)));
    return { at: ((i + 0.15 + 0.7 * r.float()) / n) * perimeterMm, long, deep, back, turned: r.float() < 0.5 };
  });
}

/** Its way in from the cut (mm, below 0: off the paper) and how hard it pressed (0..1), at t 0..1 along it. */
export function remainAt(q: Remain, t: number): { in: number; press: number } {
  const d = -OFF_MM + (q.deep + OFF_MM) * (q.back ? Math.sin(Math.PI * t) : t);
  return { in: d, press: Math.sin(Math.PI * Math.min(1, 0.08 + (q.back ? 0.84 : 0.92) * t)) ** 0.7 };
}

/** Draws what is left of the line along the edge of the cut piece (`rings`, piece px; the first is its outline). */
export function paintRemains(rgba: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, rings: readonly Ring[], skill: number, seed: number): void {
  const mm = pxPerMm;
  let ring: Ring | undefined, area = 0;
  for (const c of rings) {
    let a = 0;
    for (let i = 0; i < c.length; i++) a += c[i][0] * c[(i + 1) % c.length][1] - c[(i + 1) % c.length][0] * c[i][1];
    if (Math.abs(a) > Math.abs(area)) (area = a), (ring = c);
  }
  if (!ring || ring.length < 3) return;
  const upTo = [0];
  for (let i = 0; i < ring.length; i++) upTo.push(upTo[i] + Math.hypot(ring[(i + 1) % ring.length][0] - ring[i][0], ring[(i + 1) % ring.length][1] - ring[i][1]) / mm);
  const all = upTo[ring.length];
  if (!(all > 0)) return;
  const point = (s: number): [number, number] => {
    const u = ((s % all) + all) % all;
    let lo = 0, hi = ring!.length;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (upTo[m] <= u) lo = m; else hi = m; }
    const a = ring![lo], b = ring![(lo + 1) % ring!.length], f = (u - upTo[lo]) / Math.max(1e-9, upTo[lo + 1] - upTo[lo]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  const found = remainsOf({ skill }, all, seed);
  if (!found.length) return;
  const cover = new Float32Array(w * h), side = area > 0 ? 1 : -1;
  found.forEach((q, i) => {
    const hand = along(hashSeed(seed, 'hand', i), 1.7), shake = along(hashSeed(seed, 'shake', i), 1.1);
    const steps = Math.max(8, Math.ceil(q.long / 0.3));
    let last: [number, number] | null = null;
    for (let k = 0; k <= steps; k++) {
      const t = q.turned ? 1 - k / steps : k / steps, s = q.at + (k / steps) * q.long, { in: d, press } = remainAt(q, t);
      // (the way of the edge over a millimetre or two: a pencil does not follow each tooth of a cut)
      const a = point(s - 1), b = point(s + 1), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, c = point(s);
      const far = (d + 0.07 * shake(s)) * mm * side;
      const p: [number, number] = [c[0] - ((b[1] - a[1]) / len) * far - ox, c[1] + ((b[0] - a[0]) / len) * far - oy];
      const hard = press * (0.75 + 0.25 * hand(s)), half = (0.06 + 0.1 * hard) * mm;
      if (last) segment(cover, w, h, last, p, half, half + 1, Math.min(1, 0.35 + 0.75 * hard) * Math.min(1, 4 * press));
      last = p;
    }
  });
  graphite(cover, rgba, w, h, ox, oy, mm, seed);
}

/** Coverage of one short stretch of the line; the strongest stretch wins, so joints do not darken. */
function segment(cover: Float32Array, w: number, h: number, a: [number, number], b: [number, number], half: number, reach: number, strength: number): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - reach)), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0]) + reach));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - reach)), y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1]) + reach));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const t = l > 0 ? Math.max(0, Math.min(1, ((x + 0.5 - a[0]) * dx + (y + 0.5 - a[1]) * dy) / l)) : 0;
      const d = Math.hypot(a[0] + t * dx - x - 0.5, a[1] + t * dy - y - 0.5);
      const c = Math.max(0, Math.min(1, half + 0.5 - d)) * strength;
      if (c > cover[y * w + x]) cover[y * w + x] = c;
    }
}
