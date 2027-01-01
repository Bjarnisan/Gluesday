/** Colours in linear light. By themselves: who needs only these does not bring in the whole scene (build.ts). */
import type { RGB3 } from '../../model/types';

export const srgbToLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export function hexLinear(hex: string): RGB3 {
  const h = hex.replace('#', '');
  const s = h.length === 3 ? h.replace(/./g, '$&$&') : h;
  const n = parseInt(s.slice(0, 6), 16) || 0;
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
}
