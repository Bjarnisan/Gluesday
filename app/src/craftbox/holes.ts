/**
 * A hole pricked through the paper, painted into a craft box sprite: whatever pierces the card (needle and thread; a
 * needle tool) paints with this. burr: how high the pushed-up rim stands on this side (the reverse has the higher one).
 * For the candle to shine through, a sprite also lists its holes (Sprite.holes; candle/flat.ts paintShine).
 */
import { noise, type Canvas } from './sprites';

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

/** A pricked hole (or two torn into one): dark in the middle, a little crater of pushed-up fibres round it. */
export function paintHole(cv: Canvas, x: number, y: number, r: number, to: [number, number] | undefined, seed: number, burr: number): void {
  const ppm = cv.ppm;
  const ax = x * ppm - cv.x0, ay = y * ppm - cv.y0;
  const bx = to ? to[0] * ppm - cv.x0 : ax, by = to ? to[1] * ppm - cv.y0 : ay;
  const R = r * ppm * (to ? 1.3 : 1);
  const pad = Math.ceil(R * 2.6) + 1;
  for (let j = Math.max(0, Math.floor(Math.min(ay, by) - pad)); j <= Math.min(cv.h - 1, Math.max(ay, by) + pad); j++)
    for (let i = Math.max(0, Math.floor(Math.min(ax, bx) - pad)); i <= Math.min(cv.w - 1, Math.max(ax, bx) + pad); i++) {
      const dx = bx - ax, dy = by - ay;
      const u = clamp(((i + 0.5 - ax) * dx + (j + 0.5 - ay) * dy) / (dx * dx + dy * dy || 1));
      const ex = i + 0.5 - ax - dx * u, ey = j + 0.5 - ay - dy * u;
      const d = Math.hypot(ex, ey);
      const ang = Math.atan2(ey, ex);
      const rag = 1 + 0.45 * noise(ang * 3 + seed, seed * 7, 11) * 0.5 + 0.2 * noise((i + cv.x0) / 2, (j + cv.y0) / 2, 5) + (to ? 0.5 * noise((i + cv.x0) / (ppm * 0.3), (j + cv.y0) / (ppm * 0.3), 9) : 0);
      const q = d / (R * rag);
      const k = j * cv.w + i;
      const lip = Math.exp(-(((q - 1.5) / 0.55) ** 2));
      if (lip > 0.08) {
        const tuft = 0.65 + 0.35 * noise(ang * 4, seed * 3, 13);
        cv.put(k, 0.34 * lip * tuft * burr, [0.93, 0.91, 0.86], 0.16 * lip * tuft * burr, { gloss: 0, rough: 0.9, op: 0.15 });
      }
      const cover = clamp((1.1 - q) * R * 0.9);
      if (cover > 0) {
        cv.put(k, cover * 0.92, [0.09, 0.075, 0.065], 0.02, { gloss: 0, rough: 1, occ: 0.5, op: 0 });
        cv.top[k] = 0.02;
      }
    }
}
