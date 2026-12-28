/** From what the detector saw in the small picture to the spots of the photo (pure; used by the worker and the tests). */
import type { CropRect } from '../../model/types';
import type { Spot } from './detect';
import type { Found } from './find';
import { patchOf } from './patch';

export const LOOK_LONG = 900;

const PLAIN_LIGHT = new Set(['gold', 'snow', 'silver', 'copper']);

/**
 * Lights of one kind (close together, about one size; a coloured one only with its own colour) come one after the other, the
 * kind with the best light first, and get one colour: warm white ones are gold when a fair share of them reads so.
 */
function kindsOf(spots: readonly Spot[], long: number): { spot: Spot; g: number; ink: string }[] {
  const head = spots.map((_, i) => i);
  const top = (i: number): number => (head[i] === i ? i : (head[i] = top(head[i])));
  for (let i = 0; i < spots.length; i++)
    for (let j = 0; j < i; j++) {
      const a = spots[i], b = spots[j];
      const oneColour = a.ink === b.ink || (PLAIN_LIGHT.has(a.ink) && PLAIN_LIGHT.has(b.ink));
      if (oneColour && !!a.shape === !!b.shape && a.r < b.r * 2.2 && b.r < a.r * 2.2 && Math.hypot(a.x - b.x, a.y - b.y) < long * 0.085) head[top(i)] = top(j);
    }
  const groups = new Map<number, Spot[]>();
  spots.forEach((s, i) => groups.set(top(i), [...(groups.get(top(i)) ?? []), s]));
  return [...groups.values()]
    .map((list) => list.sort((a, b) => b.score - a.score))
    .sort((a, b) => b[0].score - a[0].score)
    .flatMap((list, g) => {
      const count = (ink: string) => list.filter((s) => s.ink === ink).length;
      const warm = count('gold') + count('copper');
      const ink = !PLAIN_LIGHT.has(list[0].ink) ? list[0].ink : warm >= 0.3 * list.length ? 'gold' : count('snow') >= count('silver') ? 'snow' : 'silver';
      return list.map((spot) => ({ spot, g, ink }));
    });
}

/** `mask`: the cut-out mask drawn like the small picture; a spot cut away is no spot. */
export function foundFrom(spots: readonly Spot[], part: CropRect, w: number, h: number, mask: Uint8ClampedArray | null, rgba?: Uint8ClampedArray): Found {
  const kept = mask ? spots.filter((s) => mask[4 * (Math.min(h - 1, Math.floor(s.y)) * w + Math.min(w - 1, Math.floor(s.x)))] >= 128) : spots;
  // clearly strong: near what the third best shows
  const scores = kept.map((s) => s.score).sort((a, b) => b - a);
  const bar = 0.22 * (scores[Math.min(2, scores.length - 1)] ?? 0);
  const strong = Math.min(36, Math.max(Math.min(3, kept.length), scores.filter((v) => v >= bar).length));
  const kx = part.w / w, ky = part.h / h;
  const round = (v: number) => Math.round(v * 10) / 10;
  const kinds = kindsOf(kept, Math.max(w, h));
  // the clearly strong kinds, whole
  let end = 0;
  kinds.forEach((k, i) => {
    if (k.spot.score >= bar) end = i + 1;
  });
  while (end > 0 && end < kinds.length && kinds[end].g === kinds[end - 1].g) end++;
  return {
    strong: Math.max(strong, end),
    list: kinds.map(({ spot: s, g, ink }) => {
      const p = rgba ? patchOf(rgba, w, h, s, !!s.gold) : null;
      return {
        x: round(part.x + s.x * kx), y: round(part.y + s.y * ky), r: round(s.r * kx), ink, g,
        ...(s.shape ? { sx: round(s.shape[0] * kx), sy: round(s.shape[1] * ky) } : {}),
        ...(p ? { p: { ...p, x: round(part.x + p.x * kx), y: round(part.y + p.y * ky), s: kx, ...(p.white ? { white: round(p.white * kx) } : {}) } } : {}),
      };
    }),
  };
}
