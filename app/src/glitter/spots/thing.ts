/**
 * A thing pointed at in the photo (GLU-NEW-4): its outline and the light and shade on it, kept as a patch (patch.ts) in the
 * same record as the bright spots, and how a hand of each skill lays glitter on that shape. Pure and DOM-free.
 */
import { lin, nearestInk, oklab } from './colour';
import { decodeLevels, encodeLevels } from './patch';
import type { SpotMark } from './record';

/** Cells along a thing's longer side. */
export const THING_CELLS = 180;

/**
 * `rgba`: the thing's box of the photo drawn w x h; `cover`: how much of each of those cells the outline covers, 0..255.
 * `box`: photo px. Null when the outline is empty.
 */
export function thingMark(rgba: Uint8Array | Uint8ClampedArray, cover: Uint8Array, w: number, h: number, box: readonly [number, number, number, number]): SpotMark | null {
  const s = Math.max(box[2] - box[0], box[3] - box[1]) / Math.max(w, h);
  const light: number[] = [];
  const sum = [0, 0, 0];
  let n = 0, mx = 0, my = 0;
  const v = (i: number): number => Math.max(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]) * 0.6 + 0.4 * (0.21 * rgba[4 * i] + 0.72 * rgba[4 * i + 1] + 0.07 * rgba[4 * i + 2]);
  for (let i = 0; i < w * h; i++) {
    if (cover[i] < 128) continue;
    light.push(v(i));
    mx += i % w;
    my += Math.floor(i / w);
    for (let c = 0; c < 3; c++) sum[c] += lin(rgba[4 * i + c]);
    n++;
  }
  if (!n) return null;
  mx /= n;
  my /= n;
  light.sort((a, b) => a - b);
  const bright = Math.max(30, light[Math.floor(n * 0.75)]);
  // (smoothed a little: the shade of the thing, not the grain of the photo)
  const levels = new Uint8Array(w * h);
  let cx = 0, cy = 0, near = Infinity;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (cover[i] < 128) continue;
      let t = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && cover[ny * w + nx] >= 128) (t += v(ny * w + nx)), k++;
        }
      const q = t / k / bright;
      levels[i] = q > 0.68 ? 3 : q > 0.4 ? 2 : 1;
      const d = Math.hypot(x - mx, y - my);
      if (d < near) (near = d), (cx = x), (cy = y);
    }
  return {
    // the middle, moved onto the thing where its middle is a hole
    x: box[0] + (cx + 0.5) * s,
    y: box[1] + (cy + 0.5) * s,
    r: Math.max(1, Math.sqrt(n / Math.PI) * s),
    ink: inkOfSum(sum, n),
    t: true,
    p: { x: box[0], y: box[1], s, w, h, d: encodeLevels(levels) },
  };
}

/** The glitter most like a thing's own colour, from its summed linear RGB. */
function inkOfSum(sum: number[], n: number): string {
  const top = Math.max(sum[0], sum[1], sum[2], 1e-6);
  const [, a, b] = oklab((sum[0] / top) * 0.9, (sum[1] / top) * 0.9, (sum[2] / top) * 0.9);
  const [L, a2, b2] = oklab(sum[0] / n, sum[1] / n, sum[2] / n);
  // a dark thing keeps its hue, a grey or white one is silver or snow
  if (Math.hypot(a2, b2) < 0.04) return L > 0.82 ? 'snow' : 'silver';
  return nearestInk(oklab((sum[0] / top) * 0.9, (sum[1] / top) * 0.9, (sum[2] / top) * 0.9)[0], a, b);
}

/** How much of the thing's outline is at this place of the photo (0..1, smooth between cells) and how light it is there. */
export function thingAt(mark: SpotMark): (x: number, y: number) => { in: number; level: number } {
  const p = mark.p!;
  const levels = decodeLevels(p.d, p.w * p.h);
  const at = (u: number, v: number): number => (u < 0 || v < 0 || u >= p.w || v >= p.h ? 0 : levels[v * p.w + u]);
  return (x, y) => {
    const u = (x - p.x) / p.s - 0.5, v = (y - p.y) / p.s - 0.5;
    const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
    let inside = 0, level = 0;
    for (const [dx, dy, q] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]] as const) {
      const l = at(iu + dx, iv + dy);
      if (!l) continue;
      inside += q;
      level += q * l;
    }
    return { in: inside, level: inside ? level / inside : 0 };
  };
}

/** Is this place of the photo on the thing? (a click there takes it off again) */
export function onThing(mark: SpotMark, x: number, y: number): boolean {
  return !!mark.p && thingAt(mark)(x, y).in >= 0.5;
}

/**
 * The five hands, Daycare to God-like: how far beside the thing the glitter is laid and how much its edge wavers (mm), how
 * full it is, and how many grains are spilled round it.
 */
export const THING_HANDS = [
  { slip: 1.5, wave: 1.7, fill: 0.8, spill: 0.07, shade: [0.75, 0.82, 0.86] },
  { slip: 0.9, wave: 1.05, fill: 0.85, spill: 0.025, shade: [0.72, 0.84, 0.9] },
  { slip: 0.4, wave: 0.5, fill: 0.9, spill: 0.006, shade: [0.68, 0.84, 0.94] },
  { slip: 0.08, wave: 0.12, fill: 1, spill: 0.001, shade: [0.66, 0.86, 0.96] },
  { slip: 0, wave: 0, fill: 1, spill: 0, shade: [0.66, 0.87, 0.98] },
] as const;

export const handOf = (skill: number): (typeof THING_HANDS)[number] => THING_HANDS[Math.min(4, Math.max(0, Math.round(skill * 4)))];
