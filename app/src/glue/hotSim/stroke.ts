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
export const HOT_SIM_VERSION = 2;
/** Cell of the shapes (mm). */
export const HOT_SIM_CELL = 0.25;
/** Room around the path (mm): a Daycare hand strays, and a lump is wider than the bead. */
const ROOM = 6;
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
  /**
   * What lies under the stroke, as a key (groundKey): absent = the bare card. Nothing reads the ground itself yet (a stroke
   * with a piece under it keeps today's glue, strokes.ts); the key is here so that, when the solver takes a ground
   * (sim/cross), a laid stroke is laid again as soon as a piece under it moves or changes its thickness or height.
   */
  ground?: string;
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
  return `${by}|v${HOT_SIM_VERSION}|${HOT_SIM_CELL}|${j.widthMm}|${j.skill}|${j.seed}|${j.pts.length}|${h >>> 0}${j.ground ? `|g${j.ground}` : ''}`;
}

/**
 * The key of the ground under a stroke: the pieces whose outline comes within `reach` mm of the stroke's box, each with its
 * outline seen from the stroke's own corner (so a stroke moved together with what is under it stays the same job), the
 * height of its top over the card and of its underside (air under a raised piece), to a hundredth of a mm, in the order
 * they lie. undefined when nothing is near.
 */
export function groundKey(pieces: readonly { rings: readonly (readonly (readonly [number, number])[])[]; mm?: number; under?: number }[], box: readonly [number, number, number, number], reach = 12): string | undefined {
  const [x0, y0, x1, y1] = box, r = (v: number): number => Math.round(v * 100);
  let h = 2166136261, any = false;
  for (const p of pieces) {
    if (!p.rings.some((ring) => ring.some(([x, y]) => x > x0 - reach && x < x1 + reach && y > y0 - reach && y < y1 + reach))) continue;
    any = true;
    h = Math.imul(h ^ r(p.mm ?? 0.3), 16777619);
    h = Math.imul(h ^ r(p.under ?? 0), 16777619);
    for (const ring of p.rings) {
      h = Math.imul(h ^ ring.length, 16777619);
      for (const [x, y] of ring) { h = Math.imul(h ^ r(x - x0), 16777619); h = Math.imul(h ^ r(y - y0), 16777619); }
    }
  }
  return any ? (h >>> 0).toString(36) : undefined;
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
    // (the better the hand, the shorter the wait and the smaller the lump)
    t = 0.2 - 0.06 * Math.min(1, Math.max(0, j.skill));
    keys.push({ t: 0.1, trigger: SQUEEZE }, { t, x: p[0][0], y: p[0][1] });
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

/** A strand at least this thick somewhere (radius, mm) is a pulled tip, a body of glue; thinner ones are threads. */
export const TIP_RADIUS = 0.12;
export const isTip = (s: { pts: readonly (readonly number[])[] }): boolean => s.pts.some((p) => p[3] > TIP_RADIUS);
const TIP_REACH = 1.8, TIP_THIN = 0.15;

/**
 * God-like lays a bead without a mistake, which no hand and no gun can: the same width from start to end, round ends of the
 * same size, no lump, no nub, no ripple. That is not solved but written down: the study's own bead across (a parabola as
 * high as heightIn says, sim/joint/quick.ts) along the drawn path. Quick and slow are the same here. Dots stay the solver's.
 */
function idealBead(j: StrokeJob, by: 'quick' | 'slow'): StrokeShape {
  const wd = Math.max(1, j.widthMm), room = roomOf(j), R = wd / 2, H = heightIn(wd, 1), cell = HOT_SIM_CELL;
  let mx = 0, my = 0;
  for (const [x, y] of j.pts) { if (x > mx) mx = x; if (y > my) my = y; }
  const w = Math.round(Math.ceil(mx + 2 * room) / cell), h = Math.round(Math.ceil(my + 2 * room) / cell), height = new Float32Array(w * h);
  const p = j.pts.map(([x, y]) => [x + room, y + room]);
  for (let n = 1; n < p.length; n++) {
    const a = p[n - 1], b = p[n], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy;
    if (l2 < 1e-12) continue;
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - R) / cell)), i1 = Math.min(w - 1, Math.ceil((Math.max(a[0], b[0]) + R) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - R) / cell)), j1 = Math.min(h - 1, Math.ceil((Math.max(a[1], b[1]) + R) / cell));
    for (let jj = j0; jj <= j1; jj++)
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * cell, y = (jj + 0.5) * cell, t = Math.min(1, Math.max(0, ((x - a[0]) * vx + (y - a[1]) * vy) / l2));
        const d2 = (x - a[0] - vx * t) ** 2 + (y - a[1] - vy * t) ** 2;
        if (d2 >= R * R) continue;
        const v = H * (1 - d2 / (R * R)), k = jj * w + i;
        if (v > height[k]) height[k] = v;
      }
  }
  return { w, h, cell, x0: -room, y0: -room, height, strands: [], bubbles: [], by };
}
const ideal = (j: StrokeJob): boolean => j.skill >= 0.999 && j.pts.length > 1;

/**
 * The pulled tips (the thick strands: what the nozzle drew out of the glue as it left, fallen over or still standing) are
 * part of the glue's shape: they are put into the heights, so every view and the photo show them. Each is a row of round
 * sections, x, y, the height of its middle and its radius; the height under it becomes the top of that tube.
 */
function withTips(s: StrokeShape): StrokeShape {
  let under: Float32Array | null = null;
  for (const strand of s.strands) {
    if (!isTip(strand)) continue;
    under ??= s.height.slice();
    // It lies ON the glue it was pulled from and reaches out over it: drawn out to TIP_REACH times the study's length (at
    // 0.25 mm cells the study's own 2 mm would be lost in the dab), never thinner than TIP_THIN, on the surface under it.
    const o = strand.pts[0], base = under;
    const p = strand.pts.map(([x, y, z, r], n, all) => {
      // (thick where it leaves the glue, drawn thin towards its end)
      const X = o[0] + (x - o[0]) * TIP_REACH, Y = o[1] + (y - o[1]) * TIP_REACH, R = Math.max(TIP_THIN + 0.16 * (1 - n / Math.max(1, all.length - 1)), r);
      const i = Math.min(s.w - 1, Math.max(0, Math.floor(X / s.cell))), j = Math.min(s.h - 1, Math.max(0, Math.floor(Y / s.cell)));
      return [X, Y, Math.max(z, base[j * s.w + i], 0.6 * R), R];
    });
    for (let n = 1; n < p.length; n++) {
      const a = p[n - 1], b = p[n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), R = Math.max(a[3], b[3]);
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - R) / s.cell)), i1 = Math.min(s.w - 1, Math.ceil((Math.max(a[0], b[0]) + R) / s.cell));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - R) / s.cell)), j1 = Math.min(s.h - 1, Math.ceil((Math.max(a[1], b[1]) + R) / s.cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = (i + 0.5) * s.cell, y = (j + 0.5) * s.cell;
          const t = len > 1e-6 ? Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (len * len))) : 0;
          const r = a[3] + (b[3] - a[3]) * t, d2 = (x - a[0] - (b[0] - a[0]) * t) ** 2 + (y - a[1] - (b[1] - a[1]) * t) ** 2;
          if (d2 >= r * r) continue;
          const top = a[2] + (b[2] - a[2]) * t + Math.sqrt(r * r - d2), k = j * s.w + i;
          if (top > s.height[k]) s.height[k] = top;
        }
    }
  }
  return s;
}

/** The quick shape (a few ms to a few tens of ms): what the live views show. */
export function solveStrokeQuick(j: StrokeJob): StrokeShape {
  if (ideal(j)) return idealBead(j, 'quick');
  const { c, gun } = strokeCase(j), r = solveQuick(c, HOT_SIM_CELL, { skill: j.skill, seed: j.seed, gun });
  return withTips({ w: r.w, h: r.h, cell: r.cell, x0: -roomOf(j), y0: -roomOf(j), height: r.height, strands: r.strands, bubbles: r.bubbles, by: 'quick' });
}

/**
 * The slow shape (seconds to a minute): what the photo shows. `tick` is called about once per simulated second and may
 * throw to stop the work.
 */
export function solveStrokeSlow(j: StrokeJob, tick?: (t: number) => void): StrokeShape {
  if (ideal(j)) return idealBead(j, 'slow');
  const { c, gun } = strokeCase(j), r = solveGood(c, HOT_SIM_CELL, { skill: j.skill, seed: j.seed, gun, progress: tick });
  return withTips({ w: r.w, h: r.h, cell: r.cell, x0: -roomOf(j), y0: -roomOf(j), height: r.height, strands: r.strands.map((s) => ({ pts: s.pts })), bubbles: r.bubbles, by: 'slow' });
}
