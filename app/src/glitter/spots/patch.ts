/**
 * How the light lies inside one spot (GLU-NEW-1): for the fine work of a skilled hand, the outline of the bright part and how
 * bright it is from the middle out. A small grid round the spot, 0 = not of it, 1 = its glow, 2 = bright, 3 = the brightest,
 * only what hangs together with the middle. Pure.
 */
import { lin, nearestInk, oklab } from './colour';

export interface Patch {
  /** Top left corner and size of one cell, in the pixels of the picture it was read from. */
  x: number;
  y: number;
  s: number;
  w: number;
  h: number;
  /** Levels row by row, run length: the level's digit, the count in base 36, a dot. */
  d: string;
  /** The glitter of the rim where the light there has another colour than the middle. */
  ink2?: string;
  /** A large soft glow: dusted, thickest in the middle, never filled. */
  soft?: true;
  /** A gold thing: its outline is that of the thing, not of a light. */
  gold?: true;
  /** Burnt out to near white in the middle: the radius of that middle, in the same pixels as x and y. */
  white?: number;
}

const PATCH_MOST = 40; // cells from the middle

export function encodeLevels(a: Uint8Array): string {
  let out = '';
  for (let i = 0; i < a.length; ) {
    let j = i + 1;
    while (j < a.length && a[j] === a[i]) j++;
    out += `${a[i]}${(j - i).toString(36)}.`;
    i = j;
  }
  return out;
}

export function decodeLevels(d: string, n: number): Uint8Array {
  const out = new Uint8Array(n);
  let i = 0;
  for (const run of d.split('.')) {
    if (!run || i >= n) continue;
    const level = +run[0];
    const len = parseInt(run.slice(1), 36);
    if (!(len > 0)) continue;
    if (level >= 1 && level <= 3) out.fill(level, i, Math.min(n, i + len));
    i += len;
  }
  return out;
}

export function patchOf(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, spot: { x: number; y: number; r: number; ink: string }, gold: boolean): Patch {
  const R = Math.min(PATCH_MOST, Math.max(4, Math.ceil(spot.r * 3)));
  const cx = Math.round(spot.x), cy = Math.round(spot.y);
  const x0 = Math.max(0, cx - R), y0 = Math.max(0, cy - R), x1 = Math.min(w - 1, cx + R), y1 = Math.min(h - 1, cy + R);
  const pw = x1 - x0 + 1, ph = y1 - y0 + 1;
  const v = (x: number, y: number): number => {
    const i = 4 * (y * w + x);
    return (0.6 * Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) + 0.4 * (0.21 * rgba[i] + 0.72 * rgba[i + 1] + 0.07 * rgba[i + 2])) / 255;
  };
  const isGold = (x: number, y: number): boolean => {
    const i = 4 * (y * w + x), r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    return r > 100 && g > 0.6 * r && g < 0.95 * r && r - b > 0.3 * r;
  };
  let peak = 0;
  const border: number[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const q = Math.hypot(x - spot.x, y - spot.y);
      if (q <= Math.max(1.5, spot.r)) peak = Math.max(peak, v(x, y));
      if (q > R * 0.75) border.push(v(x, y));
    }
  border.sort((a, b) => a - b);
  const around = border[Math.floor(border.length * 0.35)] ?? 0;
  const span = Math.max(0.08, peak - around);
  const level = (x: number, y: number): number => {
    // (round: a wide glow ends in a circle, never at the edge of the square it was read in)
    if (Math.hypot(x - spot.x, y - spot.y) > Math.min(R, gold ? spot.r * 1.55 + 1 : spot.r * 1.8 + 2)) return 0;
    if (gold) return isGold(x, y) ? 3 : 0;
    const t = (v(x, y) - around) / span;
    // the glow reaches only so far: past it, something bright is something else
    return t > 0.75 ? 3 : t > 0.5 ? 2 : t > 0.24 ? 1 : 0;
  };
  // only what hangs together with the middle
  const out = new Uint8Array(pw * ph);
  const seen = new Uint8Array(pw * ph);
  const stack: number[] = [];
  const reach = Math.max(1, spot.r * (gold ? 1 : 0.8));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      if (Math.hypot(x - spot.x, y - spot.y) <= reach && level(x, y) >= 2) {
        const i = (y - y0) * pw + (x - x0);
        stack.push(i);
        seen[i] = 1;
      }
  while (stack.length) {
    const i = stack.pop()!;
    const px = i % pw, py = (i - px) / pw;
    const l = level(px + x0, py + y0);
    out[i] = l;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = px + dx, ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= pw || ny >= ph || seen[ny * pw + nx]) continue;
        const m = level(nx + x0, ny + y0);
        // (never back up from the glow into another bright thing)
        if (m === 0 || (l === 1 && m > 1)) continue;
        seen[ny * pw + nx] = 1;
        stack.push(ny * pw + nx);
      }
  }
  // the rim's own colour (a flame: white-gold in the middle, orange at the edge)
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== 2) continue;
    const x = (i % pw) + x0, y = Math.floor(i / pw) + y0, p = 4 * (y * w + x);
    for (let c = 0; c < 3; c++) sum[c] += lin(rgba[p + c]);
    n++;
  }
  let ink2: string | undefined;
  if (n > 5) {
    const top = Math.max(sum[0], sum[1], sum[2], 1e-6);
    const [L, a, b] = oklab((sum[0] / top) * 0.9, (sum[1] / top) * 0.9, (sum[2] / top) * 0.9);
    const rim = nearestInk(L, a, b);
    if (rim !== spot.ink && Math.hypot(a, b) > 0.07) ink2 = rim;
  }
  const soft = !gold && spot.r > Math.max(w, h) * 0.012;
  // how far the middle is as good as white: the light of the photo itself, which glitter would only dim
  let pale = 0;
  for (let i = 0; i < out.length && !gold; i++) {
    if (!out[i]) continue;
    const x = (i % pw) + x0, y = Math.floor(i / pw) + y0, p = 4 * (y * w + x);
    if (Math.min(rgba[p], rgba[p + 1], rgba[p + 2]) > 212 && Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) > 244) pale++;
  }
  const white = pale >= 4 ? Math.round(Math.sqrt(pale / Math.PI) * 10) / 10 : 0;
  return { x: x0, y: y0, s: 1, w: pw, h: ph, d: encodeLevels(out), ...(ink2 ? { ink2 } : {}), ...(soft ? { soft: true as const } : {}), ...(gold ? { gold: true as const } : {}), ...(white ? { white } : {}) };
}
