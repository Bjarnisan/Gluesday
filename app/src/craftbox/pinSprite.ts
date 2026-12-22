/**
 * Pin holes as a craft box sprite (sprites.ts). By day a hole is a tiny dark point in a little raised rim (pricked from
 * the back, so the paper is pushed up towards the eye): the side light catches one side of each rim, and at a slant the
 * picture can just be read. The sprite also lists the holes, so that a candle behind the card shines through each.
 *
 * A picture has thousands of holes spread over the whole card, so no working buffers of the card's size: a hole is painted
 * small (a handful of shapes, each once) and laid where it goes.
 */
import { paintPin } from './holes';
import { Canvas, type Sprite } from './sprites';

/** `holes`: flat x, y, radius in build px around the layer's origin. */
export function pinSprite(holes: readonly number[], ppm: number): Sprite {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < holes.length; i += 3) {
    const m = holes[i + 2] * 2.4 + 3;
    x0 = Math.min(x0, holes[i] - m), y0 = Math.min(y0, holes[i + 1] - m);
    x1 = Math.max(x1, holes[i] + m), y1 = Math.max(y1, holes[i + 1] + m);
  }
  if (!(x1 > x0)) (x0 = y0 = -1), (x1 = y1 = 1);
  x0 = Math.floor(x0), y0 = Math.floor(y0);
  const w = Math.max(2, Math.ceil(x1) - x0), h = Math.max(2, Math.ceil(y1) - y0), n = w * h;
  const alb = new Uint8Array(4 * n), nrm = new Uint8Array(4 * n), geo = new Float32Array(4 * n), ext = new Uint8Array(4 * n);
  // nothing: flat paper, seen by no light
  new Uint32Array(nrm.buffer).fill(new Uint32Array(new Uint8Array([128, 128, 255, 255]).buffer)[0]);
  new Uint32Array(ext.buffer).fill(new Uint32Array(new Uint8Array([128, 128, 0, 38]).buffer)[0]);
  const stamps = new Map<string, Sprite>();
  const stamp = (r: number, fx: number, fy: number, look: number): Sprite => {
    const key = `${r}|${fx}|${fy}|${look}`;
    let s = stamps.get(key);
    if (!s) {
      const half = Math.ceil(r * 2.4) + 2;
      const cv = new Canvas(-half, -half, 2 * half + 1, 2 * half + 1, ppm);
      paintPin(cv, fx, fy, r, look * 13 + 1);
      cv.normals(0, 1.7);
      stamps.set(key, (s = cv.sprite(true)));
    }
    return s;
  };
  for (let i = 0; i < holes.length; i += 3) {
    const x = holes[i], y = holes[i + 1];
    const s = stamp(Math.round(holes[i + 2] * 4) / 4 || 0.25, Math.round((x - Math.floor(x)) * 3) / 3, Math.round((y - Math.floor(y)) * 3) / 3, (i / 3) % 7);
    const ox = Math.floor(x) + s.x0 - x0, oy = Math.floor(y) + s.y0 - y0;
    for (let j = 0; j < s.h; j++) {
      const ty = oy + j;
      if (ty < 0 || ty >= h) continue;
      for (let k = 0; k < s.w; k++) {
        const tx = ox + k;
        const from = 4 * (j * s.w + k);
        if (tx < 0 || tx >= w || !s.alb[from + 3]) continue;
        const to = 4 * (ty * w + tx);
        // where two holes meet, the one that covers more is seen
        if (s.alb[from + 3] <= alb[to + 3]) continue;
        for (let c = 0; c < 4; c++) (alb[to + c] = s.alb[from + c]), (nrm[to + c] = s.nrm[from + c]), (geo[to + c] = s.geo[from + c]), (ext[to + c] = s.ext[from + c]);
      }
    }
  }
  return { x0, y0, w, h, alb, nrm, geo, ext, drape: true, ...(holes.length ? { holes: Float32Array.from(holes) } : {}) };
}
