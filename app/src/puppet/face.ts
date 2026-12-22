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

/** Tongue pink or mouth red: orange and brown fur has far less blue than green. */
const isPink = (data: Uint8ClampedArray, i: number): boolean => {
  const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
  return r > 110 && r - g > 40 && b > g - 8;
};

/**
 * The open mouth under the nose: the biggest patch of pink or red (a tongue) together with the dark round it, as distances
 * from between the eyes: down the face to its top and bottom, and half its width. Null without a tongue.
 */
function openMouth(data: Uint8ClampedArray, lum: Float32Array, on: Uint8Array, w: number, h: number, a: Blob, b: Blob): { top: number; lip: number; bottom: number; half: number } | null {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
  const kind = new Uint8Array(w * h); // 1 dark, 2 pink
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const along = (x: number, y: number): number => (x - mx) * ux + (y - my) * uy;
  const down = (x: number, y: number): number => -(x - mx) * uy + (y - my) * ux;
  const reach = Math.ceil(d * 2);
  for (let y = Math.max(0, Math.round(my) - reach); y < Math.min(h, my + reach); y++)
    for (let x = Math.max(0, Math.round(mx) - reach); x < Math.min(w, mx + reach); x++) {
      const i = y * w + x, dn = down(x, y);
      if (!on[i] || dn < d * 0.5 || dn > d * 1.8 || Math.abs(along(x, y)) > d * 0.8) continue;
      if (isPink(data, i)) kind[i] = 2;
      // the inside of the mouth: black, or a dim red that is not bright enough to count as tongue
      else if (lum[i] < 60 || (lum[i] < 115 && data[i * 4] - data[i * 4 + 1] > 20 && data[i * 4 + 2] > data[i * 4 + 1] - 8)) kind[i] = 1;
    }
  const seen = new Uint8Array(w * h);
  let best: { pink: number; top: number; lip: number; bottom: number; half: number } | null = null;
  for (let start = 0; start < w * h; start++) {
    if (kind[start] !== 2 || seen[start]) continue;
    let pink = 0, top = Infinity, lip = Infinity, bottom = -Infinity, half = 0;
    const todo = [start];
    seen[start] = 1;
    while (todo.length) {
      const i = todo.pop()!;
      const x = i % w, y = (i - x) / w;
      // the tongue gives the height; the dark corners of the mouth give the width too
      half = Math.max(half, Math.abs(along(x, y)));
      // the highest of the mouth in the middle, dark or pink: the upper lip
      if (Math.abs(along(x, y)) < d * 0.25) lip = Math.min(lip, down(x, y));
      if (kind[i] === 2) {
        pink++;
        top = Math.min(top, down(x, y));
        bottom = Math.max(bottom, down(x, y));
      }
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < w * h && kind[j] && !seen[j]) {
          seen[j] = 1;
          todo.push(j);
        }
    }
    if (pink >= Math.max(6, d * d * 0.03) && (!best || pink > best.pink)) best = { pink, top, lip, bottom, half };
  }
  return best;
}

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
  // how much tongue-coloured there is, ready to be summed over any square
  const pink = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) pink[(y + 1) * (w + 1) + x + 1] = (on[y * w + x] && isPink(data, y * w + x) ? 1 : 0) + pink[y * (w + 1) + x + 1] + pink[(y + 1) * (w + 1) + x] - pink[y * (w + 1) + x];
  const pinkIn = (x0: number, y0: number, x1: number, y1: number): number => {
    const l = Math.max(0, Math.round(x0)), t = Math.max(0, Math.round(y0)), r = Math.min(w, Math.round(x1)), m = Math.min(h, Math.round(y1));
    return r > l && m > t ? (pink[m * (w + 1) + r] - pink[t * (w + 1) + r] - pink[m * (w + 1) + l] + pink[t * (w + 1) + l]) / ((r - l) * (m - t)) : 0;
  };
  let best: { a: Blob; b: Blob; n: Blob; score: number } | null = null;
  for (const a of found)
    for (const b of found) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (dx <= 0 || d < sw * 0.04 || d > sw * 0.6 || Math.abs(dy) > dx * 0.45) continue;
      const alike = Math.min(a.r, b.r) / Math.max(a.r, b.r);
      if (alike < 0.55 || Math.max(a.r, b.r) > d * 0.3) continue;
      // below the middle of the eyes, square to the line between them
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // an open mouth below this pair says they are eyes; a pink nose is no dark spot, so then one is assumed
      const tongue = pinkIn(mx - d * 0.35, my + d * 0.6, mx + d * 0.35, my + d * 1.35);
      const nose: Blob = { x: mx - (dy / d) * d * 0.55, y: my + (dx / d) * d * 0.55, r: a.r, score: (a.score + b.score) / 4 };
      for (const n of tongue > 0.08 ? [...found, nose] : found) {
        if (n === a || n === b) continue;
        const along = ((n.x - mx) * dx + (n.y - my) * dy) / d, down = (-(n.x - mx) * dy + (n.y - my) * dx) / d;
        if (down < d * 0.35 || down > d * 1.25 || Math.abs(along) > d * 0.3) continue;
        const score =
          (Math.sqrt(a.score * b.score) + n.score * 0.7) *
          // (the sizes of the spots come in steps: two eyes of one face are often found a step apart)
          Math.sqrt(alike) *
          (1 + 6 * Math.min(tongue, 0.2)) *
          (1 - Math.abs(along) / d) *
          (1 - Math.abs(dy) / dx) *
          (1 - 0.35 * Math.abs(my - (y0 + sh * 0.35)) / sh) *
          (1 - 0.35 * Math.abs(mx - (x0 + sw / 2)) / sw);
        if (!best || score > best.score) best = { a, b, n, score };
      }
    }
  const norm = (x: number, y: number): P => [clamp(x / w), clamp(y / h)];
  // a tongue under a dark nose says more about where the mouth is than the distance between the eyes does
  const open = best && openMouth(data, lum, on, w, h, best.a, best.b);
  if (best && open) {
    const { a, b } = best;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
    // measured from between the eyes, so that the two ends are as far to either side as the eyes are
    const at = (along: number, down: number): P => norm((a.x + b.x) / 2 + ux * along - uy * down, (a.y + b.y) / 2 + uy * along + ux * down);
    // the cut runs above the tongue
    const half = Math.min(d * 0.85, Math.max(d * 0.45, open.half + d * 0.08));
    // (the top of a tongue is in the shade of the upper lip and reads as dark: the line goes a little above what reads as pink)
    const line = Math.max(d * 0.62, Math.min(open.top - d * 0.1, open.lip));
    return { found: true, face: { left: at(-half, line), right: at(half, line), chin: at(0, Math.max(open.bottom + d * 0.22, line + d * 0.55)), eyeA: norm(a.x, a.y), eyeB: norm(b.x, b.y) } };
  }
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
