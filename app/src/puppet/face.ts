/**
 * A guess at where the eyes and mouth are, without any model: two small dark spots side by side with a third below the
 * middle of them (eyes and nose of most animals, teddy bears and drawings). It is often wrong, and it says so when it found
 * nothing; the person drags the points. Pure.
 */

export type P = [number, number];
/** Places as fractions of the whole source picture. */
export interface Face {
  /** The two ends of the mouth, left and right as seen, and the bottom of the chin. */
  left: P;
  right: P;
  chin: P;
  eyeA: P;
  eyeB: P;
}

export interface Picture {
  /** RGBA. */
  data: Uint8ClampedArray;
  w: number;
  h: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The long side of the copy that is looked at, px. */
export const LOOK = 420;

interface Blob {
  x: number;
  y: number;
  r: number;
  score: number;
}

/** Dark spots: places clearly darker than a wider square round them, at a few sizes. */
function spots(lum: Float32Array, keep: Uint8Array, w: number, h: number): Blob[] {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = lum[y * w + x] + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x];
  const mean = (x: number, y: number, r: number): number => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    return (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
  const all: Blob[] = [];
  const short = Math.min(w, h);
  for (const r of [0.006, 0.01, 0.018, 0.03, 0.05].map((f) => Math.max(1, Math.round(f * short)))) {
    for (let y = r; y < h - r; y++)
      for (let x = r; x < w - r; x++) {
        if (!keep[y * w + x]) continue;
        const inner = mean(x, y, r), outer = mean(x, y, r * 3);
        const score = (outer - inner) * (1 - inner / 330); // a black spot says more than a grey one
        if (score > 14) all.push({ x, y, r, score });
      }
  }
  all.sort((a, b) => b.score - a.score);
  const best: Blob[] = [];
  for (const s of all) {
    if (best.length >= 70) break;
    if (!best.some((b) => Math.hypot(b.x - s.x, b.y - s.y) < (b.r + s.r) * 1.6)) best.push(s);
  }
  return best;
}

const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * `box`: the part of the picture that is on the card, in picture px. `keep`: one byte per pixel of `pic`, 0 where the
 * background was cut away.
 */
export function suggestFace(pic: Picture, box: Box, keep?: Uint8Array): { face: Face; found: boolean } {
  const { data, w, h } = pic;
  const lum = new Float32Array(w * h), on = new Uint8Array(w * h);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      lum[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
      const inside = x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h && data[i * 4 + 3] > 127 && (!keep || keep[i] > 127);
      if (inside) {
        on[i] = 1;
        (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
      } else lum[i] = 200; // the background is no spot and makes no spot beside it
    }
  if (x1 <= x0 || y1 <= y0) (x0 = 0), (y0 = 0), (x1 = w), (y1 = h);
  const sw = x1 - x0, sh = y1 - y0;
  const found = spots(lum, on, w, h);
  let best: { a: Blob; b: Blob; n: Blob; score: number } | null = null;
  for (const a of found)
    for (const b of found) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (dx <= 0 || d < sw * 0.04 || d > sw * 0.6 || Math.abs(dy) > dx * 0.45) continue;
      const alike = Math.min(a.r, b.r) / Math.max(a.r, b.r);
      if (alike < 0.55 || Math.max(a.r, b.r) > d * 0.3) continue;
      // below the middle of the eyes, square to the line between them
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      for (const n of found) {
        if (n === a || n === b) continue;
        const along = ((n.x - mx) * dx + (n.y - my) * dy) / d, down = (-(n.x - mx) * dy + (n.y - my) * dx) / d;
        if (down < d * 0.35 || down > d * 1.25 || Math.abs(along) > d * 0.3) continue;
        const score =
          (Math.sqrt(a.score * b.score) + n.score * 0.7) *
          alike *
          (1 - Math.abs(along) / d) *
          (1 - Math.abs(dy) / dx) *
          (1 - 0.35 * Math.abs(my - (y0 + sh * 0.35)) / sh) *
          (1 - 0.35 * Math.abs(mx - (x0 + sw / 2)) / sw);
        if (!best || score > best.score) best = { a, b, n, score };
      }
    }
  const norm = (x: number, y: number): P => [clamp(x / w), clamp(y / h)];
  if (!best) {
    // nothing like a face: points in the middle, a little high, for the person to drag
    const cx = x0 + sw / 2, cy = y0 + sh * 0.5, d = sw * 0.2;
    return { found: false, face: { left: norm(cx - d, cy), right: norm(cx + d, cy), chin: norm(cx, cy + d * 1.1), eyeA: norm(cx - d * 0.8, cy - d * 1.5), eyeB: norm(cx + d * 0.8, cy - d * 1.5) } };
  }
  const { a, b, n } = best;
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d; // along the eyes
  const vx = -uy, vy = ux; // down the face
  const at = (along: number, down: number): P => norm(n.x + ux * along + vx * down, n.y + uy * along + vy * down);
  return { found: true, face: { left: at(-d * 0.55, d * 0.42), right: at(d * 0.55, d * 0.42), chin: at(0, d * 1.05), eyeA: norm(a.x, a.y), eyeB: norm(b.x, b.y) } };
}
