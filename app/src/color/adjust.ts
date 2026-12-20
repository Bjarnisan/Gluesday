/**
 * Photo colour adjustments (docs/REQUIREMENTS.md CLR-05, CLR-08): pure maths on RGBA bytes, no DOM, no GL.
 *
 * Seven photo-lab sliders, -100..100, 0 = unchanged. Everything is done in linear light where it is a light operation
 * (brightness shoulder, warmth / colour-cast filter, colour / vibrance) and on the encoded (perceptual) value where it is a
 * tone-curve operation around a mid pivot (contrast, shadows, highlights). White and black stay put: Lighter rolls the
 * highlights into file white with a soft shoulder, Contrast / Shadows / Highlights fix both ends, and the Warmth / Colour-cast
 * filter is normalised so it never brightens white.
 *
 * Not built here (later CLR rows): paper / medium limits (CLR-03, 04, 06), Oklab, gamut clip, test prints.
 * Neutral input is returned untouched, so the default output is bit-identical.
 */
import type { PhotoAdjust } from '../model/types';

export const ADJUST_FIELDS = ['brightness', 'contrast', 'colour', 'warmth', 'shadows', 'highlights', 'cast'] as const;
export type AdjustField = (typeof ADJUST_FIELDS)[number];

const clamp100 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-100, Math.min(100, Math.round(v))) : 0);

/** Clean a stored value: clamps, drops zeros, undefined when nothing is left (absent = unchanged). */
export function normalizeAdjust(a: PhotoAdjust | null | undefined): PhotoAdjust | undefined {
  if (!a || typeof a !== 'object') return undefined;
  const out: PhotoAdjust = { v: 1 };
  let any = false;
  for (const f of ADJUST_FIELDS) {
    const v = clamp100(a[f]);
    if (v !== 0) {
      out[f] = v;
      any = true;
    }
  }
  return any ? out : undefined;
}

export function isNeutralAdjust(a: PhotoAdjust | null | undefined): boolean {
  return normalizeAdjust(a) === undefined;
}

/** Stable text of the effective values: cache keys and tests. '' = neutral. */
export function adjustKey(a: PhotoAdjust | null | undefined): string {
  const n = normalizeAdjust(a);
  if (!n) return '';
  return ADJUST_FIELDS.map((f) => n[f] ?? 0).join(',');
}

// ---- colour space --------------------------------------------------------------------------------------------------------

export function srgbToLinear(p: number): number {
  return p <= 0.04045 ? p / 12.92 : Math.pow((p + 0.055) / 1.055, 2.4);
}
export function linearToSrgb(l: number): number {
  const c = l <= 0 ? 0 : l >= 1 ? 1 : l;
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

const DEC = new Float32Array(256);
for (let i = 0; i < 256; i++) DEC[i] = srgbToLinear(i / 255);
const ENC_N = 16384;
const ENC = new Uint8Array(ENC_N + 1);
for (let i = 0; i <= ENC_N; i++) ENC[i] = Math.round(linearToSrgb(i / ENC_N) * 255);
const enc8 = (l: number) => ENC[(l <= 0 ? 0 : l >= 1 ? ENC_N : Math.round(l * ENC_N)) | 0];

// ---- the per-channel tone curve ------------------------------------------------------------------------------------------

/** One channel value (byte in, byte out) through brightness, contrast, shadows and highlights. */
export function toneCurve(a: PhotoAdjust): Uint8Array {
  const b = (a.brightness ?? 0) / 100;
  const c = (a.contrast ?? 0) / 100;
  const s = (a.shadows ?? 0) / 100;
  const h = (a.highlights ?? 0) / 100;
  const g = Math.pow(2, 1.2 * Math.abs(b));
  const k = Math.pow(2, 1.2 * c);
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    let lin = DEC[i];
    if (b > 0) lin = 1 - Math.pow(1 - lin, g); // soft shoulder: white stays white, black stays black
    else if (b < 0) lin = Math.pow(lin, g);
    let p = linearToSrgb(lin);
    if (c !== 0) p = p < 0.5 ? 0.5 * Math.pow(2 * p, k) : 1 - 0.5 * Math.pow(2 * (1 - p), k);
    if (s !== 0 || h !== 0) {
      const q = 1 - p;
      p += 0.14 * 6.75 * (s * p * q * q + h * p * p * q);
    }
    lut[i] = Math.round(Math.max(0, Math.min(1, p)) * 255);
  }
  return lut;
}

/** The warmth / colour-cast filter as linear channel multipliers, normalised so the strongest is 1 (white never brightens). */
export function filterMultipliers(a: PhotoAdjust): [number, number, number] {
  const w = (a.warmth ?? 0) / 100;
  const cast = (a.cast ?? 0) / 100;
  let r = Math.pow(2, 0.4 * w);
  let g = Math.pow(2, -0.3 * cast);
  let bl = Math.pow(2, -0.4 * w);
  const m = Math.max(r, g, bl);
  r /= m;
  g /= m;
  bl /= m;
  return [r, g, bl];
}

/**
 * Apply the adjustments to RGBA bytes IN PLACE (alpha untouched) and return the same array.
 * Neutral values do nothing at all.
 */
export function applyAdjust(data: Uint8ClampedArray | Uint8Array, adjust: PhotoAdjust | null | undefined): typeof data {
  const a = normalizeAdjust(adjust);
  if (!a) return data;
  const toneOn = !!(a.brightness || a.contrast || a.shadows || a.highlights);
  const filterOn = !!(a.warmth || a.cast);
  const sat = (a.colour ?? 0) / 100;
  const colourOn = filterOn || sat !== 0;
  const lut = toneOn ? toneCurve(a) : null;
  const [fr, fg, fb] = filterMultipliers(a);
  const n = data.length;
  for (let i = 0; i + 3 < n; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    if (lut) {
      r = lut[r];
      g = lut[g];
      b = lut[b];
    }
    if (colourOn) {
      let lr = DEC[r] * fr, lg = DEC[g] * fg, lb = DEC[b] * fb;
      if (sat !== 0) {
        const y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        const mx = Math.max(lr, lg, lb);
        const mn = Math.min(lr, lg, lb);
        // negative: plain desaturation to grey at -100; positive: vibrance (dull colours gain most)
        const m = sat < 0 ? 1 + sat : 1 + sat * 1.2 * (1 - (mx > 0 ? (mx - mn) / mx : 0));
        lr = y + (lr - y) * m;
        lg = y + (lg - y) * m;
        lb = y + (lb - y) * m;
      }
      r = enc8(lr);
      g = enc8(lg);
      b = enc8(lb);
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  return data;
}
