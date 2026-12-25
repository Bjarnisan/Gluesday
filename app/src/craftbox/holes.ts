/**
 * A hole pricked through the paper, painted into a craft box sprite: whatever pierces the card (needle and thread; a
 * needle tool) paints with this. burr: how high the pushed-up rim stands on this side (the reverse has the higher one).
 * For the candle to shine through, a sprite also lists its holes (Sprite.holes; candle/flat.ts paintShine).
 */
import { holeShape } from '../holes/shape';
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

/** The outline of a needle hole of sewing version 2, mm around its middle (angles turn upward), and its torn lip. */
export interface NeedleShape {
  ring: [number, number][];
  /** How wide the pale lip is (mm) and how much of it shows: 0 from Weekend crafter up. */
  lipMm: number;
  lip: number;
}
/** With the outline of the Holes tool's pin (holes/shape.ts), torn ragged in a careless hand. d: how wide, mm. Every view draws this one line. */
export function needleShape(d: number, skill: number, seed: number): NeedleShape {
  const rim = clamp(1 - 2 * skill);
  const shape = holeShape({ x: 0, y: 0, d, t: 'pin', s: 0.72 + 0.28 * skill, n: seed >>> 0 }, { angle: 0, strength: 0.3 });
  const ring = shape.ring.map(([u, v]): [number, number] => {
    const a = Math.atan2(v, u), k = 1 + rim * (0.14 * noise(a * 3 + seed, seed * 3, 23) + 0.07 * noise(a * 9, seed * 5, 29));
    return [u * k, v * k];
  });
  return { ring, lipMm: 0.14 + 0.24 * rim, lip: Math.min(1, 1.7 * rim) };
}

/** A needle hole of sewing version 2: a dark opening (what is under the paper), and in a careless hand a thin pale lip round its torn edge. */
export function paintNeedleHole(cv: Canvas, x: number, y: number, d: number, skill: number, seed: number): void {
  const ppm = cv.ppm;
  const shape = needleShape(d, skill, seed);
  const ring = shape.ring.map(([u, v]) => ({ a: (Math.atan2(v, u) + 2 * Math.PI) % (2 * Math.PI), r: Math.hypot(u, v) * ppm })).sort((p, q) => p.a - q.a);
  const radius = (a: number): number => {
    let i = 0;
    while (i < ring.length && ring[i].a < a) i++;
    const q = ring[i % ring.length], p = ring[(i + ring.length - 1) % ring.length];
    const span = (q.a - p.a + 2 * Math.PI) % (2 * Math.PI) || 1;
    return p.r + (q.r - p.r) * (((a - p.a + 2 * Math.PI) % (2 * Math.PI)) / span);
  };
  const cx = x * ppm - cv.x0, cy = y * ppm - cv.y0;
  const wide = shape.lipMm * ppm;
  const pad = Math.ceil(Math.max(...ring.map((p) => p.r)) + wide) + 2;
  for (let j = Math.max(0, Math.floor(cy - pad)); j <= Math.min(cv.h - 1, cy + pad); j++)
    for (let i = Math.max(0, Math.floor(cx - pad)); i <= Math.min(cv.w - 1, cx + pad); i++) {
      const dx = i + 0.5 - cx, dy = j + 0.5 - cy, far = Math.hypot(dx, dy);
      const R = radius((Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI));
      const k = j * cv.w + i;
      const t = (far - R) / wide;
      const lip = shape.lip * clamp((1 - t) * 2) * clamp(t * wide + 1);
      if (lip > 0.08) cv.put(k, 0.9 * lip, [0.93, 0.9, 0.83], 0.13 * lip * (1 - clamp(t)), { gloss: 0, rough: 0.9, op: 0.15 });
      const cover = clamp(R - far + 0.5);
      if (cover > 0) {
        cv.put(k, cover * 0.96, [0.11, 0.092, 0.078], 0.02, { gloss: 0, rough: 1, occ: 0.4, op: 1 });
        cv.top[k] = 0.02;
      }
    }
}

/**
 * A hole of the needle tool (px of the canvas's own space, not mm): a small dark point in a ring of pushed-up paper.
 * Cheap on purpose: a picture has thousands.
 */
export function paintPin(cv: Canvas, x: number, y: number, r: number, seed: number): void {
  const ax = x - cv.x0, ay = y - cv.y0;
  const rim = r * 2.2;
  const lift = (r / cv.ppm) * 0.75;
  for (let j = Math.max(0, Math.floor(ay - rim - 1)); j <= Math.min(cv.h - 1, ay + rim + 1); j++)
    for (let i = Math.max(0, Math.floor(ax - rim - 1)); i <= Math.min(cv.w - 1, ax + rim + 1); i++) {
      const dx = i + 0.5 - ax, dy = j + 0.5 - ay;
      const d = Math.hypot(dx, dy);
      const q = d / (r * (1 + 0.14 * noise(Math.atan2(dy, dx) * 2.5 + seed, seed * 3, 17)));
      const k = j * cv.w + i;
      // the pushed-up fibres: highest close to the hole, running out into the sheet
      const lip = Math.exp(-(((q - 1.25) / 0.52) ** 2));
      if (lip > 0.04) cv.put(k, 0.55 * lip, [0.93, 0.92, 0.89], lift * lip, { gloss: 0.08, rough: 0.7, op: 0.25 });
      const cover = clamp((0.7 - q) * r + 0.5);
      if (cover > 0) {
        cv.put(k, cover * 0.66, [0.25, 0.21, 0.17], lift * 0.5, { gloss: 0, rough: 1, occ: 0.6, op: 0 });
        if (cover > 0.5) cv.top[k] = lift * 0.15;
      }
    }
}
