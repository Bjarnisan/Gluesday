/**
 * The picture of a sheet's face for the tracer: its print through the ink on this paper's colour, the bare core along a torn edge, what shows through
 * from the back, dark slits (and creases, but for a photo). All it goes by is plain numbers, so that a worker can paint it (sheetWork.ts).
 */
import { TORN_LINE_BIAS } from '../../build/tornBias';
import { fbm2D } from '../../geometry/noise';
import type { PaperTypeId } from '../../model/types';
import { backPage } from '../matter/backPage';
import { pencilAt } from '../matter/pencil';
import type { RtTexture, V3 } from '../scene';
import { hazy, unevenTear, type Uneven } from './tear';

const decoded = (v: number): number => (v <= 10.31 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
const encoded = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
/**
 * Both are asked several times for every texel of every face, and a power is slow. A byte is looked up. Of light, a stretch of 1/STRETCHES in which
 * every value gives the same byte knows it; where the byte changes on the way (-1) it is worked out. So both say what they said, to the last bit.
 */
const STRETCHES = 1 << 15, bytes = Float64Array.from({ length: 256 }, (_, v) => decoded(v));
let light: Int16Array | null = null;
const lights = (): Int16Array => (light ??= Int16Array.from({ length: STRETCHES }, (_, i) => { const a = encoded((i / STRETCHES) * (1 - 1e-9)), b = encoded(((i + 1) / STRETCHES) * (1 + 1e-9)); return a === b ? a : -1; }));
export const dec = (v: number): number => { const b = v & 255; return b === v ? bytes[b] : decoded(v); };
export const enc = (v: number): number => {
  if (!(v >= 0 && v < 1)) return encoded(v);
  const b = (light ?? lights())[(v * STRETCHES) | 0];
  return b >= 0 ? b : encoded(v);
};

const step3 = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Alpha of a face where the printed skin is torn off (photo quality): no coating there. */
export const BARE = 128;
/**
 * Loose fibres of dyed paper, linear: the same colour, about 15 % lighter, with a trace of white (measured on references/03
 * rainbow-dyed-through: hue kept, 0.01 to 0.03 of white). white: 0.04 for single fibres that stand up, 0.02 for the band they grow on.
 */
export const paleFibres = (c: readonly number[], white = 0.04): V3 => [0, 1, 2].map((i) => paler(c[i], white)) as V3;
const paler = (v: number, white: number): number => Math.min(0.92, 1.15 * v + white * (1 - v));
/**
 * Photo quality: a texel of the torn band, linear. The build knows where the printed skin ends (cut/tornLine.ts): wide on one side of
 * a tear and nearly gone on the other. e, front: mm to the outline and to the end of that skin, inside positive. back: 1 = here the
 * back came away instead, and the print runs to the edge. dyed: the paper has one colour through and through, and is only paler there,
 * since loose fibres scatter more; else its core shows. haze: over how many mm to both sides of its end the print fades. Returns the share of the texel that is bare.
 */
export function tornBand(col: V3, core: V3, e: number, front: number, back: number, dyed: boolean, haze = 0.05): number {
  const k = bandShare(e, front, back, dyed, haze);
  for (let c = 0; c < 3; c++) col[c] += ((dyed ? paler(col[c], 0.02) : core[c]) - col[c]) * k;
  return dyed ? (front < 0 ? 1 - back : 0) : k;
}
/** How much of a texel the band takes over there (tornBand). */
const bandShare = (e: number, front: number, back: number, dyed: boolean, haze: number): number =>
  dyed ? (1 - step3(-0.04, 0.04, front)) * (1 - back) * (0.75 + 0.25 * Math.min(1, Math.max(0, -front / Math.max(e - front, 0.05)))) : (1 - step3(-haze, haze, front)) * (1 - back);

export interface FacePlan {
  width: number;
  height: number;
  /** As SheetMaterial.albedo and fields. */
  data: Uint8ClampedArray | Uint8Array;
  fields: Float32Array | null;
  mmPerTexel: number;
  tornBandMm: number;
  torn: boolean;
  seed: number;
  /** Linear: the core, the paper's own colour, and the one colour all of the face has (a silhouette, a back). */
  core: V3;
  sheet: V3;
  plain: V3 | null;
  /** How light black ink is; null: no ink on it. */
  inkFloor: number | null;
  /** Its ink goes on past the drawn shape. */
  runs: boolean;
  /** Its glossy coat has split, and alpha is how much of it is there: where most is gone the core is BARE. */
  split?: boolean;
  /** The page printed on its back, where it shows through (matter/backPage.ts). */
  page: { paper: { id: PaperTypeId; showThrough?: number }; thicknessMm: number; spot: readonly [number, number]; through?: number } | null;
  shade: number;
  photo: boolean;
  pencil: boolean;
}

/** Whether every texel has to be thought about (a tear, a pencil line, print that shows through): else a face takes no time to speak of. */
export const dearFace = (p: FacePlan): boolean => p.tornBandMm > 0 || p.pencil || !!p.page || p.shade !== 1;

/** Texels `from` to `to` of a face to which nothing happened but its ink and its slits. */
function calm(out: Uint8Array, data: FacePlan['data'], f: Float32Array | null, plain: readonly number[] | undefined, ink: readonly Uint8Array[] | null, runs: boolean, photo: boolean, from: number, to: number, split = false): void {
  const [R, G, B] = ink ?? [], [r0, g0, b0] = plain ?? [0, 0, 0];
  for (let o = 4 * from; o < 4 * to; o += 4) {
    const a = data[o + 3];
    let r = plain ? r0 : data[o], g = plain ? g0 : data[o + 1], b = plain ? b0 : data[o + 2];
    if (ink) {
      if (runs || a === 255) { r = R[r]; g = G[g]; b = B[b]; } else if (a > 0) {
        const k = a / 255;
        r += (R[r] - r) * k; g += (G[g] - g) * k; b += (B[b] - b) * k;
      }
    }
    if (f && f[o + 2] > 0) {
      // (in a photo a fold is no dark line: shape/kinks.ts and matter/crease.ts. A slit is: there the distance to the edge is next to nothing)
      const dark = 1 - 0.35 * Math.min(1, f[o + 2]) * (photo ? Math.min(1, Math.max(0, (6 - f[o]) / 4)) : 1);
      r *= dark; g *= dark; b *= dark;
    }
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = split && a < 140 ? BARE : 255;
  }
}

/** What a face is painted with, made ready once. */
interface Paint {
  out: Uint8Array;
  page: ((x: number, y: number) => number) | null;
  core: readonly number[];
  plain: readonly number[] | undefined;
  ink: readonly Uint8Array[] | null;
  uneven: Uneven;
}
/** A row of a face where every texel has to be thought about. (No list and nothing else is made for a texel: there are millions along the tears of a card.) */
function dear(p: FacePlan, { out, page, core, plain, ink, uneven }: Paint, y: number): void {
  const { width, data, fields: f, mmPerTexel, tornBandMm, torn, seed, core: coreColor, runs, split, shade, photo, pencil } = p, [C0, C1, C2] = coreColor, Yt = y * mmPerTexel, dyed = !ink;
  for (let x = 0, o = 4 * y * width; x < width; x++, o += 4) {
    let r = plain ? plain[0] : data[o], g = plain ? plain[1] : data[o + 1], b = plain ? plain[2] : data[o + 2];
    if (ink && (runs || data[o + 3] > 0)) {
      const k = runs ? 1 : data[o + 3] / 255;
      r += (ink[0][r] - r) * k;
      g += (ink[1][g] - g) * k;
      b += (ink[2][b] - b) * k;
    }
    if (page || shade !== 1) {
      const k = shade * (page ? page(x * mmPerTexel, Yt) : 1);
      if (k !== 1) (r = enc(k * dec(r))), (g = enc(k * dec(g))), (b = enc(k * dec(b)));
    }
    let bare = 0;
    if (f) {
      const second = f[o + 1];
      if (tornBandMm > 0 && (photo || second < -0.5)) {
        // (the second line rides in G, below 0: build/rasterize.ts. The same band in the view and in the photo)
        if (second < -0.5) {
          const front = (second + TORN_LINE_BIAS) * mmPerTexel, X = x * mmPerTexel, Y = -y * mmPerTexel, back = Math.min(1, Math.max(0, -f[o + 2]));
          let at = front, haze = 0.05, tone = 1, whole = false;
          if (photo && front < 0.6) {
            // (past `haze` the print is whole, before it all is bare: how it frays there is of no account, and the core is only asked for its tone where it shows)
            const stands = uneven.stands(X, Y);
            haze = dyed ? 0.04 : hazy(stands);
            at = uneven.end(X, Y, stands, front, dyed ? -Infinity : -haze, haze);
            whole = at >= haze;
            if (!whole && !dyed) tone = uneven.tone(X, Y);
          }
          let c0 = dec(r), c1 = dec(g), c2 = dec(b);
          if (!whole) {
            const k = bandShare(f[o] * mmPerTexel, at, back, dyed, haze);
            c0 += ((dyed ? paler(c0, 0.02) : C0 * tone) - c0) * k;
            c1 += ((dyed ? paler(c1, 0.02) : C1 * tone) - c1) * k;
            c2 += ((dyed ? paler(c2, 0.02) : C2 * tone) - c2) * k;
            if (photo) bare = dyed ? (at < 0 ? 1 - back : 0) : k;
          }
          r = enc(c0); g = enc(c1); b = enc(c2);
        }
      } else if (tornBandMm > 0 && torn) { // (all the way round: only what the tear cut made)
        const d = f[o] * mmPerTexel;
        if (d < tornBandMm * 2) {
          const w = tornBandMm * (0.75 + 1.1 * fbm2D(x * mmPerTexel, Yt, seed, 1.6, 3)), k = Math.min(1, Math.max(0, (w - d) / 0.12 + 0.5));
          r += (core[0] - r) * k;
          g += (core[1] - g) * k;
          b += (core[2] - b) * k;
        }
      }
      if (pencil && f[o] > 0) {
        // (graphite: grey on pale paper, a dull trace on deep colours)
        const k = 0.38 * pencilAt(x * mmPerTexel, Yt, f[o] * mmPerTexel, seed);
        if (k > 0.004) (r += (88 - r) * k), (g += (88 - g) * k), (b += (92 - b) * k);
      }
      // (as calm)
      const dark = 1 - 0.35 * Math.min(1, Math.max(0, f[o + 2])) * (photo ? Math.min(1, Math.max(0, (6 - f[o]) / 4)) : 1);
      r *= dark;
      g *= dark;
      b *= dark;
    }
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = bare > 0.5 || (split && data[o + 3] < 140) ? BARE : 255;
  }
}

export function* paintFace(p: FacePlan): Generator<void, RtTexture> {
  const { width, height, data, fields: f, runs, shade, photo } = p;
  const out = new Uint8Array(data.length), tex = { width, height, data: out }, page = p.page && backPage(p.page.paper, p.page.thicknessMm, p.page.spot, p.page.through);
  const plain = p.plain?.map(enc), floor = p.inkFloor;
  // a printed picture is what the ink lets through on this sheet's own colour, and black ink is never quite black
  const ink = floor !== null ? p.sheet.map((c) => Uint8Array.from({ length: 256 }, (_, v) => enc(c * (floor + (1 - floor) * dec(v))))) : null;
  if (!f && !plain && !ink && !page && shade === 1) return out.set(data), tex;
  if (!dearFace(p)) {
    for (let at = 0, all = width * height; at < all; at += 200000) {
      if (at) yield;
      calm(out, data, f, plain, ink, runs, photo, at, Math.min(all, at + 200000), p.split);
    }
    return tex;
  }
  const paint: Paint = { out, page, core: p.core.map(enc), plain, ink, uneven: unevenTear(p.seed) }, some = Math.max(1, Math.round(6000 / width));
  for (let y = 0; y < height; y++) {
    if (y % some === some - 1) yield;
    dear(p, paint, y);
  }
  return tex;
}
