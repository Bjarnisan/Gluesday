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
export const HOT_SIM_VERSION = 3;
/** Bump when only the quick shape changes (kept slow shapes stay good). */
export const HOT_QUICK_VERSION = 2;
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
  return `${by}|v${HOT_SIM_VERSION}${by === 'quick' ? `q${HOT_QUICK_VERSION}` : ''}|${HOT_SIM_CELL}|${j.widthMm}|${j.skill}|${j.seed}|${j.pts.length}|${h >>> 0}${j.ground ? `|g${j.ground}` : ''}`;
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
    // An unsure hand squeezes and lets go, hurries and lingers on the way: the amount of glue per mm swells and thins along
    // the stroke (Daycare from 0.75 to 1.7 times: never so little that the bead breaks off; Weekend crafter a quarter of that, God-like none), in slow waves of 8 to 20 mm chosen
    // by the seed. It is the hand's PACE that carries it here (the gun evens out a trigger that moves this fast).
    const sway = 0.55 * (1 - Math.min(1, Math.max(0, j.skill))) ** 2, wave = 8 + 12 * unit(j.seed, 1);
    const amount = (s: number): number => {
      const q = s / wave, n = Math.floor(q), f = q - n, e = f * f * (3 - 2 * f);
      return 1 + sway * ((unit(j.seed, 10 + n) * (1 - e) + unit(j.seed, 11 + n) * e) * 2 - 1) * 1.3;
    };
    let way = 0;
    for (let i = 1; i < p.length; i++) {
      const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (d < 1e-6) continue;
      const parts = sway > 0.01 ? Math.max(1, Math.ceil(d / 2)) : 1;
      for (let k = 1; k <= parts; k++) {
        const f = k / parts;
        // (more glue per mm = the same flow for longer over that mm)
        t += ((d / parts) / PACE) * (sway > 0.01 ? Math.min(1.7, Math.max(0.75, 0.1 + amount(way + d * (f - 0.5 / parts)))) : 1);
        keys.push({ t, x: p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, y: p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f, trigger: SQUEEZE });
      }
      way += d;
    }
    // let go, drift on a little, lift
    const a = p[Math.max(0, p.length - 2)], b = p[p.length - 1], dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ux = (b[0] - a[0]) / dl, uy = (b[1] - a[1]) / dl;
    keys.push({ t: t + 0.05, trigger: 0 }, { t: t + 0.4, x: b[0] + 3 * ux, y: b[1] + 3 * uy, z: 1.5 }, { t: t + 0.8, x: b[0] + 4 * ux, y: b[1] + 4 * uy, z: 20 });
  }
  return { c: { name: 'stroke', what: 'a drawn stroke', w: Math.ceil(mx + 2 * room), h: Math.ceil(my + 2 * room), hand: handFrom(keys) }, gun: gunFor(w) };
}

const roomOf = (j: StrokeJob): number => ROOM + Math.max(1, j.widthMm);

/** A number from 0 to 1 that belongs to a seed and a place (no state, the same everywhere). */
function unit(seed: number, n: number): number {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Height (mm) of a shape's own grid at a point (mm), between the cells; 0 outside. */
function at(height: Float32Array, w: number, h: number, cell: number, x: number, y: number): number {
  const u = x / cell - 0.5, v = y / cell - 0.5;
  if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) return 0;
  const i = Math.floor(u), j = Math.floor(v), k = j * w + i, a = u - i, b = v - j;
  return (height[k] * (1 - a) + height[k + 1] * a) * (1 - b) + (height[k + w] * (1 - a) + height[k + w + 1] * a) * b;
}

/**
 * The end of a line: where a hand of some skill lets go, the last of the glue runs out as one piece. The solvers leave it as
 * a row of single drops there (a string of beads); along the last 9 mm of the path and the drift after it the heights are
 * evened ALONG the path (5 mm, the amount stays), fully from Weekend crafter up, not at all at Daycare.
 */
function evenEnd(s: StrokeShape, j: StrokeJob): StrokeShape {
  const much = Math.min(1, Math.max(0, 2 * j.skill));
  if (j.pts.length < 2 || much <= 0) return s;
  const room = -s.x0, e = j.pts[j.pts.length - 1];
  let b = e;
  for (let n = j.pts.length - 2; n >= 0; n--) { b = j.pts[n]; if (Math.hypot(e[0] - b[0], e[1] - b[1]) >= 3) break; }
  const l = Math.hypot(e[0] - b[0], e[1] - b[1]);
  if (l < 1e-6) return s;
  const ux = (e[0] - b[0]) / l, uy = (e[1] - b[1]) / l, ex = e[0] + room, ey = e[1] + room, side = Math.max(1, j.widthMm) + 2, was = s.height.slice();
  for (let jj = 0; jj < s.h; jj++)
    for (let i = 0; i < s.w; i++) {
      const x = (i + 0.5) * s.cell, y = (jj + 0.5) * s.cell, along = (x - ex) * ux + (y - ey) * uy, across = Math.abs(-(x - ex) * uy + (y - ey) * ux);
      if (along < -9 || along > 6 || across > side) continue;
      const q = Math.min(1, (along + 9) / 3), k = much * q * q * (3 - 2 * q);
      let sum = 0, weight = 0;
      for (let g = -10; g <= 10; g++) { const wt = 11 - Math.abs(g); sum += wt * at(was, s.w, s.h, s.cell, x + ux * g * 0.25, y + uy * g * 0.25); weight += wt; }
      const n = jj * s.w + i;
      s.height[n] = was[n] + (sum / weight - was[n]) * k;
    }
  return s;
}

/** A strand at least this thick somewhere (radius, mm) is a pulled tip, a body of glue; thinner ones are threads. */
export const TIP_RADIUS = 0.12;
export const isTip = (s: { pts: readonly (readonly number[])[] }): boolean => s.pts.some((p) => p[3] > TIP_RADIUS);
/** A pulled tip: how far inside the rim it grows out of the glue, and its half width at the point (mm). */
const TIP_ROOT = 1.4, TIP_THIN = 0.14;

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
  // (molten glue turns no sharp corner: every corner of the path is rounded, by about the bead's width, so the ridge of the
  // bead bends round it and there is no crease across the corner)
  const raw = j.pts.map(([x, y]) => [x + room, y + room]), p: number[][] = [raw[0]];
  for (let n = 1; n < raw.length - 1; n++) {
    const a = raw[n - 1], b = raw[n], c = raw[n + 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const t = Math.min(wd, la / 2, lc / 2);
    if (t < 0.2) { p.push(b); continue; }
    const p1 = [b[0] + ((a[0] - b[0]) / la) * t, b[1] + ((a[1] - b[1]) / la) * t], p2 = [b[0] + ((c[0] - b[0]) / lc) * t, b[1] + ((c[1] - b[1]) / lc) * t];
    for (let k = 0; k <= 12; k++) { const f = k / 12, g = 1 - f; p.push([g * g * p1[0] + 2 * g * f * b[0] + f * f * p2[0], g * g * p1[1] + 2 * g * f * b[1] + f * f * p2[1]]); }
  }
  p.push(raw[raw.length - 1]);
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
    // The pulled tip as today's glue has it: the glue itself drawn out to a point where the nozzle left, a teardrop. The
    // study gives the place and the way it fell; the tip grows out of the glue from TIP_ROOT mm inside its rim, as high
    // there as the glue is, a third of the dab wide, and runs to a point a little outside the rim. It melts into the glue
    // (the same join as two beads that cross): no groove beside it, no line on top.
    const o = strand.pts[0], e = strand.pts[strand.pts.length - 1], ls = Math.hypot(e[0] - o[0], e[1] - o[1]), base = under;
    if (ls < 1e-6) continue;
    const ux = (e[0] - o[0]) / ls, uy = (e[1] - o[1]) / ls;
    let out = -1;
    for (let d = 0; d <= 5; d += 0.125) if (at(base, s.w, s.h, s.cell, o[0] + ux * d, o[1] + uy * d) < 0.09) { out = d; break; }
    // (no rim within 5 mm: it fell onto the middle of a big lump and melted away in it)
    if (out < 0) continue;
    const from = Math.max(0, out - TIP_ROOT), L = out - from + 0.5 + 0.6 * Math.min(2.5, ls), sx = o[0] + ux * from, sy = o[1] + uy * from;
    const foot = Math.min(1.1, Math.max(0.45, 0.35 * out)), high = Math.max(0.25, 0.9 * at(base, s.w, s.h, s.cell, sx, sy));
    const i0 = Math.max(0, Math.floor((Math.min(sx, sx + ux * L) - foot) / s.cell)), i1 = Math.min(s.w - 1, Math.ceil((Math.max(sx, sx + ux * L) + foot) / s.cell));
    const j0 = Math.max(0, Math.floor((Math.min(sy, sy + uy * L) - foot) / s.cell)), j1 = Math.min(s.h - 1, Math.ceil((Math.max(sy, sy + uy * L) + foot) / s.cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * s.cell - sx, y = (j + 0.5) * s.cell - sy, along = x * ux + y * uy;
        if (along > L) continue;
        // (behind its root it is round, and lies under the glue's own surface)
        const t = Math.max(0, along) / L, d = along < 0 ? Math.hypot(x, y) : Math.abs(-x * uy + y * ux);
        const wide = Math.max(TIP_THIN, foot * (1 - t) ** 0.8);
        if (d >= wide) continue;
        const end = Math.min(1, (1 - t) / 0.1), tip = high * (0.25 + 0.75 * (1 - t) ** 0.9) * end * end * (3 - 2 * end) * (1 - (d / wide) ** 2), k = j * s.w + i;
        s.height[k] = Math.cbrt(s.height[k] ** 3 + tip ** 3);
      }
  }
  return s;
}

/**
 * The quick shape (a few ms to a few tens of ms): what the live views show until the slow one is there, so it is set to look
 * like the slow one (measured by tests/hotglue/match.mjs): the slow glue stands with a steep rim and a full, rounded back
 * (across nearer half an ellipse than a parabola, no extra skin blur, no settling), a start lump ends in a neck instead of
 * a cone, lumps stand a little higher, and a steady hand's glue lands a little behind the nozzle. A dot keeps some skin.
 */
export function solveStrokeQuick(j: StrokeJob): StrokeShape {
  if (ideal(j)) return idealBead(j, 'quick');
  const { c, gun } = strokeCase(j), s = Math.min(1, Math.max(0, j.skill)), lag = 0.06 * s;
  if (lag > 0) {
    // (the path where the hand was `lag` seconds earlier; the trigger and the height stay in time)
    const was = c.hand;
    let k = 0;
    c.hand = was.map((h) => {
      const t = h.t - lag;
      while (k + 2 < was.length && was[k + 1].t <= t) k++;
      const a = was[k], b = was[k + 1] ?? a, f = Math.min(1, Math.max(0, b.t > a.t ? (t - a.t) / (b.t - a.t) : 0));
      return { ...h, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    });
  }
  const r = solveQuick(c, HOT_SIM_CELL, { skill: j.skill, seed: j.seed, gun, power: [0.35, 0.5], skin: j.pts.length < 2 ? 0.15 : 0, settle: 0, taper: 100, near: 3 - s, cap: 3.3 });
  return withTips(evenEnd({ w: r.w, h: r.h, cell: r.cell, x0: -roomOf(j), y0: -roomOf(j), height: r.height, strands: r.strands, bubbles: r.bubbles, by: 'quick' }, j));
}

/**
 * The slow shape (seconds to a minute): what the photo shows. `tick` is called about once per simulated second and may
 * throw to stop the work.
 */
export function solveStrokeSlow(j: StrokeJob, tick?: (t: number) => void): StrokeShape {
  if (ideal(j)) return idealBead(j, 'slow');
  const { c, gun } = strokeCase(j), r = solveGood(c, HOT_SIM_CELL, { skill: j.skill, seed: j.seed, gun, progress: tick });
  return withTips(evenEnd({ w: r.w, h: r.h, cell: r.cell, x0: -roomOf(j), y0: -roomOf(j), height: r.height, strands: r.strands.map((s) => ({ pts: s.pts })), bubbles: r.bubbles, by: 'slow' }, j));
}
