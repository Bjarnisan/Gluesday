/**
 * What real char has beside its black: here and there grey-white ash along the very edge, fine cracks across the wide black parts and small flakes
 * about to come off. In some stretches only, and more of it where the flame stayed (where the black is wide). For things burnt from the version with
 * Project.burnedAs on; the same numbers are in the Standard shader (render/shaders/paper.ts).
 */
import { fbm2D } from '../geometry/noise';

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const noise = (x: number, y: number, seed: number, mm: number): number => clamp(0.5 + 0.65 * fbm2D(x, y, seed, mm, 2));
const hash = (x: number, y: number, s: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Plates of about `size` mm: how far (mm) the point is from where two meet, and a number 0..1 of the plate it lies in. */
function plates(x: number, y: number, size: number, seed: number): [number, number] {
  const cx = Math.floor(x / size), cy = Math.floor(y / size);
  let d1 = Infinity, d2 = Infinity, own = 0;
  for (let j = cy - 1; j <= cy + 1; j++)
    for (let i = cx - 1; i <= cx + 1; i++) {
      const d = Math.hypot(x - (i + hash(i, j, seed)) * size, y - (j + hash(i, j, seed + 1)) * size);
      if (d < d1) { d2 = d1; d1 = d; own = hash(i, j, seed + 2); } else if (d < d2) d2 = d;
    }
  return [(d2 - d1) / 2, own];
}

export interface Crust {
  /** 0..1 each. */
  ash: number;
  crack: number;
  flake: number;
}

/** x, y: mm on the sheet. `d`: mm in from the burnt edge. `black`: how wide the char is there, mm (burn/look.ts blackMm). */
export function crustAt(x: number, y: number, d: number, black: number, out: Crust): Crust {
  out.ash = out.crack = out.flake = 0;
  if (d > black * 1.1 + 0.4) return out;
  const stayed = smooth(0.35, 1.3, black);
  const stretch = noise(x, y, 71, 5);
  const thr = 0.63 - 0.1 * stayed;
  if (stretch > thr && d < 0.6) {
    const wide = 0.14 + 0.36 * stayed * noise(x, y, 72, 1.3);
    const at = d + 0.22 * (noise(x, y, 74, 0.35) - 0.5);
    out.ash = smooth(thr, thr + 0.07, stretch) * (1 - smooth(wide * 0.6, wide, at)) * (0.3 + 0.7 * smooth(0.36, 0.62, noise(x, y, 73, 0.3)));
  }
  if (stayed > 0 && d < black * 1.05) {
    // (a wavy way through the plates: no crack in char is ruled)
    const u = x + 0.5 * (noise(x, y, 76, 0.9) - 0.5), v = y + 0.5 * (noise(x, y, 77, 0.9) - 0.5);
    const [gap, own] = plates(u, v, 2.4, 911);
    const here = smooth(0.46, 0.6, noise(x, y, 75, 4.5)) * stayed;
    out.crack = here * (1 - smooth(0.015, 0.075, gap)) * (1 - smooth(black * 0.75, black * 1.05, d));
    if (d < 0.95) {
      const [rim, mine] = plates(u, v, 1.25, 517);
      if (mine < 0.05 + 0.18 * stayed * here && own > 0.25) {
        out.flake = stayed * (1 - smooth(0.6, 0.95, d)) * smooth(0.03, 0.16, rim);
        out.crack = Math.max(out.crack, stayed * (1 - smooth(0.015, 0.065, rim)) * (1 - smooth(0.6, 0.95, d)));
      }
    }
  }
  return out;
}

/** Grey-white; on coloured paper the dye's and filler's remains leave it warmer (never a grey line on colour). */
const ASH = [163, 158, 150], WARM_ASH = [172, 134, 104];
/** Lays it on one sRGB pixel of char at byte offset `o`. `chroma`: chromaOf the paper. */
export function applyCrust(px: Uint8Array | Uint8ClampedArray, o: number, c: Crust, chroma = 0): void {
  for (let k = 0; k < 3; k++) {
    let v = px[o + k];
    v += ([104, 90, 78][k] - v) * 0.55 * c.flake;
    v *= 1 - 0.55 * c.crack;
    v += (ASH[k] + (WARM_ASH[k] - ASH[k]) * chroma - v) * 0.75 * c.ash;
    px[o + k] = v;
  }
}

/** Black, then dark brown, then a brown shade of the paper's own colour: fire never leaves coloured paper beside its char (burn/look.ts has the black). */
const BROWN = [66, 38, 17] as const, OF_OWN = [0.8, 0.55, 0.29] as const;
/** How strong a colour is, 0..1: white and grey paper keep the brown they had. `own` sRGB 0..255. */
export const chromaOf = (r: number, g: number, b: number): number => smooth(0.12, 0.45, (Math.max(r, g, b) - Math.min(r, g, b)) / 255);
/**
 * What one channel of coloured paper shows at scorch `sc`: `tinted` is its colour as the ramp has it, `own` without fire, `chroma` chromaOf the
 * paper.
 */
export function browned(tinted: number, own: number, k: number, sc: number, chroma: number): number {
  const t = smooth(0.16, 0.68, sc) * (1 - smooth(0.82, 0.96, sc)) * chroma;
  return t > 0 ? tinted + (BROWN[k] * 0.65 + own * OF_OWN[k] * 0.35 - tinted) * t : tinted;
}
