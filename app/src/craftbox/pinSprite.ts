/**
 * Pin holes as a craft box sprite (sprites.ts). By day a hole is a tiny dark point in a little raised rim (pricked from
 * the back, so the paper is pushed up towards the eye): the side light catches one side of each rim, and at a slant the
 * picture can just be read. The sprite also lists the holes, so that a candle behind the card shines through each.
 */
import { paintPin } from './holes';
import { Canvas, type Sprite } from './sprites';

/** `holes`: flat x, y, radius in build px around the layer's origin. */
export function pinSprite(holes: readonly number[], ppm: number): Sprite {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < holes.length; i += 3) {
    const m = holes[i + 2] * 3 + 2;
    x0 = Math.min(x0, holes[i] - m), y0 = Math.min(y0, holes[i + 1] - m);
    x1 = Math.max(x1, holes[i] + m), y1 = Math.max(y1, holes[i + 1] + m);
  }
  if (!(x1 > x0)) (x0 = y0 = -1), (x1 = y1 = 1);
  const px0 = Math.floor(x0), py0 = Math.floor(y0);
  const cv = new Canvas(px0, py0, Math.max(2, Math.ceil(x1) - px0), Math.max(2, Math.ceil(y1) - py0), ppm);
  for (let i = 0; i < holes.length; i += 3) paintPin(cv, holes[i], holes[i + 1], holes[i + 2], (i / 3) % 97);
  cv.normals(0, 1.1);
  const out = cv.sprite(true);
  if (holes.length) out.holes = Float32Array.from(holes);
  return out;
}
