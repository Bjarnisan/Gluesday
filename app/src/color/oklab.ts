/**
 * Oklab maths (docs/REQUIREMENTS.md CLR-05, CLR-06): pure functions, no DOM. Lightness / chroma / hue operations that clip back
 * into sRGB by reducing chroma at constant lightness and hue (never by clamping channels, which would shift the hue).
 * Not wired into the seven sliders (those stay byte-identical, see adjust.ts); this is the maths for the Oklab model of the design.
 */
import { linearToSrgb, srgbToLinear } from './adjust';

export type Lab = [number, number, number];
export type Rgb = [number, number, number];

/** Linear sRGB (0..1, may be out of range) to Oklab [L, a, b]. */
export function linearToOklab(r: number, g: number, b: number): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Oklab to linear sRGB (unclamped). */
export function oklabToLinear(L: number, a: number, b: number): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

/** sRGB bytes to Oklab. */
export function srgb8ToOklab(r: number, g: number, b: number): Lab {
  return linearToOklab(srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255));
}

const EPS = 1e-6;
const inGamut = (c: Rgb) => c[0] >= -EPS && c[0] <= 1 + EPS && c[1] >= -EPS && c[1] <= 1 + EPS && c[2] >= -EPS && c[2] <= 1 + EPS;

/**
 * Oklab to linear sRGB inside the gamut: lightness is clamped to 0..1, then chroma is reduced (bisection, same hue and lightness)
 * until the colour fits. Lightness 0 and 1 give black and white.
 */
export function oklabToLinearClipped(L: number, a: number, b: number): Rgb {
  if (!(L > 0)) return [0, 0, 0];
  if (L >= 1) return [1, 1, 1];
  const c0 = oklabToLinear(L, a, b);
  if (inGamut(c0)) return [Math.min(1, Math.max(0, c0[0])), Math.min(1, Math.max(0, c0[1])), Math.min(1, Math.max(0, c0[2]))];
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklabToLinear(L, a * mid, b * mid))) lo = mid;
    else hi = mid;
  }
  const c = oklabToLinear(L, a * lo, b * lo);
  return [Math.min(1, Math.max(0, c[0])), Math.min(1, Math.max(0, c[1])), Math.min(1, Math.max(0, c[2]))];
}

/** Oklab to sRGB bytes, gamut-clipped by chroma reduction. */
export function oklabToSrgb8(L: number, a: number, b: number): Rgb {
  const c = oklabToLinearClipped(L, a, b);
  return [Math.round(linearToSrgb(c[0]) * 255), Math.round(linearToSrgb(c[1]) * 255), Math.round(linearToSrgb(c[2]) * 255)];
}

export interface OklabOps {
  /** Added to Oklab lightness (0..1 scale), e.g. 0.1. */
  lightness?: number;
  /** Chroma multiplier, 1 = unchanged, 0 = grey. */
  chroma?: number;
  /** Hue rotation in degrees. */
  hue?: number;
}

/** One sRGB byte colour through lightness / chroma / hue operations in Oklab, gamut-clipped. Neutral ops return the input exactly. */
export function oklabAdjustPixel(r: number, g: number, b: number, ops: OklabOps): Rgb {
  const dL = ops.lightness ?? 0;
  const k = ops.chroma ?? 1;
  const h = ((ops.hue ?? 0) * Math.PI) / 180;
  if (dL === 0 && k === 1 && h === 0) return [r, g, b];
  const [L, a, bb] = srgb8ToOklab(r, g, b);
  const cs = Math.cos(h);
  const sn = Math.sin(h);
  return oklabToSrgb8(L + dL, k * (a * cs - bb * sn), k * (a * sn + bb * cs));
}

/** Apply the Oklab operations to RGBA bytes in place (alpha untouched). */
export function applyOklabOps(data: Uint8ClampedArray | Uint8Array, ops: OklabOps): typeof data {
  if ((ops.lightness ?? 0) === 0 && (ops.chroma ?? 1) === 1 && (ops.hue ?? 0) === 0) return data;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const [r, g, b] = oklabAdjustPixel(data[i], data[i + 1], data[i + 2], ops);
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  return data;
}
