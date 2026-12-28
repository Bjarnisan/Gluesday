/** From what the detector saw in the small picture to the spots of the photo (pure; used by the worker and the tests). */
import type { CropRect } from '../../model/types';
import type { Spot } from './detect';
import type { Found } from './find';
import { patchOf } from './patch';

export const LOOK_LONG = 900;

/** `mask`: the cut-out mask drawn like the small picture; a spot cut away is no spot. */
export function foundFrom(spots: readonly Spot[], part: CropRect, w: number, h: number, mask: Uint8ClampedArray | null, rgba?: Uint8ClampedArray): Found {
  const kept = mask ? spots.filter((s) => mask[4 * (Math.min(h - 1, Math.floor(s.y)) * w + Math.min(w - 1, Math.floor(s.x)))] >= 128) : spots;
  // clearly strong: near what the third best shows
  const scores = kept.map((s) => s.score).sort((a, b) => b - a);
  const bar = 0.22 * (scores[Math.min(2, scores.length - 1)] ?? 0);
  const strong = Math.min(36, Math.max(Math.min(3, kept.length), scores.filter((v) => v >= bar).length));
  const kx = part.w / w, ky = part.h / h;
  const round = (v: number) => Math.round(v * 10) / 10;
  return {
    strong,
    list: kept.map((s) => {
      const p = rgba ? patchOf(rgba, w, h, s, !!s.gold) : null;
      return {
        x: round(part.x + s.x * kx), y: round(part.y + s.y * ky), r: round(s.r * kx), ink: s.ink,
        ...(s.shape ? { sx: round(s.shape[0] * kx), sy: round(s.shape[1] * ky) } : {}),
        ...(p ? { p: { ...p, x: round(part.x + p.x * kx), y: round(part.y + p.y * ky), s: kx } } : {}),
      };
    }),
  };
}
