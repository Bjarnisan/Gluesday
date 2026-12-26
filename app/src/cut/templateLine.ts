/**
 * The pencil line round the template (pieces made from now on: drawV 5, PaperParams.template).
 *
 * A child draws round a shape and then cuts it out, so the line is where the SHAPE was, not where the scissors went: a hand that
 * cuts outside the line leaves it on the piece, a little way in; where it cuts inside, the line went off with the offcut. It is
 * therefore drawn along the outline the hand was following and printed on the paper before anything is cut. (Pieces made before
 * have it drawn by the renderer at a set distance from the cut edge, so it turns every corner of every notch.)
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
  // graphite catches on the tops of the tooth: broken and grainy, never a solid stroke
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
