/**
 * A sheet that was crumpled and smoothed out again (paper.wrinkle), traced live and in a photo. One large sheet out of the same calculation that crumples
 * a card (src/crumple), worked out beforehand (scripts/smoothed-sheet.mjs); every sheet is a piece of it, cut at a place of its own, turned its own
 * way. So nothing repeats, and its folds run as folds do. Only its light and shade: the sheet itself stays flat, and so does its edge.
 */
import { MOMENT_RANGE, SLOPE_RANGE } from '../three/material/noise';
import { mulberry32 } from '../util/random';
import url from './smoothed.png?url';

/** How steep that sheet is where it lies, on average (RMS, mm per mm). */
export const SMOOTHED_SLOPE = 0.2120;
/** Its side, mm, and the smallest it is made: a small piece was a small ball, with small facets. */
const SIDE_MM = 300, LEAST_MM = 120, ROOM = 1.35;
const PX = 1024;

/**
 * Of a material. slope: how steep; torn: how much of the cracks shows; at: place on the large sheet (0..1, for the middle of the table), which way it is
 * turned (bits: x and y changed, x mirrored, y mirrored), 1 / mm.
 */
export interface Smoothed { slope: number; torn: number; at: readonly [number, number, number, number] }
/** `much`: paper.wrinkle. `box`: x0, y0, x1, y1 of the sheet, y up. Handled only a little, paper is bent but not broken. */
export function smoothedOf(much: number | undefined, [x0, y0, x1, y1]: readonly [number, number, number, number], seed: number): Smoothed | undefined {
  if (!much || much < 0.005) return undefined;
  const w = Math.min(1, much), r = mulberry32((seed ^ 0x5c1f) >>> 0), turn = Math.floor(8 * r()), long = Math.max(x1 - x0, y1 - y0);
  const side = Math.max(long, Math.min(SIDE_MM, Math.max(LEAST_MM, ROOM * long)));
  const [w2, h2] = turn & 1 ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0], [a, b] = turned(turn, (x0 + x1) / 2, -(y0 + y1) / 2);
  // (its middle lies so that all of it is on the large sheet)
  const place = (l: number): number => 0.5 + (r() - 0.5) * Math.max(0, 1 - l / side);
  return { slope: SMOOTHED_SLOPE * w, torn: Math.min(1, Math.max(0, (w - 0.3) / 0.6)), at: [place(w2) - a / side, place(h2) - b / side, turn, 1 / side] };
}
/** (as in the shader) */
export function turned(turn: number, x: number, y: number): [number, number] {
  const [a, b] = turn & 1 ? [y, x] : [x, y];
  return [turn & 2 ? -a : a, turn & 4 ? -b : b];
}

/** RGB of the picture as the shader reads it: slopes, their square (it tells what a coarser level no longer shows), cracks. */
export function smoothedTexels(rgba: ArrayLike<number>): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(rgba.length), k = SLOPE_RANGE / 127;
  for (let i = 0; i < out.length; i += 4) {
    out[i] = rgba[i];
    out[i + 1] = rgba[i + 1];
    out[i + 2] = Math.min(255, Math.round((((rgba[i] - 128) * k) ** 2 + ((rgba[i + 1] - 128) * k) ** 2) * (255 / MOMENT_RANGE)));
    out[i + 3] = rgba[i + 2];
  }
  return out;
}
let texels: Uint8Array<ArrayBuffer> | null = null, flat: Uint8Array<ArrayBuffer> | null = null, coming: Promise<void> | null = null;
/** What has come so far: a flat sheet until `smoothedReady`. */
export const smoothedPicture = (): Uint8Array<ArrayBuffer> => texels ?? (flat ??= new Uint8Array(PX * PX * 4).map((_, i) => ((i & 3) < 2 ? 128 : 0)));
/** Fetches it once. Never throws: without it paper is only not wrinkled. */
export function smoothedReady(): Promise<void> {
  return (coming ??= (async () => {
    try {
      const img = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const g = new OffscreenCanvas(PX, PX).getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      texels = smoothedTexels(g.getImageData(0, 0, PX, PX).data);
      flat = null;
    } catch (e) {
      coming = null; // (the next view asks again)
      console.warn('no wrinkles', e);
    }
  })());
}

/** Needs pSlope, pRest, Mat (old.z: how steep, old.w: how torn, bent: as Smoothed.at) and paperTex. xy: slope, z: what of it is too fine to see, w: how torn. */
export const SMOOTHED_WGSL = (layer: number): string => /* wgsl */ `
fn smoothedAt(m: Mat, p: vec2f, px: f32) -> vec4f {
  let turn = i32(m.bent.z); var q = p * m.bent.w;
  if ((turn & 1) != 0) { q = q.yx; } if ((turn & 2) != 0) { q.x = -q.x; } if ((turn & 4) != 0) { q.y = -q.y; }
  // (a sheet larger than that one goes on as its mirror image)
  q += m.bent.xy; let odd = (vec2i(floor(q)) & vec2i(1)) == vec2i(1); q = fract(q); q = select(q, 1.0 - q, odd);
  let t = textureSampleLevel(paperTex, paperSamp, clamp(q, vec2f(0.001), vec2f(0.999)), ${layer}, max(0.0, log2(px * ${PX}.0 * m.bent.w)));
  let s0 = pSlope(t); var s = select(s0, -s0, odd);
  if ((turn & 2) != 0) { s.x = -s.x; } if ((turn & 4) != 0) { s.y = -s.y; } if ((turn & 1) != 0) { s = s.yx; }
  return vec4f(s * m.old.z, pRest(t, s0) * m.old.z * m.old.z, t.a * m.old.w);
}
`;
