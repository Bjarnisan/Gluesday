/**
 * A thread of new hot glue (GlueLayer.laid.thread): along the line the hand drew it (hotStringMap.ts, hotEnds.ts: how many, how long and how
 * tangled is the hand's), but as thick at every place as the melt drew it out (draw.ts), with the bends it froze with. How high it lies is
 * worked out where the ground is known (fall.ts). PURE; seeded; mm.
 */
import { mulberry32 } from '../../util/random';
import { drawThread } from './draw';
import { firm } from './melt';

/** Points of a thread lie so far apart, mm. */
export const STEP_MM = 0.25;
/** Half as thick as a hair is, mm: no thinner, or a picture loses it, and no thicker but at its foot. */
const THIN_MM = 0.04, THICK_MM = 0.075;
/** The wide foot of the drawn melt ends so far from the glue: what comes before that is the cone it stands on (foot). */
const FOOT_LEFT_MM = 1;
/** How much thicker than the hair it is `way` mm from the glue it leaves (half, mm): a low cone that melts into the bead. */
export const footMm = (way: number): number => 0.2 * Math.exp(-Math.max(0, way) / 0.3);
/** Over so many mm its end runs out to a point. */
const END_MM = 2.5;
/** So much of its thickness is left `i` points before its end. */
export const endMm = (i: number): number => Math.max(0.2, Math.min(1, (i * STEP_MM) / END_MM) ** 0.6);

export interface Thread {
  pts: [number, number][];
  /** Half its thickness at each point without its foot (footMm), and how it is bent up and down by itself, 1 / mm. */
  r: number[];
  bent: number[];
  /** How stiff it was as it fell, 0..1 (melt.ts firm). */
  firm: number[];
  /** How steeply it leaves the glue. */
  rise: number;
}

/** `curl`: how much it bends (rad / mm), as the line it lies along does. */
export function threadAlong(line: readonly (readonly [number, number])[], seed: number, curl: number): Thread | null {
  const rnd = mulberry32(seed), gauss = (): number => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  // the line at equal steps; its end turns in on itself: what was hot last draws together as it snaps
  const pts: [number, number][] = [[line[0][0], line[0][1]]];
  let left = STEP_MM;
  for (let i = 1; i < line.length; i++) {
    let [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    for (let l = Math.hypot(bx - ax, by - ay); l >= left; l = Math.hypot(bx - ax, by - ay)) {
      ax += ((bx - ax) * left) / l; ay += ((by - ay) * left) / l;
      pts.push([ax, ay]);
      left = STEP_MM;
    }
    left -= Math.hypot(bx - ax, by - ay);
  }
  if (pts.length < 9) return null;
  const tail = Math.min(Math.round((4 + 6 * rnd()) / STEP_MM), pts.length >> 1), way = rnd() < 0.5 ? -1 : 1, tight = 0.15 + 0.9 * rnd() * rnd();
  for (let i = pts.length - tail, a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]); i < pts.length; i++) {
    const u = (i - (pts.length - tail)) / tail;
    a += way * tight * u * u * STEP_MM * 2;
    pts[i] = [pts[i - 1][0] + STEP_MM * Math.cos(a), pts[i - 1][1] + STEP_MM * Math.sin(a)];
  }
  // (a hand lifts off at a few centimetres a second, the faster the further it goes; the trigger is let go by then, so little glue hangs between,
  // and the less the shorter the thread: a long one is what much glue became)
  const n = pts.length, long = (n - 1) * STEP_MM, speed = 0.02 + 0.05 * rnd() + (0.12 * long) / 40;
  const d = drawThread({ speed, most: Math.max(0.006, long / 1000 + 0.002), seed: seed ^ 0x5bd1, neck: (0.0003 + 0.0003 * rnd()) * Math.min(1, 0.5 + long / 20), gap: 0.0012 + 0.001 * rnd(), pieces: 60 });
  const r: number[] = [], stiff: number[] = [];
  for (let i = 0, k = 0, s = d.long[0] * 1000; i < n; i++) {
    while (k < d.long.length - 1 && s < i * STEP_MM + FOOT_LEFT_MM) s += d.long[++k] * 1000;
    r.push(d.r[k] * 1000);
    stiff.push(firm(d.c[k]));
  }
  // (it was drawn out to a point where it snapped)
  for (let i = 0; i < n; i++) r[i] = Math.min(THICK_MM, Math.max(THIN_MM, r[i])) * endMm(n - 1 - i);
  // one side of it froze before the other
  const bent: number[] = [];
  for (let i = 0, b = gauss() * curl * 0.5; i < n; i++) { bent.push(b); b = b * 0.96 + gauss() * curl * Math.sqrt(1 - 0.96 ** 2) * 0.8; }
  return { pts, r, bent, firm: stiff, rise: 0.15 + 0.45 * rnd() };
}
