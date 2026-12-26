/**
 * STAGE 2, the quick joint hot glue: no film solve and no thread solve, only what the slow one (good.ts) taught.
 *
 *   hand ../bead/hand.ts -> gun ../bead/gun.ts -> glue laid along the path as round stamps
 *
 * What was learned from the slow runs (0.25 mm cells, 140 C, see docs/research/GLUE_SIM_JOINT.md):
 *  - hot glue sets as a cap whose height is 0.31 of its width, for a dab of 37 to 95 mm3 and for a bead alike (SHAPE);
 *  - but no higher than about 2.7 mm however much there is: a big lump lies as a puddle (its weight wins over its skin), so
 *    more glue makes it wider, not higher (CAP);
 *  - a dab is close to half an ellipsoid (steep foot of about 60 degrees), a bead's section close to a parabola;
 *  - so the width follows from the glue that came down nearby: all of it in one place (a dab, the lump at the start of a
 *    line) or spread along the way (a bead). widthOf solves that one equation.
 * A sum of half-ellipsoid stamps along a line gives exactly a parabola across it, and one stamp alone the half ellipsoid:
 * one rule draws both. Volume is kept exactly (each stamp holds its own).
 * "Nearby" is meant on the sheet, not along the path: a bead that crosses an older one, or a hand that comes back, finds
 * that glue and both spread wider there instead of standing on each other.
 *
 * NOT in here (the slow one has them): threads, tips, bubbles, dents, the skirt, the difference between melting into hot glue
 * and lying on cold glue, pressing a piece on, the nozzle ploughing through glue, the droplet after a line.
 * PURE: no clock, no randomness.
 */
import type { GlueCase, HandSample } from '../bench';
import { runGun } from '../bead/gun';
import { humanHand } from '../bead/hand';
import type { Gun } from '../bead/material';
import { falls } from './falls';
import { GOOD_GUN, handSkill, tipChance, wipeChance, TIP_MAX } from './good';
import { handMarks, seeded } from './marks';

/** Height of set glue over its width, while it is small (learned). */
export const SHAPE = 0.315;
/** The height (mm) no lump passes (learned). */
export const CAP = 2.9;
/** A bead is a little flatter for its width than a dab (learned): its height over its width is SHAPE times this. */
export const BEAD = 0.9;
/** How much lower a lump on a bead stays than a lump alone (learned). */
const DRAIN = 0.25;
/** A lump's width falls off into its bead by at most this (mm per mm of path). */
const TAPER_MM = 0.3;
/** The skin evens the surface out over about this (mm). */
const SKIN = 0.25;
/** Less glue than this (mm3) on its own is not laid. */
const SPECK = 0.5;
/** Caps closer together than this (mm) are drawn as one. */
const SAME = 0.4;
/** Glue within this distance (mm) of a point counts as having come down "there"; a bead is glue that goes on to twice this with as much again. */
const NEAR_MM = 3;
/** Longest step along the path between two stamps (mm). */
const STEP = 0.3;
/** Above this (mm) with the trigger let go the glue no longer comes down as a bead (it hangs, or becomes thread). */
const LIFTED = 4;
/** Less glue than this per mm of way (mm2) from a lifted nozzle makes a thread, not a bead. */
const THIN = 0.6;
/** A hanging drop is about this thick (mm2): so much glue per mm it hangs down. */
const BORE = 3;
/** How long the warm glue settles (in units of the film equation on 0.5 mm cells), and the thickness (mm) from which it moves freely. */
const SETTLE = 4, WARM = 1.5;
/** At a clean stop this much (mm3) of the bead's end goes up with the nozzle (learned on the God-like line). */
const CUT = 3.5;
/** The dribble after the trigger is let go makes a tail of this length (mm) at most. */
const TAIL = 1.5;
/** A drop heavier than this (mm3) falls from the nozzle by itself. */
const DROP = 20;
/** The nozzle counts as low under LIFT_LOW + 2 and as gone over LIFT_HIGH + 2.5 mm above the sheet (the slow solver measures from the glue). */
const LIFT_LOW = 2.5, LIFT_HIGH = 4;
/** Above this nozzle height (mm) the falling glue swings, by SWING mm per mm more. */
const HIGH = 4, SWING = 0.12;

export interface QuickOptions {
  skill?: number; seed?: number; gun?: Gun;
  /** for tuning only */ shape?: number; cap?: number; bead?: number; settle?: number;
  /** Other rules than the study's (default: the constants here): the shape across of a lump and of a bead (POWER), the skin's
   *  blur (SKIN, mm), how fast a lump may run out into its bead (TAPER, mm per mm) and what counts as near (NEAR, mm). */
  power?: readonly [number, number]; skin?: number; taper?: number; near?: number;
  /** Let the glue come down as a thread from the leaning nozzle (./falls.ts) instead of straight under it; the number is about how wide it lies (mm).
   *  Not for God-like, whose glue goes where it is meant. */
  thread?: number;
}
export interface QuickResult {
  w: number; h: number; cell: number;
  height: Float32Array;
  /** mm3 that left the gun, and that lie on the sheet. */
  volumeIn: number; volumeOut: number;
  hand: HandSample[];
  /** The factor the heights were scaled by to hold the volume (1 = the caps alone held it). */
  fit: number;
  /** Tips and threads that lie on the glue or the sheet: points x, y, z, radius (mm). Not counted in the volume. */
  strands: { pts: [number, number, number, number][] }[];
  /** Air bubbles: x, y, height of the middle, radius (mm). */
  bubbles: number[][];
}

/** Height (mm) of set glue `w` mm wide: SHAPE w for small ones, bending over to CAP. */
export function heightOf(w: number, shape = SHAPE, cap = CAP): number {
  const a = shape * w;
  return a <= 0 ? 0 : a / (1 + (a / cap) ** 8) ** 0.125;
}

/** The shape across: height H (1 - r^2)^p at r of the half width. A dab is half an ellipsoid (p = 0.5), a bead a parabola (p = 1). */
const POWER = [0.5, 1] as const;
const power = (line: number, pw: readonly [number, number] = POWER): number => pw[0] + (pw[1] - pw[0]) * line;
/** Height (mm) of glue `w` mm wide that is a bead by `line` (0 = a lump alone, 1 = a bead). */
export function heightIn(w: number, line: number, shape = SHAPE, cap = CAP, bead = BEAD): number {
  // a bead is a little flatter, and a lump that sits on a bead drains into it: it stays lower than a lump alone
  return heightOf(w, shape * (1 - (1 - bead) * line), cap * (1 - DRAIN * Math.min(1, 2 * line)));
}

/**
 * Width (mm) of glue of volume `vol` (mm3) within NEAR of a point, that is a bead by `line`.
 * A lump holds (pi/4) w^2 h / (p + 1), a bead B w h per mm, B = 0.785 for p = 0.5 and 2/3 for p = 1.
 */
export function widthOf(vol: number, line: number, shape = SHAPE, cap = CAP, bead = BEAD, near = NEAR_MM, pw: readonly [number, number] = POWER): number {
  const p = power(line, pw), a = ((Math.PI / 4) / (p + 1)) * (1 - line), b = (0.903 - 0.236 * p) * 2 * near * line;
  let lo = 0, hi = 80;
  for (let i = 0; i < 32; i++) {
    const w = 0.5 * (lo + hi);
    if ((a * w * w + b * w) * heightIn(w, line, shape, cap, bead) < vol) lo = w; else hi = w;
  }
  return 0.5 * (lo + hi);
}
/** The last of the points nearest to x, y. */
function nearest(xs: readonly number[], ys: readonly number[], x: number, y: number): number {
  let best = 0, d = Infinity;
  for (let i = 0; i < xs.length; i++) { const e = (xs[i] - x) ** 2 + (ys[i] - y) ** 2; if (e <= d) { d = e; best = i; } }
  return best;
}

export function solveQuick(c: GlueCase, cell: number, o: QuickOptions = {}): QuickResult {
  const gun = o.gun ?? GOOD_GUN, skill = o.skill ?? 1, clean = skill >= 0.999;
  const NEAR = o.near ?? NEAR_MM, FAR = 2 * NEAR, pw = o.power ?? POWER, TAPER = o.taper ?? TAPER_MM;
  const hand: HandSample[] = clean ? c.hand.map((s) => ({ ...s })) : humanHand(c.hand, handSkill(skill), o.seed ?? 1, { strokeSeconds: gun.stroke / gun.full });
  const g = runGun(hand, gun, { endless: clean });
  const nx = Math.round(c.w / cell), ny = Math.round(c.h / cell), height = new Float32Array(nx * ny);
  // the glue as points along the path: x, y, volume
  const px: number[] = [], py: number[] = [], pv: number[] = [];
  // (God-like: what the gun still gives with the trigger let go stays in the nozzle and comes down with the next glue)
  let volumeIn = 0, carry = 0, way = 0, joined = false, stopped = false, lx = -1e9, ly = -1e9, armed = false, swung = 0, plain = 0;
  const rnd = seeded(o.seed ?? 1);
  /** Where the nozzle left the glue: the last point laid before it, and where the hand went next. */
  const lifts: { at: number; tx: number; ty: number; last?: boolean }[] = [], sw: number[] = [];
  // a nozzle held high lets the glue fall as a thread that swings before it lands (two swings that never fall in step) and
  // lands in bunches: a wobble of the path and of the amount, from the height alone (God-like has it too: it is no fault of the hand)
  const ph1 = 6.2832 * rnd(8101), ph2 = 6.2832 * rnd(8102), ph3 = 6.2832 * rnd(8103);
  for (let i = 1; i < hand.length; i++) {
    const a = hand[i - 1], b = hand[i], span = b.t - a.t;
    if (span <= 0) continue;
    const vol = 0.5 * (g.q[i - 1] + g.q[i]) * span, len = Math.hypot(b.x - a.x, b.y - a.y);
    volumeIn += vol;
    const idle = b.trigger <= 0 && a.trigger <= 0;
    // the nozzle leaves: it was low with glue coming, and is now up with the trigger let go (as in the slow solver)
    if (b.z < LIFT_LOW + 2 && g.q[i] > 1) armed = true;
    else if (armed && b.z > LIFT_HIGH + 2.5 && b.trigger <= 0 && px.length) { armed = false; lifts.push({ at: px.length - 1, tx: b.x, ty: b.y }); }
    if (idle && clean) {
      // the clean stop: the last of the bead goes up with the nozzle too (the thread breaks at its thinnest, a little above the glue)
      if (!stopped && px.length) {
        stopped = true;
        const e = px.length - 1;
        let first = e, sum = 0;
        while (first > 0 && Math.hypot(px[first - 1] - px[e], py[first - 1] - py[e]) < 6) first--;
        for (let k = first; k <= e; k++) sum += 1 - Math.hypot(px[k] - px[e], py[k] - py[e]) / 6;
        for (let k = first; k <= e && sum > 0; k++) { const take = Math.min(0.6 * pv[k], (CUT * (1 - Math.hypot(px[k] - px[e], py[k] - py[e]) / 6)) / sum); pv[k] -= take; carry += take; }
      }
      carry += vol; continue;
    }
    stopped = false;
    if (vol <= 0) continue;
    // too little glue for a bead from a nozzle that is up and moving: it is drawn out to a thread and what is left hangs on
    // the nozzle as a drop, which comes down with the next glue
    const zmin = Math.min(a.z, b.z);
    if (zmin > LIFTED && (idle || (len > 1e-6 && vol / len < THIN))) { carry += vol; joined = false; continue; }
    // glue that starts to come from a nozzle held up has to reach the sheet first: until the drop hangs as far down as the
    // nozzle is up, it goes with the nozzle, and lands where the nozzle is by then
    if (zmin <= LIFTED) joined = true;
    else if (!joined) { carry += vol; if (carry / BORE < zmin - 1 && carry < DROP) continue; joined = true; continue; }
    // what still dribbles out low over the sheet after the trigger is let go is laid where the hand goes, as a short tail;
    // further on it stays on the nozzle as a drop (and comes down with the next glue)
    if (!idle) { lx = b.x; ly = b.y; } else if (Math.hypot(b.x - lx, b.y - ly) > TAIL) { carry += vol; continue; }
    const n = Math.max(1, Math.ceil(len / STEP)), up = Math.min(a.z, b.z) - HIGH, ux = len > 1e-6 ? (b.x - a.x) / len : 0, uy = len > 1e-6 ? (b.y - a.y) / len : 0;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, s = way + len * t;
      let x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, v = vol / n + (k === 0 ? carry : 0);
      if (up > 0 && len > 1e-6) {
        const amp = Math.min(1, SWING * up), side = amp * (Math.sin(s / 3.1 + ph1) + 0.6 * Math.sin(s / 1.37 + ph2)) * 0.6;
        x -= uy * side; y += ux * side;
        plain += v; v *= 1 + Math.min(0.4, 0.05 * up) * (0.7 * Math.sin(s / 2.9 + ph3) + 0.3 * Math.sin(s / 1.17 + ph1)); swung += v;
        sw.push(px.length);
      }
      px.push(x); py.push(y); pv.push(v);
    }
    way += len;
    carry = 0;
  }
  // (the bunches take from each other: the amount that fell from high up is the same as without them)
  if (swung > 0) { const f = plain / swung; for (const k of sw) pv[k] *= f; }
  if (o.thread && !clean) {
    // (a lift points at the last glue before it: found again by its place)
    const f = falls(hand, g.q, c.w, c.h, o.thread, gun.hot);
    for (const l of lifts) l.at = nearest(f.x, f.y, px[l.at], py[l.at]);
    px.splice(0, Infinity, ...f.x); py.splice(0, Infinity, ...f.y); pv.splice(0, Infinity, ...f.vol);
    if (!px.length) lifts.length = 0;
  }
  const m = px.length;
  // the points in squares of FAR mm, to find the glue near a point
  const bw = Math.ceil(c.w / FAR) + 2, bh = Math.ceil(c.h / FAR) + 2;
  const bx = (x: number): number => Math.min(bw - 1, Math.max(0, Math.floor(x / FAR) + 1)), by = (y: number): number => Math.min(bh - 1, Math.max(0, Math.floor(y / FAR) + 1));
  const first = new Int32Array(bw * bh).fill(-1), next = new Int32Array(m);
  for (let i = m - 1; i >= 0; i--) { const b = by(py[i]) * bw + bx(px[i]); next[i] = first[b]; first[b] = i; }
  // first what every point finds around it: its width, and where the middle of its lump is
  const pr = new Float32Array(m), sxs = new Float32Array(m), sys = new Float32Array(m), lump = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    let near = 0, far = 0, mx = 0, my = 0;
    const cx = bx(px[i]), cy = by(py[i]);
    for (let v = Math.max(0, cy - 1); v <= Math.min(bh - 1, cy + 1); v++)
      for (let u = Math.max(0, cx - 1); u <= Math.min(bw - 1, cx + 1); u++)
        for (let k = first[v * bw + u]; k >= 0; k = next[k]) {
          const d2 = (px[k] - px[i]) ** 2 + (py[k] - py[i]) ** 2;
          if (d2 <= NEAR * NEAR) { near += pv[k]; mx += pv[k] * px[k]; my += pv[k] * py[k]; } else if (d2 <= FAR * FAR) far += pv[k];
        }
    // a bead or a lump? A bead goes on beyond NEAR with as much glue again; a lump (a dab, the start of a line, a hand that
    // trembles on the spot) has little or nothing around it
    const line = Math.min(1, far / near);
    pr[i] = Math.max(0.5 * widthOf(near, line, o.shape, o.cap, o.bead, NEAR, pw), 0.6 * cell);
    // In a lump the glue is drawn to the middle of the lump (its skin pulls it in): the stamp sits at the middle of the glue
    // nearby, the more so the less that glue is a bead.
    lump[i] = 1 - line;
    // (a speck of glue all on its own is not laid: under SPECK mm3 within NEAR)
    if (near < SPECK) pr[i] = 0;
    sxs[i] = px[i] + (mx / near - px[i]) * lump[i]; sys[i] = py[i] + (my / near - py[i]) * lump[i];
  }
  // ... and that middle is sought six times more (within 1.5 NEAR) from where the neighbours have gone, so that the glue of one lump ends on one spot
  for (let round = 0; round < 6; round++) {
    const ax = Float32Array.from(sxs), ay = Float32Array.from(sys);
    for (let i = 0; i < m; i++) {
      if (lump[i] <= 0.05) continue;
      let wsum = 0, mx = 0, my = 0;
      const cx = bx(px[i]), cy = by(py[i]);
      for (let v = Math.max(0, cy - 1); v <= Math.min(bh - 1, cy + 1); v++)
        for (let u = Math.max(0, cx - 1); u <= Math.min(bw - 1, cx + 1); u++)
          for (let k = first[v * bw + u]; k >= 0; k = next[k])
            if ((ax[k] - ax[i]) ** 2 + (ay[k] - ay[i]) ** 2 <= 2.25 * NEAR * NEAR) { const wk = pv[k] * lump[k]; wsum += wk; mx += wk * ax[k]; my += wk * ay[k]; }
      if (wsum > 0) { const f = Math.min(1, 2 * lump[i]); sxs[i] = ax[i] + (mx / wsum - ax[i]) * f; sys[i] = ay[i] + (my / wsum - ay[i]) * f; }
    }
  }
  const rf = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    // one lump is one shape: all the glue that ended on one spot makes one cap there, as wide as that much glue lies
    let R = pr[i];
    if (lump[i] > 0.05) {
      const cx = bx(px[i]), cy = by(py[i]);
      let all = 0;
      for (let v = Math.max(0, cy - 1); v <= Math.min(bh - 1, cy + 1); v++)
        for (let u = Math.max(0, cx - 1); u <= Math.min(bw - 1, cx + 1); u++)
          for (let k = first[v * bw + u]; k >= 0; k = next[k])
            if ((sxs[k] - sxs[i]) ** 2 + (sys[k] - sys[i]) ** 2 <= 1) all += pv[k];
      const f = Math.min(1, 2 * lump[i]);
      R += (Math.max(R, 0.5 * widthOf(all, 1 - lump[i], o.shape, o.cap, o.bead, NEAR, pw)) - R) * f;
    }
    rf[i] = R;
  }
  // a lump runs out into its bead: along the path the width may fall by TAPER mm per mm at most (no ball stuck on a string)
  for (let i = 1; i < m; i++) { const d = Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1]); if (d < NEAR) rf[i] = Math.max(rf[i], rf[i - 1] - TAPER * d); }
  for (let i = m - 2; i >= 0; i--) { const d = Math.hypot(px[i] - px[i + 1], py[i] - py[i + 1]); if (d < NEAR) rf[i] = Math.max(rf[i], rf[i + 1] - TAPER * d); }
  // every point is one cap of its own width and height; the glue is the highest of them (one lump is one shape, a bead is a
  // row of caps that run into each other). Caps that lie beside each other hold more than came down (a hand that wanders
  // makes a wide heap of them): all are narrowed together until they hold the glue, at most three times.
  let volumeOut = 0;
  for (let i = 0; i < m; i++) if (rf[i] > 0) volumeOut += pv[i];
  // caps that would stand on nearly the same spot (a hand that waits lays hundreds) are drawn once: the highest of each
  // square of SAME mm
  const keep = new Map<number, number>(), kx = Math.ceil(c.w / SAME) + 4, hi = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    if (rf[i] <= 0) continue;
    const key = Math.floor(sys[i] / SAME + 2) * kx + Math.floor(sxs[i] / SAME + 2), was = keep.get(key);
    hi[i] = heightIn(2 * rf[i], 1 - lump[i], o.shape, o.cap, o.bead);
    if (was === undefined || hi[i] > hi[was]) keep.set(key, i);
  }
  const caps = Array.from(keep.values()).sort((a, b) => a - b);
  let narrow = 1;
  for (let round = 0; round < 3; round++) {
    if (round) height.fill(0);
    for (const i of caps) {
      const sx = sxs[i], sy = sys[i], R = Math.max(rf[i] * narrow, 0.6 * cell), line = 1 - lump[i], p = power(line, pw), H = heightIn(2 * R, line, o.shape, o.cap, o.bead);
      const i0 = Math.max(0, Math.floor((sx - R) / cell)), i1 = Math.min(nx - 1, Math.floor((sx + R) / cell));
      const j0 = Math.max(0, Math.floor((sy - R) / cell)), j1 = Math.min(ny - 1, Math.floor((sy + R) / cell));
      for (let j = j0; j <= j1; j++)
        for (let q = i0; q <= i1; q++) {
          const d2 = ((q + 0.5) * cell - sx) ** 2 + ((j + 0.5) * cell - sy) ** 2;
          if (d2 < R * R) { const u = 1 - d2 / (R * R), v = H * (p >= 0.999 ? u : p <= 0.501 ? Math.sqrt(u) : u ** p), k = j * nx + q; if (v > height[k]) height[k] = v; }
        }
    }
    let held = 0;
    for (let k = 0; k < height.length; k++) held += height[k];
    held *= cell * cell;
    if (held <= 0 || Math.abs(volumeOut / held - 1) < 0.04) break;
    narrow *= (volumeOut / held) ** 0.4;
  }
  // the skin evens out what is left of the single stamps (a blur of about SKIN mm that keeps the volume)
  const passes = Math.round(((o.skin ?? SKIN) / cell) ** 2 * 2), tmp = new Float32Array(nx * ny);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; tmp[k] = 0.25 * ((i > 0 ? height[k - 1] : height[k]) + 2 * height[k] + (i < nx - 1 ? height[k + 1] : height[k])); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; height[k] = 0.25 * ((j > 0 ? tmp[k - nx] : tmp[k]) + 2 * tmp[k] + (j < ny - 1 ? tmp[k + nx] : tmp[k])); }
  }
  settle(height, nx, ny, cell, o.settle ?? SETTLE);
  // all the glue that came down is there: the heights are scaled to hold exactly its volume
  let sum = 0;
  for (let k = 0; k < height.length; k++) sum += height[k];
  const fit = sum > 0 ? volumeOut / (sum * cell * cell) : 1;
  for (let k = 0; k < height.length; k++) height[k] *= fit;
  // What a hand that is not God-like leaves behind, as ready shapes chosen by the seed and the skill (the slow solver grows
  // them; here they are only put on): a dent where the nozzle left, a skirt, bubbles (./marks.ts), a pulled tip that fell
  // over, or a thread to where the hand went next when it was not wiped off.
  const strands: { pts: [number, number, number, number][] }[] = [];
  let bubbles: number[][] = [];
  if (!clean && m > 0) {
    const top = (x: number, y: number): number => (x >= 0 && y >= 0 && x < c.w && y < c.h ? height[Math.min(ny - 1, Math.floor(y / cell)) * nx + Math.min(nx - 1, Math.floor(x / cell))] : 0);
    if (!lifts.length || lifts[lifts.length - 1].at < m - 1) lifts.push({ at: m - 1, tx: px[m - 1], ty: py[m - 1], last: true });
    bubbles = handMarks(height, nx, ny, cell, skill, rnd, lifts.filter((l) => !l.last).map((l) => [sxs[l.at], sys[l.at]]));
    for (let n = 0; n < lifts.length; n++) {
      const l = lifts[n], x0 = sxs[l.at], y0 = sys[l.at];
      if (rf[l.at] <= 0) continue;
      if (rnd(3000 + n + 1) < tipChance(skill)) {
        const keep = TIP_MAX * (0.4 + 0.6 * rnd(3500 + n)), r0 = Math.cbrt((3 * keep) / (4 * Math.PI)), len = 4 * r0;
        let ux = l.tx - px[l.at], uy = l.ty - py[l.at];
        const ul = Math.hypot(ux, uy);
        if (ul < 0.05) { const ang = 6.2832 * rnd(5000 + n + 1); ux = Math.cos(ang); uy = Math.sin(ang); } else { ux /= ul; uy /= ul; }
        const pts: [number, number, number, number][] = [];
        for (let k = 0; k <= 4; k++) { const t = k / 4, x = x0 + ux * len * t, y = y0 + uy * len * t, rad = r0 * (1 - t) + 0.02 * t; pts.push([x, y, top(x, y) + rad * (1 - 0.6 * (1 - t)), rad]); }
        strands.push({ pts });
      } else if (!l.last && rnd(n + 1) >= wipeChance(skill) && l.at + 1 < m) {
        // not wiped off: the thread lies from here to where the next glue came down, in a slack bow
        const x1 = px[l.at + 1], y1 = py[l.at + 1], d = Math.hypot(x1 - x0, y1 - y0), bow = (rnd(6000 + n) - 0.5) * 0.3 * d, r = 0.03 + 0.03 * rnd(6100 + n);
        if (d < 2) continue;
        const pts: [number, number, number, number][] = [];
        for (let k = 0; k <= 12; k++) { const t = k / 12, s = Math.sin(Math.PI * t), x = x0 + (x1 - x0) * t - ((y1 - y0) / d) * bow * s, y = y0 + (y1 - y0) * t + ((x1 - x0) / d) * bow * s; pts.push([x, y, top(x, y) + r, r]); }
        strands.push({ pts });
      }
    }
  }
  return { w: nx, h: ny, cell, height, volumeIn, volumeOut, hand, fit, strands, bubbles };
}

/**
 * The warm glue settles: its skin pulls the surface towards even curvature (a thin film under surface tension,
 * dh/dt = -div(m grad(lap h))). Bumps shorter than about the bead's own width go, the larger swells stay. The glue moves only
 * where it is thick, m = min(1, (h / WARM)^3): thick glue stays warm longest, and the thin foot has set on the sheet, so the
 * outline is held. Nothing crosses into dry cells: the volume is kept. Worked on cells of about 0.5 mm (the bumps in question
 * are 1.5 to 3 mm long), and what it moved is added to the fine cells.
 */
export function settle(height: Float32Array, nx: number, ny: number, cell: number, time: number): void {
  if (time <= 0) return;
  const f = Math.max(1, Math.round(0.5 / cell)), cx = Math.ceil(nx / f), cy = Math.ceil(ny / f), n = cx * cy;
  const H = new Float32Array(n), was = new Float32Array(n);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) H[Math.floor(j / f) * cx + Math.floor(i / f)] += height[j * nx + i];
  const wet: number[] = [];
  for (let k = 0; k < n; k++) { H[k] /= f * f; was[k] = H[k]; const i = k % cx, j = (k - i) / cx; if (H[k] > 0.02 && i > 0 && j > 0 && i < cx - 1 && j < cy - 1) wet.push(k); }
  if (!wet.length) return;
  const p = new Float32Array(n), m = new Float32Array(n), dt = 0.02, steps = Math.round(time / dt);
  for (let s = 0; s < steps; s++) {
    for (const k of wet) { const a = H[k] / WARM; m[k] = a >= 1 ? 1 : a * a * a; p[k] = 4 * H[k] - H[k - 1] - H[k + 1] - H[k - cx] - H[k + cx]; }
    // (a dry neighbour has m = 0: nothing flows to it; every flow is taken from one cell and given to the other)
    for (const k of wet) {
      const r = k + 1, d = k + cx;
      if (m[r] > 0) { const q = dt * Math.min(m[k], m[r]) * (p[r] - p[k]); H[k] += q; H[r] -= q; }
      if (m[d] > 0) { const q = dt * Math.min(m[k], m[d]) * (p[d] - p[k]); H[k] += q; H[d] -= q; }
    }
  }
  // what moved, spread smoothly over the fine cells (only where there is glue; never below the sheet)
  for (let k = 0; k < n; k++) was[k] = H[k] - was[k];
  for (let j = 0; j < ny; j++) {
    const gy = Math.min(cy - 1, Math.max(0, (j + 0.5) / f - 0.5)), j0 = Math.min(cy - 2, Math.floor(gy)), fy = cy > 1 ? gy - j0 : 0;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (height[k] <= 0) continue;
      const gx = Math.min(cx - 1, Math.max(0, (i + 0.5) / f - 0.5)), i0 = Math.min(cx - 2, Math.floor(gx)), fx = cx > 1 ? gx - i0 : 0, a = Math.max(0, j0) * cx + Math.max(0, i0);
      const d = (was[a] * (1 - fx) + was[a + 1] * fx) * (1 - fy) + (was[a + cx] * (1 - fx) + was[a + cx + 1] * fx) * fy;
      height[k] = Math.max(0, height[k] + d);
    }
  }
}

/**
 * How long the highlight runs unbroken along a bead that lies along x: the ridge (highest point of every column) counts as
 * one stretch of highlight while its slope stays under `flat`. Returns the longest and the mean stretch (mm).
 */
export function glint(height: Float32Array, nx: number, cell: number, flat = 0.05): { longest: number; mean: number } {
  const ny = Math.round(height.length / nx), ridge = new Float32Array(nx), span = Math.max(1, Math.round(0.5 / cell));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (height[j * nx + i] > ridge[i]) ridge[i] = height[j * nx + i];
  let run = 0, longest = 0, sum = 0, runs = 0;
  const end = (): void => { if (run * cell >= 1) { sum += run * cell; runs++; if (run * cell > longest) longest = run * cell; } run = 0; };
  for (let i = span; i < nx - span; i++) {
    if (ridge[i] > 0.3 && Math.abs(ridge[i + span] - ridge[i - span]) / (2 * span * cell) < flat) run++; else end();
  }
  end();
  return { longest, mean: runs ? sum / runs : 0 };
}

/** How far a quick result is from a slow one on the same grid: tops, and the mean distance between the outlines (mm). */
export function compare(quick: Float32Array, slow: Float32Array, nx: number, cell: number): { topQuick: number; topSlow: number; outline: number; areaQuick: number; areaSlow: number } {
  let tq = 0, ts = 0, aq = 0, as = 0, xor = 0, rim = 0;
  const wet = (v: number): boolean => v > 0.1;
  for (let k = 0; k < slow.length; k++) {
    if (quick[k] > tq) tq = quick[k];
    if (slow[k] > ts) ts = slow[k];
    const a = wet(quick[k]), b = wet(slow[k]);
    if (a) aq++;
    if (b) as++;
    if (a !== b) xor++;
    if (b && k % nx > 0 && k % nx < nx - 1 && k >= nx && k < slow.length - nx && !(wet(slow[k - 1]) && wet(slow[k + 1]) && wet(slow[k - nx]) && wet(slow[k + nx]))) rim++;
  }
  // (cells that differ, spread along the slow outline: the mean distance between the two outlines)
  return { topQuick: tq, topSlow: ts, outline: rim > 0 ? (xor * cell) / rim : 0, areaQuick: aq * cell * cell, areaSlow: as * cell * cell };
}
