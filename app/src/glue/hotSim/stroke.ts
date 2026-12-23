/**
 * One drawn hot-glue stroke as the glue gun study (glue/sim/joint) lays it: the pointer's path and the bead's width become a
 * hand with a gun, and the solver gives the shape. PURE (no DOM, no clock, no randomness): the same stroke gives the same
 * bytes, in a worker as on the page.
 *
 * What a stroke stores today is its points and its width (model/types.ts GlueStroke): no speed. The hand therefore moves at
 * one steady pace and the gun is set so that this pace gives the drawn width; how EVENLY the glue comes down is the skill's
 * (the hand strays, slows and squeezes again, sim/bead/hand.ts).
 */
import { handFrom, type GlueCase, type HandSample } from '../sim/bench';
import type { Gun } from '../sim/bead/material';
import { GOOD_GUN, solveGood } from '../sim/joint/good';
import { heightIn, solveQuick } from '../sim/joint/quick';

/** Bump when a change here or in the solvers changes a shape: kept shapes of an older number are not used. */
export const HOT_SIM_VERSION = 1;
/** Cell of the shapes (mm). */
export const HOT_SIM_CELL = 0.25;
/** Room around the path (mm): a Daycare hand strays, and a lump is wider than the bead. */
const ROOM = 10;
/** The pace of the hand (mm/s) and the squeeze held on the way. */
const PACE = 22, SQUEEZE = 0.6;
/** What the study's gun gives at that squeeze (mm3/s): its `full` is scaled from this. */
const STUDY_FLOW = 100;

export interface StrokeJob {
  /** The path in mm, moved so that its box starts at 0, 0 (the same stroke somewhere else on the card is the same job). */
  pts: [number, number][];
  widthMm: number;
  /** Ladder value 0..1 (model/skill.ts). */
  skill: number;
  seed: number;
}

export interface StrokeShape {
  /** Cells and their size (mm); the grid's corner lies at x0, y0 mm from the path's box corner (negative: the room around). */
  w: number; h: number; cell: number; x0: number; y0: number;
  /** Thickness of the glue (mm). */
  height: Float32Array;
  /** Tips and threads: x, y, z, radius (mm), in the grid's own mm. */
  strands: { pts: [number, number, number, number][] }[];
  /** Air bubbles: x, y, height of the middle, radius (mm). */
  bubbles: number[][];
  /** How it was made. */
  by: 'quick' | 'slow';
}

/** A job from a stroke's points (mm, anywhere): the job and where its box corner was. */
export function strokeJob(ptsMm: readonly (readonly [number, number])[], widthMm: number, skill: number, seed: number): { job: StrokeJob; ox: number; oy: number } {
  let ox = Infinity, oy = Infinity;
  for (const [x, y] of ptsMm) { if (x < ox) ox = x; if (y < oy) oy = y; }
  // (to a hundredth of a mm: a stroke that was only moved is found again)
  const r = (v: number): number => Math.round(v * 100) / 100;
  return { job: { pts: ptsMm.map(([x, y]) => [r(x - ox), r(y - oy)] as [number, number]), widthMm: r(widthMm), skill: r(skill), seed: seed | 0 }, ox, oy };
}

export function jobKey(j: StrokeJob, by: 'quick' | 'slow' = 'quick'): string {
  let h = 2166136261;
  for (const [x, y] of j.pts) { h = Math.imul(h ^ Math.round(x * 100), 16777619); h = Math.imul(h ^ Math.round(y * 100), 16777619); }
  return `${by}|v${HOT_SIM_VERSION}|${HOT_SIM_CELL}|${j.widthMm}|${j.skill}|${j.seed}|${j.pts.length}|${h >>> 0}`;
}

/** The gun that lays a bead `w` mm wide at the hand's pace: the study's gun, with more or less glue per second. */
function gunFor(w: number): Gun {
  // (a bead holds 2/3 of width times height per mm, sim/joint/quick.ts)
  const flow = (2 / 3) * w * heightIn(w, 1) * PACE, k = Math.max(0.05, flow / STUDY_FLOW);
  return { ...GOOD_GUN, full: GOOD_GUN.full * k, stroke: GOOD_GUN.stroke * k };
}

/** The hand of a perfect holder over the path (the skill bends it later), and the sheet it works on. */
export function strokeCase(j: StrokeJob): { c: GlueCase; gun: Gun } {
  const w = Math.max(1, j.widthMm), room = ROOM + w;
  let mx = 0, my = 0, len = 0;
  for (const [x, y] of j.pts) { if (x > mx) mx = x; if (y > my) my = y; }
  const p = j.pts.map(([x, y]) => [x + room, y + room] as [number, number]);
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  const keys: (Partial<HandSample> & { t: number })[] = [{ t: 0, x: p[0][0], y: p[0][1], z: 1.5, trigger: 0 }];
  let t: number;
  if (len < 1) {
    // a dot: the gun is held still for as long as a dab a little wider than the drawn width takes
    const d = 1.15 * w, vol = (Math.PI / 6) * d * d * heightIn(d, 0), flow = (2 / 3) * w * heightIn(w, 1) * PACE;
    const hold = Math.min(2.5, Math.max(0.15, vol / (0.85 * flow)));
    keys.push({ t: 0.1, trigger: 0.7 }, { t: 0.1 + hold, trigger: 0.7 }, { t: 0.16 + hold, trigger: 0 });
    t = 0.16 + hold + 0.6;
    keys.push({ t, z: 1.5 }, { t: t + 0.4, z: 20 });
  } else {
    // (a short wait before the hand moves off: a start lump, but not one much wider than the line that was drawn)
    keys.push({ t: 0.1, trigger: SQUEEZE }, { t: 0.2, x: p[0][0], y: p[0][1] });
    t = 0.2;
    for (let i = 1; i < p.length; i++) {
      const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (d < 1e-6) continue;
      t += d / PACE;
      keys.push({ t, x: p[i][0], y: p[i][1], trigger: SQUEEZE });
    }
    // let go, drift on a little, lift
    const a = p[Math.max(0, p.length - 2)], b = p[p.length - 1], dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ux = (b[0] - a[0]) / dl, uy = (b[1] - a[1]) / dl;
    keys.push({ t: t + 0.05, trigger: 0 }, { t: t + 0.4, x: b[0] + 3 * ux, y: b[1] + 3 * uy, z: 1.5 }, { t: t + 0.8, x: b[0] + 4 * ux, y: b[1] + 4 * uy, z: 20 });
  }
  return { c: { name: 'stroke', what: 'a drawn stroke', w: Math.ceil(mx + 2 * room), h: Math.ceil(my + 2 * room), hand: handFrom(keys) }, gun: gunFor(w) };
}

const roomOf = (j: StrokeJob): number => ROOM + Math.max(1, j.widthMm);

/** The quick shape (a few ms to a few tens of ms): what the live views show. */
export function solveStrokeQuick(j: StrokeJob): StrokeShape {
  const { c, gun } = strokeCase(j), r = solveQuick(c, HOT_SIM_CELL, { skill: j.skill, seed: j.seed, gun });
  return { w: r.w, h: r.h, cell: r.cell, x0: -roomOf(j), y0: -roomOf(j), height: r.height, strands: r.strands, bubbles: r.bubbles, by: 'quick' };
}

/**
 * The slow shape (seconds to a minute): what the photo shows. `tick` is called about once per simulated second and may
 * throw to stop the work.
 */
export function solveStrokeSlow(j: StrokeJob, tick?: (t: number) => void): StrokeShape {
  const { c, gun } = strokeCase(j), r = solveGood(c, HOT_SIM_CELL, { skill: j.skill, seed: j.seed, gun, progress: tick });
  return { w: r.w, h: r.h, cell: r.cell, x0: -roomOf(j), y0: -roomOf(j), height: r.height, strands: r.strands.map((s) => ({ pts: s.pts })), bubbles: r.bubbles, by: 'slow' };
}
