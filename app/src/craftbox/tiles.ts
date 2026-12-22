/**
 * The rectangles of a sprite worth drawing: a long strand of yarn covers little of its bounding box, and marching the
 * empty rest for shadows costs the most. Rectangles never overlap (the shadow multiplies). Pure.
 */
import type { Sprite } from './sprites';

/** x0, y0, x1, y1 in the sprite's px space (build px). */
export type Tile = [number, number, number, number];

export const TILE_PX = 48;

export function spriteTiles(s: Pick<Sprite, 'x0' | 'y0' | 'w' | 'h' | 'alb'>, reach: number): Tile[] {
  const T = TILE_PX;
  const pad = Math.ceil(reach / T);
  const nx = Math.ceil(s.w / T);
  const ny = Math.ceil(s.h / T);
  const W = nx + 2 * pad;
  const H = ny + 2 * pad;
  const want = new Uint8Array(W * H);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let full = false;
      for (let y = j * T; y < Math.min(s.h, (j + 1) * T) && !full; y += 3)
        for (let x = i * T; x < Math.min(s.w, (i + 1) * T); x += 3)
          if (s.alb[4 * (y * s.w + x) + 3] > 12) {
            full = true;
            break;
          }
      if (!full) continue;
      for (let v = j; v <= j + 2 * pad; v++) for (let u = i; u <= i + 2 * pad; u++) want[v * W + u] = 1;
    }
  const out: Tile[] = [];
  for (let v = 0; v < H; v++)
    for (let u = 0; u < W; u++) {
      if (!want[v * W + u]) continue;
      let end = u;
      while (end + 1 < W && want[v * W + end + 1]) end++;
      out.push([s.x0 + (u - pad) * T, s.y0 + (v - pad) * T, s.x0 + (end + 1 - pad) * T, s.y0 + (v - pad + 1) * T]);
      u = end;
    }
  return out;
}
