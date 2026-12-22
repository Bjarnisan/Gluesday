/**
 * EXPERIMENT (crumple it): the crease map and the ridge height map of the sheet, in card space.
 * r = print cracked to the white core, g = ridge height (128 = flat), b = bruised print (the darker valley line and the
 * burnished top of a ridge).
 */
import type { CreaseLine } from './data';
import { mulberry } from './sim';

export function creaseMap(lines: CreaseLine[], w: number, h: number, pxW: number, pxH: number, cracking: number): Uint8Array {
  const crack = new Float32Array(pxW * pxH);
  const up = new Float32Array(pxW * pxH);
  const down = new Float32Array(pxW * pxH);
  const bruise = new Float32Array(pxW * pxH);
  const k = pxW / w; // px per mm
  const rnd = mulberry(1234);
  const toPx = ([x, y]: [number, number]): [number, number] => [(x + w / 2) * k, (h / 2 - y) * k];
  const band = (ax: number, ay: number, bx: number, by: number, r: number, put: (i: number, d: number) => void) => {
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r));
    const x1 = Math.min(pxW - 1, Math.ceil(Math.max(ax, bx) + r));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r));
    const y1 = Math.min(pxH - 1, Math.ceil(Math.max(ay, by) + r));
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
        const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
        if (d < r) put(y * pxW + x, d / r);
      }
  };
  for (const line of lines) {
    let wander = 0;
    const P = line.pts.map(toPx);
    const n = P.length - 1;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = P[i];
      const [bx, by] = P[i + 1];
      // a ridge fades out at both ends
      const taper = Math.min(1, (Math.min(i, n - 1 - i) + 0.6) / 2.5);
      const s = line.s * taper;
      const half = (1.2 + 2.2 * s) * k;
      const map = line.mountain ? up : down;
      band(ax, ay, bx, by, half, (j, d) => (map[j] = Math.max(map[j], (1 - d) * (1 - d) * Math.sqrt(s))));
      band(ax, ay, bx, by, 0.55 * k, (j, d) => (bruise[j] = Math.max(bruise[j], (1 - d) * s * (line.mountain ? 0.45 : 0.9))));
      // cracked print: the coating splits in a ragged seam that wanders about the ridge, opening and closing, and sheds flakes
      const c = (s - (line.mountain ? 0.2 : 0.42)) * cracking;
      if (c <= 0) continue;
      const len = Math.hypot(bx - ax, by - ay);
      const nx = -(by - ay) / (len || 1);
      const ny = (bx - ax) / (len || 1);
      const step = 0.22 * k;
      for (let u = 0; u < len; u += step) {
        const patch = Math.sin(u / (2.3 * k) + i * 0.9 + line.pts[0][0]) * Math.sin(u / (0.9 * k) + line.pts[0][1] * 3);
        const open = Math.min(1, c * 1.3 + patch * 0.4);
        wander = Math.max(-0.28 * k, Math.min(0.28 * k, wander + (rnd() - 0.5) * 0.2 * k));
        const cx = ax + ((bx - ax) * u) / len + nx * wander;
        const cy = ay + ((by - ay) * u) / len + ny * wander;
        if (open > 0.12) {
          const thick = Math.max(0.6, (0.02 + rnd() * 0.17 * open) * k);
          const jx = (rnd() - 0.5) * 0.18 * k;
          const jy = (rnd() - 0.5) * 0.18 * k;
          band(cx, cy, cx + ((bx - ax) / len) * step * 1.4 + jx, cy + ((by - ay) / len) * step * 1.4 + jy, thick, (j, d) => (crack[j] = Math.max(crack[j], (1 - d * d) * Math.min(1, 0.25 + open))));
          if (rnd() < 0.3 * open) {
            const off = (rnd() - 0.5) * 1.7 * k * open;
            band(cx + nx * off, cy + ny * off, cx + nx * off + jx, cy + ny * off + jy, Math.max(0.6, rnd() * 0.13 * k), (j, d) => (crack[j] = Math.max(crack[j], (1 - d * d) * (0.3 + rnd() * 0.5))));
          }
        }
      }
    }
  }
  const out = new Uint8Array(pxW * pxH * 4);
  for (let i = 0; i < pxW * pxH; i++) {
    out[i * 4] = Math.round(255 * Math.min(1, crack[i]));
    out[i * 4 + 1] = Math.round(128 + 120 * Math.max(-1, Math.min(1, up[i] - down[i])));
    out[i * 4 + 2] = Math.round(255 * Math.min(1, bruise[i]));
    out[i * 4 + 3] = 255;
  }
  return out;
}
