/**
 * Skin of a film or a craft box thing: which way each point of the surface leans, how much it mirrors and how sharply. A texture beside
 * the coloured one, in the same atlas, so its bytes are sRGB-encoded.
 */
import { toSrgb } from '../three/render/srgb';
import { srgbToLinear } from '../three/scene3d/linear';

/** No tilt: a byte that reads back as exactly FLAT. */
const FLAT_BYTE = 188;
export const FLAT = srgbToLinear(FLAT_BYTE / 255);
const tiltByte = (v: number): number => (v === 0 ? FLAT_BYTE : Math.round(255 * toSrgb(FLAT * (1 + 0.98 * Math.min(1, Math.max(-1, v))))));

/** One texel: x and y of the unit normal (canvas axes; 0, 0 = as the sheet lies), times what clear plastic mirrors (0..2), GGX alpha. */
export function skinTexel(out: Uint8Array, i: number, x: number, y: number, much: number, alpha: number): void {
  out[i] = tiltByte(x);
  out[i + 1] = tiltByte(y);
  out[i + 2] = Math.round(255 * toSrgb(Math.min(1, 0.5 * much)));
  out[i + 3] = Math.round(255 * Math.min(1, alpha));
}

/** Graphite: grey flakes that lie flat and mirror a little. */
export const GRAPHITE = { shine: 1.7, rough: 0.6 } as const;
/** The steepest side of a pen's groove that is kept. */
export const PRESSED_MOST = 0.8;
/**
 * One texel of ink whose pen pressed its sheet (build/marks/dent.ts): `first` is how hard the tip bore down, or how much the line mirrors (as `much`), the
 * next two are the slope of the groove (mm up per mm, canvas axes), the last is GGX alpha. matter/clear.ts turns the line and the paper under it by it.
 */
export function pressedTexel(out: Uint8Array, i: number, sx: number, sy: number, first: number, alpha: number): void {
  out[i] = Math.round(255 * toSrgb(first));
  out[i + 1] = tiltByte(sx / PRESSED_MOST);
  out[i + 2] = tiltByte(sy / PRESSED_MOST);
  out[i + 3] = Math.round(255 * Math.min(1, alpha));
}
