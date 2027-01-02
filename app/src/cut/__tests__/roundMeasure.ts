/**
 * How round a cut circle is and how it turns, by the measures that were taken on three real paper circles cut by a child (outlines traced from a photo, 2 Jan; docs, CUT-246):
 *
 *   straight   the longest stretch that stays within 0.75 % of the width of its chord, in % of the width (a true circle: 17)
 *   over12/20  corners: places where the edge turns by more than that, from 3.5 % of the width before to as much behind (a true circle turns 4 degrees there)
 *   off        the farthest it is from the circle that fits it best, in % of the width
 *   shape      its width to its height
 */
import { resample, type Ring } from '../../geometry/polygon';

export const REAL = { straight: [26, 26, 30], over20: [2, 1, 1], over12: [12, 10, 9], off: [3.7, 2.2, 1.8], shape: [1, 0.96, 1] };
export interface Measured { straight: number; over12: number; over20: number; off: number; shape: number }

export function measureRound(ring: Ring): Measured {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), W = Math.max(...xs) - Math.min(...xs), H = Math.max(...ys) - Math.min(...ys), wide = (W + H) / 2;
  const p = resample(ring, 0.005 * wide, true), n = p.length, step = 0.005 * wide, at = (i: number): readonly [number, number] => p[(i + n) % n];
  let straight = 0;
  for (let i = 0; i < n; i += 2) for (let j = Math.max(4, Math.floor((straight * wide) / step)); j < n / 2; j++) {
    const a = at(i), b = at(i + j), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    let off = 0;
    for (let k = 1; k < j; k++) off = Math.max(off, Math.abs((at(i + k)[0] - a[0]) * dy - (at(i + k)[1] - a[1]) * dx) / L);
    if (off > 0.0075 * wide) break;
    straight = Math.max(straight, L / wide);
  }
  const k = 7, turn = p.map((b, i) => { const a = at(i - k), c = at(i + k), ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1]; return Math.abs((Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI); }), tops: number[] = [];
  for (let i = 0, last = -99; i < n; i++) {
    let top = true;
    for (let d = 1; d <= k && top; d++) top = turn[i] > turn[(i + n - d) % n] && turn[i] >= turn[(i + d) % n];
    if (top && i - last > k) tops.push(turn[i]), (last = i);
  }
  // (the best circle: least squares, then the middle is moved until the farthest point is nearest)
  let cx = p.reduce((s, q) => s + q[0], 0) / n, cy = p.reduce((s, q) => s + q[1], 0) / n;
  const spread = (x: number, y: number): number => { let lo = Infinity, hi = 0; for (const q of p) { const r = Math.hypot(q[0] - x, q[1] - y); if (r < lo) lo = r; if (r > hi) hi = r; } return (hi - lo) / 2; };
  let off = spread(cx, cy);
  for (let d = 0.04 * wide; d > 0.0005 * wide; d /= 2) for (let moved = true; moved; ) { moved = false; for (const [x, y] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const s = spread(cx + x, cy + y); if (s < off - 1e-9) (off = s), (cx += x), (cy += y), (moved = true); } }
  return { straight: 100 * straight, over12: tops.filter((t) => t > 12).length, over20: tops.filter((t) => t > 20).length, off: (100 * off) / wide, shape: W / H };
}
