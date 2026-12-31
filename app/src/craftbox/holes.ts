/**
 * A hole pricked through the paper, painted into a craft box sprite: whatever pierces the card (needle and thread; a
 * needle tool) paints with this. burr: how high the pushed-up rim stands on this side (the reverse has the higher one).
 * For the candle to shine through, a sprite also lists its holes (Sprite.holes; candle/flat.ts paintShine).
 */
import { holeShape } from '../holes/shape';
import { noise, type Canvas } from './canvas';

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
/** How much wider than its thread a needle hole is: hardly, in a sure hand; torn wider in a careless one. */
export const holeOver = (skill: number): number => (skill >= 0.5 ? 1.08 : 1.08 + 0.4 * (0.5 - skill));
/** How much longer than wide it is, along the way the thread pulls. */
const PULLED = 1.18;
/**
 * With the outline of the Holes tool's pin (holes/shape.ts), torn ragged in a careless hand and drawn out where the thread pulls (`along`,
 * radians). d: how wide across, mm. Every view draws this one line.
 */
export function needleShape(d: number, skill: number, seed: number, along: number): NeedleShape {
  const rim = clamp(1 - 2 * skill);
  const shape = holeShape({ x: 0, y: 0, d, t: 'pin', s: 0.72 + 0.28 * skill, n: seed >>> 0 }, { angle: 0, strength: 0.3 });
  const c = Math.cos(along), s = Math.sin(along);
  const ring = shape.ring.map(([u, v]): [number, number] => {
    const a = Math.atan2(v, u), k = 1 + rim * (0.14 * noise(a * 3 + seed, seed * 3, 23) + 0.07 * noise(a * 9, seed * 5, 29));
    const x = k * (u * c + v * s) * PULLED, y = k * (v * c - u * s);
    return [x * c - y * s, x * s + y * c];
  });
  return { ring, lipMm: 0.1 + 0.12 * rim, lip: Math.min(1, 1.7 * rim) };
}

/** What shows through beside the thread: the walls of the hole and the dark under the paper. A warm dark brown-grey, not black (sRGB). */
const IN_HOLE = [0.34, 0.29, 0.25] as const;
/**
 * A needle hole of sewing version 2 from its outline (mm, the canvas's own space): an opening in shade, and in a careless hand a thin pale
 * lip round its torn edge. Under its upper left edge the wall is in shadow and the far wall catches the light, as the lamp usually stands.
 */
export function paintNeedleHole(cv: Canvas, h: NeedleShape): void {
  const ppm = cv.ppm;
  const P = h.ring.map(([x, y]) => [x * ppm - cv.x0, y * ppm - cv.y0]);
  const n = P.length;
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const big = Math.max(1, (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) / 4);
  const wide = Math.max(0.5, h.lipMm * ppm);
  const pad = wide + 2;
  for (let j = Math.max(0, Math.floor(Math.min(...ys) - pad)); j <= Math.min(cv.h - 1, Math.max(...ys) + pad); j++)
    for (let i = Math.max(0, Math.floor(Math.min(...xs) - pad)); i <= Math.min(cv.w - 1, Math.max(...xs) + pad); i++) {
      const x = i + 0.5, y = j + 0.5;
      let inside = false, best = Infinity;
      for (let q = 0, p = n - 1; q < n; p = q++) {
        const [ax, ay] = P[q], [bx, by] = P[p];
        if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
        const dx = bx - ax, dy = by - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
        best = Math.min(best, Math.hypot(x - ax - dx * u, y - ay - dy * u));
      }
      const out = inside ? -best : best;
      const k = j * cv.w + i;
      const t = out / wide;
      const lip = (h.lip > 0 ? 0.45 : 1) * h.lip * clamp((1 - t) * 2) * clamp(out + 1);
      if (lip > 0.08) cv.put(k, 0.9 * lip, [0.93, 0.9, 0.83], 0.13 * lip * (1 - clamp(t)), { gloss: 0, rough: 0.9, op: 0.15 });
      const cover = clamp(0.5 - out), deep = 1;
      if (cover > 0) {
        // (the cut side of the card, on the side away from the lamp; darkest under the near edge)
        // (a clean hole of a good hand keeps its soft shading)
        const toward = (x - mx + (y - my)) / (1.41 * big), wall = clamp((toward - 0.15) * 2) * clamp(1 + (out + 0.3 * big) / (0.12 * big));
        const lit = h.lip > 0 ? 1 + 0.35 * Math.max(-1, Math.min(0, toward)) + 1.5 * wall : 1 + 0.42 * Math.max(-1, Math.min(1, (x - mx + (y - my)) / (1.4 * big)));
        cv.put(k, cover * (h.lip > 0 ? 0.9 : 0.96), [IN_HOLE[0] * lit * deep, IN_HOLE[1] * lit * deep, IN_HOLE[2] * lit * deep], 0.02, { gloss: 0, rough: 1, occ: 0.85, op: 1 });
        cv.top[k] = 0.02;
      }
    }
}

/** (CraftLayer.fitV) The paper pressed in round a needle hole: a little shade on the side by the lamp, a little light across from it. */
export function paintPressed(cv: Canvas, h: NeedleShape): void {
  const ppm = cv.ppm, n = h.ring.length;
  const mx = h.ring.reduce((v, q) => v + q[0], 0) / n, my = h.ring.reduce((v, q) => v + q[1], 0) / n;
  const R = 2 * ppm * (h.ring.reduce((v, q) => v + Math.hypot(q[0] - mx, q[1] - my), 0) / n);
  const cx = mx * ppm - cv.x0, cy = my * ppm - cv.y0;
  for (let j = Math.max(0, Math.floor(cy - R)); j <= Math.min(cv.h - 1, cy + R); j++)
    for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(cv.w - 1, cx + R); i++) {
      const dx = i + 0.5 - cx, dy = j + 0.5 - cy, d = Math.hypot(dx, dy) || 1e-6;
      const w = clamp(2 * (1 - d / R)), toward = (dx + dy) / (1.41 * d);
      if (w * Math.abs(toward) < 0.05) continue;
      cv.put(j * cv.w + i, (toward < 0 ? 0.16 : 0.24) * w * Math.abs(toward), toward < 0 ? [0.25, 0.22, 0.19] : [1, 0.98, 0.94], 0.01, { gloss: 0, rough: 0.9, op: 0.15 });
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
