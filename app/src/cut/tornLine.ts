/**
 * The second line of a tear (references/research/EDGE_SIMULATION.md). A sheet of paper does not part along one line: the
 * front skin and the back skin tear along two lines and the sheet splits into layers between them. The kept piece shows its
 * pale core in the gap. torn.ts makes the outline (the outermost skin); this file makes how far BEHIND it the printed skin ends.
 *
 * Measured on two real photos (EDGE_SIMULATION.md A2): the lines share their large shape (r .90-.99) and hardly their fine
 * detail (r -.04-.25); the gap varies with SD / mean .46-.59 and swells and pinches over 1 to 3 band widths.
 *
 * Everything here is periodic in arc length (the ring closes without a seam) and deterministic for a seed.
 */
import { LoopFbm } from '../geometry/noise';
import { getPaperGrain } from '../model/grain';
import type { PaperTypeId } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';
import { atLevel, type Level7 } from './scale';

/** Mean spacing (mm) and relaxation length (mm) of the sideways skips of a tear: a clump of fibres comes out at once. */
const SKIP_EVERY_MM = 0.25;
const SKIP_RELAX_MM = 1.1;

/**
 * Fine fibre skips along a ring of n samples `ds` apart (mm): Laplace-distributed jumps (fat tails) that relax back. SD about
 * 2.1 x `meanMm`. The recursion is run up over the end of the ring first, so it closes.
 * `lean`: fibres pull out at a slant, each clump at its own. Without it a jump is over within one sample and stands up as a wall with a
 * flat top: a side of a card was a row of square steps. (The tear of the envelope page is drawn small and keeps its own.)
 */
export function fibreSkips(seed: number, n: number, ds: number, meanMm: number, lean = false): Float64Array {
  const out = new Float64Array(n);
  if (!(meanMm > 0) || n < 2) return out;
  const r = mulberry32(seed);
  const p = Math.min(1, ds / SKIP_EVERY_MM);
  const kick = new Float64Array(n), slant = mulberry32(seed ^ 0x5bd1e995);
  for (let i = 0; i < n; i++) {
    if (r() < p) {
      const u = r();
      const jump = (r() < 0.5 ? 1 : -1) * Math.min(4, -Math.log(1 - u * 0.999)) * meanMm;
      if (!lean) {
        kick[i] = jump;
        continue;
      }
      // (from nearly upright to a long ramp, and no ramp is a ruler line: every sample takes a share of its own)
      const over = Math.max(1, Math.round((Math.abs(jump) * (0.35 + 1.5 * slant())) / ds)), share = Array.from({ length: over }, () => 0.15 + slant()), all = share.reduce((a, b) => a + b, 0);
      for (let j = 0; j < over; j++) kick[(i + j) % n] += (jump * share[j]) / all;
    }
  }
  const k = Math.exp(-ds / SKIP_RELAX_MM);
  let y = 0;
  for (let i = Math.max(0, n - Math.ceil((6 * SKIP_RELAX_MM) / ds)); i < n; i++) y = y * k + kick[i];
  for (let i = 0; i < n; i++) out[i] = y = y * k + kick[i];
  return out;
}

/** Two passes (forward, backward) of a periodic exponential filter of length `ell` samples. */
function relaxLoop(v: Float64Array, ell: number): void {
  const n = v.length;
  const a = 1 - Math.exp(-1 / Math.max(1e-6, ell));
  const lap = Math.min(n, Math.ceil(5 * ell));
  let y = v[(n - lap) % n];
  for (let i = n - lap; i < n; i++) y += (v[i] - y) * a;
  for (let i = 0; i < n; i++) v[i] = y += (v[i] - y) * a;
  y = v[(lap - 1) % n];
  for (let i = lap - 1; i >= 0; i--) y += (v[i] - y) * a;
  for (let i = n - 1; i >= 0; i--) v[i] = y += (v[i] - y) * a;
}

/** Share of the length of a tear where the BACK skin came away instead of the front one, on average. */
export const BACK_SHARE = 1 / 3;
/** One back-side stretch per this much tear (mm); a ring much shorter is of one kind all the way round. */
const BACK_CYCLE_MM = 95;
/** The two skins meet where front and back swap: the gap closes over this distance (mm) on either side. */
const SWAP_MM = 1.7;
/** With `wide`: a wide band runs out over this much instead (mm, times 0.6 to 1.6): closed in SWAP_MM it looked chopped off. */
const WIDE_SWAP_MM = 5;

/**
 * Which skin is missing along the ring (owner 22 Dec: "it shouldn't always be front side ripping off. Sometimes it's the back
 * side"). `back` 1 = the front skin runs to the outline and the back is gone: print to the very edge, a thinner strip.
 * Long stretches of one kind that swap where the hand takes a new grip (the nearest pull boundary); `open` falls to 0 at each swap;
 * `swapMm` is the distance along the tear to the nearest one (at most 3 mm). `taperMm`: how far the pale band takes to close.
 */
export function tornKinds(seed: number, n: number, ds: number, pulls: readonly number[], taperMm = SWAP_MM): { back: Uint8Array; open: Float64Array; swapMm: Float64Array } {
  const back = new Uint8Array(n), open = new Float64Array(n).fill(1), swapMm = new Float64Array(n).fill(3);
  const r = mulberry32((seed ^ 0x6a09e667) >>> 0);
  const L = n * ds;
  const count = Math.floor(L / BACK_CYCLE_MM + r());
  if (L < 0.5 * BACK_CYCLE_MM || count < 1) {
    if (r() < BACK_SHARE) back.fill(1);
    return { back, open, swapMm };
  }
  const snap = (at: number) => {
    let best = at, d = 5 / ds;
    for (const p of pulls) {
      const e = Math.abs(((p - at + 1.5 * n) % n) - 0.5 * n);
      if (e < d) { d = e; best = p; }
    }
    return ((Math.round(best) % n) + n) % n;
  };
  const off = r() * n, cell = n / count;
  for (let q = 0; q < count; q++) {
    const at = off + (q + 0.35 * r()) * cell, len = cell * BACK_SHARE * (0.55 + 0.9 * r());
    const a = snap(at % n), b = snap((at + len) % n);
    const m = (b - a + n) % n;
    // (both ends snapped to the same pull, or past each other: keep the unsnapped length)
    const k = m < 0.4 * len || m > 1.8 * len ? Math.round(len) : m;
    for (let i = 0; i < k; i++) back[(a + i) % n] = 1;
    const w = Math.ceil(3 / ds);
    for (const c of [a, a + k]) {
      // (not from r: the kinds must fall the same with and without a longer taper)
      const taper = taperMm > SWAP_MM ? taperMm * (0.6 + mulberry32((seed ^ (0x51ed270b + c)) >>> 0)()) : SWAP_MM;
      const far = Math.min(n >> 1, Math.max(w, Math.ceil(taper / ds)));
      for (let i = -far; i <= far; i++) {
        const z = (((c + i) % n) + n) % n, x = Math.min(1, Math.abs(i * ds) / (back[z] ? SWAP_MM : taper));
        open[z] = Math.min(open[z], x * x * (3 - 2 * x));
        swapMm[z] = Math.min(swapMm[z], Math.abs(i * ds));
      }
    }
  }
  return { back, open, swapMm };
}

export interface CoreGapInput {
  seed: number;
  /** Ring samples and their spacing (mm). */
  n: number;
  ds: number;
  /** Mean width of a fully open band (mm). */
  coreMm: number;
  /**
   * An open pull is this many times as wide (absent or 1 = as wide as `coreMm` says), a closed one stays a thread: owner, 22 Dec,
   * "Yes, wider everywhere". On real sheets the band is 3 mm in places and nearly gone a few cm further (references/03 NOTES.md).
   */
  wide?: number;
  /** With `wide`: how far the tear runs across the fibres at a sample, 0 = along them, 1 = across; absent = a sheet without grain. */
  across?: (i: number) => number;
  /** With `wide`: how much the tear changes direction at a sample (radians over a few mm), + where the piece bulges out. */
  turn?: (i: number) => number;
  /**
   * How far the outline stands out of its own course at a sample (mm, + outwards), bumps of about 1 to 6 mm. The skin does not make them
   * with it: over an open band it runs on, so the band is wide behind a bump and gone behind a bay (in four real photos the two lines
   * have r = .06 over 2 to 6 mm).
   */
  bump?: (i: number) => number;
  /** Size of the fine fibre skips (mm, mean). */
  skipMm: number;
  /** Pull boundaries: sample index where each pull starts, ascending (at least one). */
  pulls: readonly number[];
  /** Outward normal at a sample. */
  normal: (i: number) => readonly [number, number];
  /** The side (radians) the hand pulls the front skin back on: one per piece. */
  side: number;
  /** Local width of the paper (mm) at a sample: the band takes at most BAND_WIDTH_SHARE of it. */
  widthMm: (i: number) => number;
  /** Dyed-through sheet: loose fibres show only where the skin really came away; elsewhere there is no rim at all. */
  dyed?: boolean;
  /** Raggedness of the fine detail at a sample (raggedness() by grain direction); absent = 1. */
  ragged?: (i: number) => number;
}

/** Largest share of the local paper width the pale band may take on one side (letters stay readable). */
export const BAND_WIDTH_SHARE = 0.13;
/** With `wide`: what a part of at least 14 mm gives up on top of that share (none of it below 5 mm: strokes of letters keep their print). */
const WIDE_SHARE = 0.09;
/** The band of a wide tear stops growing here (mm), except on board, whose core is thicker than that. */
export const WIDE_MAX_MM = 3.3;
/** With `wide`: how much wider across the fibres than on average (and narrower along them), and where the tear turns. */
const WIDE_ACROSS = 0.6, WIDE_TURN = 0.5;
/** Mean of |sin|: a sheet torn in every direction is as wide as one without grain. */
const MEAN_ACROSS = 2 / Math.PI;

/** Mean of `v` over `half` samples to both sides; at the ends of an open line over as many as there are on both. */
function evened(v: Float64Array, half: number, ring: boolean): Float64Array {
  const n = v.length, out = new Float64Array(n), sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + v[i];
  for (let i = 0; i < n; i++) {
    const h = Math.min(half, ring ? (n - 1) >> 1 : Math.min(i, n - 1 - i)), a = i - h, b = i + h + 1;
    out[i] = (sum[Math.min(n, b)] - sum[Math.max(0, a)] + (a < 0 ? sum[n] - sum[n + a] : 0) + (b > n ? sum[b - n] : 0)) / (2 * h + 1);
  }
  return out;
}

/**
 * How far a torn line stands out of its own course, along its normal: bumps of about 1 to 6 mm. `step`: between two samples, mm.
 * (Above 0.6 mm: single teeth belong to the outline alone.)
 */
export function outOfCourse(x: Float64Array, y: Float64Array, normal: (i: number) => readonly number[], step: number, ring: boolean): (i: number) => number {
  const near = Math.round(0.3 / step), far = Math.round(3.2 / step);
  const [ax, ay] = [x, y].map((v) => evened(v, near, ring)), [bx, by] = [x, y].map((v) => evened(evened(v, far, ring), far, ring));
  return (i) => {
    const q = normal(i);
    return (ax[i] - bx[i]) * q[0] + (ay[i] - by[i]) * q[1];
  };
}

/** Share of `coreMm` a pull keeps when the front skin was NOT pulled back: a thin, broken, hairy line, never nothing. */
export const CLOSED_PULL = 0.25;

export interface CoreGap {
  /** Distance (mm) from the outline inwards to the end of the printed skin, per sample (>= 0). */
  gap: Float64Array;
  /** 1 where the back skin is the missing one (tornKinds): the gap is then a thinner strip, not a pale band. */
  back: Uint8Array;
  /** Distance (mm) along the tear to the nearest swap of front and back, at most 3. */
  swapMm: Float64Array;
  /** Core tongues that stick OUT of the outline (mm, per sample, >= 0): add to the outline and to the gap. */
  tongue: Float64Array;
}

/** The gap between the two skins along a ring. */
export function coreGap(o: CoreGapInput): CoreGap {
  const { n, ds, coreMm: c } = o;
  // W: how much wider an open pull is; k: 0 = the narrow tear, 1 = fully the wide one (every rule below goes from one to the other)
  const W = Math.max(1, o.wide ?? 1), k = Math.min(1, W - 1), mix = (a: number, b: number) => a + (b - a) * k;
  const gap = new Float64Array(n), tongue = new Float64Array(n);
  if (!(c > 0) || n < 8) return { gap, tongue, back: new Uint8Array(n), swapMm: new Float64Array(n).fill(3) };
  const { back, open, swapMm } = tornKinds(o.seed, n, ds, o.pulls, mix(SWAP_MM, WIDE_SWAP_MM));
  const L = n * ds;
  const r = mulberry32((o.seed ^ 0x5f356495) >>> 0);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(2 * Math.PI * r());
  // 1. each pull is tilted towards or away from the viewer: open (wide band) or closed (a thin line)
  const sx = Math.cos(o.side), sy = Math.sin(o.side);
  const m = Math.max(1, o.pulls.length);
  for (let j = 0; j < m; j++) {
    const a = o.pulls[j] ?? 0, b = j + 1 < m ? o.pulls[j + 1] : (o.pulls[0] ?? 0) + n;
    const mid = o.normal(Math.floor((a + b) / 2) % n);
    // (where the back came away the hand pulls the other way)
    const bk = back[Math.floor((a + b) / 2) % n] === 1;
    // (a wide band makes the two sides of a piece differ more: less of that is left to chance)
    const lean = mix(1, 1.3) * (mid[0] * sx + mid[1] * sy) * (bk ? -1 : 1) + mix(0.22, 0.2) + mix(0.45, 0.22) * gauss();
    // (a thread of thinner paper cannot be seen: a back-side stretch is at least half open)
    const t = Math.min(1, Math.max(bk ? 0.5 : 0, (lean + 0.45) / 0.9));
    const from = mix(0.35, 0.2);
    const shut = (o.dyed && !bk ? 0 : CLOSED_PULL) * mix(1, 0.5), u = o.dyed && !bk ? Math.max(0, (t - from) / (1 - from)) : t;
    // (a strip that only lost its back is not a pale band: it stays as it is)
    const w = (shut + (0.78 * (bk ? 1 : W) - shut) * u * u * (3 - 2 * u)) * (bk ? 1.4 : 1);
    for (let i = a; i < b; i++) gap[i % n] = w * c;
  }
  if (k > 0)
    for (let i = 0; i < n; i++) {
      if (back[i]) continue;
      // broader across the fibres (they come out whole) and where the tear changes direction, most on a bulge
      const x = o.across ? WIDE_ACROSS * (o.across(i) - MEAN_ACROSS) : 0, t = o.turn ? o.turn(i) : 0;
      gap[i] *= 1 + k * (x + WIDE_TURN * Math.min(1, t > 0 ? t : -0.4 * t));
    }
  relaxLoop(gap, (0.9 * c * Math.sqrt(W)) / ds);
  // 2. the ply bond varies: the split zone swells and pinches over 1 to 3 band widths. 3. the front skin has its own fibres
  const bond = new LoopFbm((o.seed ^ 0x1f83d9ab) >>> 0, L, { wavelength: Math.max(1.2, 3.4 * c * Math.sqrt(W)), minWavelength: Math.max(0.25, 0.4 * c), hurst: 0.45 });
  const own = fibreSkips((o.seed ^ 0x2b3e6c1f) >>> 0, n, ds, o.skipMm, W > 1);
  const floor = o.dyed ? 1e-6 : Math.min(0.07, 0.06 * c + 0.01);
  for (let i = 0; i < n; i++) {
    // (a closed pull varies less in mm but more in proportion: it breaks up, it does not swell)
    let v = gap[i] * Math.exp(0.6 * bond.at(i * ds) - 0.08) + own[i] * (o.ragged ? o.ragged(i) : 1) * Math.min(1, 0.45 + gap[i] / c);
    if (o.bump && !back[i]) v += o.bump(i) * Math.min(1, gap[i] / (0.6 * c));
    // soft floor: thin and broken, hardly ever gone
    v = v > floor ? v : floor * Math.max(0, 1 + 0.35 * (v / floor - 1));
    gap[i] = v;
  }
  // 4. tongues and spikes: a strip of the front skin that came away with the other half (core runs into the print), and
  //    a tongue of core that stayed on this piece (sticks out)
  const add = (to: Float64Array, per: number, hw: [number, number], len: [number, number], pow: number) => {
    const count = Math.floor(L / per + r());
    for (let q = 0; q < count; q++) {
      const at = Math.floor(r() * n), h = hw[0] + r() * (hw[1] - hw[0]), u = r();
      const d = Math.min(len[0] + u * u * (len[1] - len[0]), 0.3 * o.widthMm(at));
      const skew = 0.6 + 0.8 * r();
      const k = Math.ceil((h * 1.5) / ds);
      for (let i = -k; i <= k; i++) {
        const x = Math.abs(i * ds) / (h * (i < 0 ? skew : 2 - skew));
        if (x < 1) {
          const z = (((at + i) % n) + n) % n;
          to[z] = Math.max(to[z], d * Math.pow(1 - x, pow));
        }
      }
    }
  };
  const spike = new Float64Array(n);
  add(spike, 70, [0.14, 0.42], [0.5 * c, 1.8 * c], 1.35);
  add(tongue, 55, [0.2, 0.6], [0.25 * c, 0.9 * c], 1.15);
  for (let i = 0; i < n; i++) {
    const wmm = o.widthMm(i), thick = Math.min(1, Math.max(0, (wmm - 5) / 9));
    const cap = (BAND_WIDTH_SHARE + k * WIDE_SHARE * thick) * wmm;
    tongue[i] = Math.min(tongue[i], 0.5 * cap);
    // (soft cap: a band pressed against its limit keeps its shape instead of going flat)
    // (and a bulge stops near 1.7 x the core width, a wide one at WIDE_MAX_MM: the sheet does not peel for centimetres)
    const top = Math.min(1.7 * c * W, Math.max(1.7 * c, 0.9 * WIDE_MAX_MM));
    let v = top * Math.tanh(gap[i] / top) + spike[i];
    if (k > 0) v = Math.min(v, Math.max(WIDE_MAX_MM, 1.7 * c + spike[i]));
    gap[i] = v < 0.6 * cap ? v : cap * (1 - 0.4 * Math.exp(-(v / Math.max(1e-6, cap) - 0.6) / 0.4));
    gap[i] = (gap[i] + tongue[i]) * open[i];
  }
  return { gap, tongue, back, swapMm };
}

/** The band by level: F rows of the torn tables (cut/torn.ts TORN). `wide`: how paper tears, so God-like has it too. */
export const TEAR_BAND: { core: Level7; wide: Level7 } = {
  core: [1.35, 1.25, 1.15, 1.0, 0.9, 0.85, 0.8],
  wide: [2.4, 2.4, 2.4, 2.4, 2.4, 2.2, 2],
};

/**
 * What coreGap is asked for on this paper at ladder level `ladder` (`dyed`: the sheet shows its own dye and no print, so
 * it has half the core, but opens wider). The tear cut and everything that shows a tear made afterwards take it from here.
 */
export function tornBandRule(paper: { tearCoreMm: number }, ladder: number, dyed: boolean, featureMm = Infinity): { coreMm: number; wide: number } {
  return {
    coreMm: Math.min(paper.tearCoreMm * atLevel(ladder, TEAR_BAND.core), 0.25 * featureMm) * (dyed ? 0.5 : 1),
    wide: atLevel(ladder, TEAR_BAND.wide) * (dyed ? 1.5 : 1),
  };
}

/** Spacing of the samples of tornRun (mm). */
const RUN_STEP_MM = 0.1;
const RUN_LEAST = 2000;
/**
 * Measured 23 Dec through the whole build (bare core area over the torn length, printer and dyed construction paper, three
 * levels): the same rule laid along a plain line came out 1.3 x as wide as around a torn-cut piece, whose second line loses
 * the loops of its ragged edge and follows the hand's short pulls.
 */
const RUN_MATCH = 0.77;

export interface TornRunOpts {
  paper: { id: PaperTypeId; tearCoreMm: number; tearFibreMm: number };
  /** Research level of the hand (model/skill.ts ladderToResearch). */
  r: number;
  dyed: boolean;
  /** 1: the way out of the paper is to the right of the direction of travel (y down), -1: to the left. */
  out: 1 | -1;
  /** Grain direction of the sheet in the frame of the points (radians), when it is known. */
  grain?: number;
}

export interface TornSample {
  x: number;
  y: number;
  /** Unit normal out of the paper. */
  nx: number;
  ny: number;
  /** Width of the band behind the edge (mm), and how far a tongue of core sticks out of it. */
  gap: number;
  tongue: number;
}

/** Size of the fine fibre skips of a tear on this paper (mm, mean), before the hand's own factors. */
export const fibreSkipMm = (fibreMm: number): number => 0.11 * (0.65 + 0.35 * Math.max(0.3, fibreMm));

/**
 * The band along a tear that was not part of a piece's cut (a ripped half: falling, on the desk, fetched back onto the
 * card), by the same rule as the tear cut's. `pts`: the line in mm, in any frame. The seed is the paper's, so all three
 * draw the same band. Front and back skin take turns and the pulls lean every way, as those of a whole outline do.
 */
export function tornRun(pts: readonly (readonly [number, number])[], o: TornRunOpts): TornSample[] {
  const out: TornSample[] = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k], dx = pts[k + 1][0] - ax, dy = pts[k + 1][1] - ay, l = Math.hypot(dx, dy);
    const count = Math.ceil(l / RUN_STEP_MM);
    for (let i = 0; i < count; i++) out.push({ x: ax + (dx * i) / count, y: ay + (dy * i) / count, nx: (o.out * dy) / l, ny: (-o.out * dx) / l, gap: 0, tongue: 0 });
  }
  const n = out.length;
  if (n < 8) return out;
  const seed = hashSeed('rip', o.paper.id);
  // (worked out along at least this much, and the run takes its beginning: a short one must not be all thin by chance)
  const all = Math.max(n, RUN_LEAST), m = Math.max(1, Math.round((all * RUN_STEP_MM) / 8));
  const grained = o.grain !== undefined && getPaperGrain(o.paper.id).tearRatio > 1;
  const gx = Math.cos(o.grain ?? 0), gy = Math.sin(o.grain ?? 0);
  const turnN = Math.round(2.5 / RUN_STEP_MM);
  const bump = outOfCourse(Float64Array.from(out, (t) => t.x), Float64Array.from(out, (t) => t.y), (i) => [out[i].nx, out[i].ny], RUN_STEP_MM, false);
  const g = coreGap({
    seed, n: all, ds: RUN_STEP_MM, dyed: o.dyed, side: 0,
    // (o.r is a research value, so this band is a little narrower than the one the cut makes at the same skill: docs/BACKLOG.md)
    ...tornBandRule(o.paper, o.r, o.dyed),
    skipMm: fibreSkipMm(o.paper.tearFibreMm),
    bump: (i) => bump(i % n),
    pulls: Array.from({ length: m }, (_, i) => Math.floor((i * all) / m)),
    normal: (i) => {
      const a = 2 * Math.PI * ((0.618034 * Math.floor((i * m) / all) + 0.1) % 1);
      return [Math.cos(a), Math.sin(a)];
    },
    ...(grained ? { across: (i: number) => Math.abs(-out[i % n].ny * gx - out[i % n].nx * gy) } : {}),
    turn: (i) => {
      const j = i % n, a = out[Math.max(0, j - turnN)], b = out[Math.min(n - 1, j + turnN)], t = out[j];
      return (b.nx - a.nx) * -t.ny * o.out + (b.ny - a.ny) * t.nx * o.out;
    },
    widthMm: () => 20,
  });
  // (and as wide on average as that whole length of it)
  const sum = (v: Float64Array) => v.reduce((a, b) => a + b, 0) / v.length;
  const even = Math.min(1.6, Math.max(0.6, sum(g.gap) / Math.max(1e-9, sum(g.gap.subarray(0, n)))));
  for (let i = 0; i < n; i++) (out[i].gap = g.gap[i] * even * RUN_MATCH), (out[i].tongue = g.tongue[i] * even * RUN_MATCH);
  return out;
}

/**
 * Whether a piece shows its own colour and no print (the piece shader's `dyedLook`): a tear then has only a narrow, barely
 * paler rim, whatever sheet it is. `mode`: the look's print mode; `fallback`: what 'auto' means on its paper.
 */
export const showsOwnColour = (mode: string | undefined, fallback: string): boolean => {
  const m = mode === undefined || mode === 'auto' ? fallback : mode;
  return m === 'none' || m === 'posterize' || m === 'silhouette';
};

/**
 * The rim of a tear on a sheet that is dyed through, as the piece shader draws it (render/shaders/piece.ts, dyedLook): the
 * sheet's own colour, a little duller and lighter where the loose fibres scatter. For what paints without the shader (the
 * desk's scraps and the delete animation). Colour in and out: 0..255.
 */
export function dyedRim(rgb: readonly [number, number, number]): [number, number, number] {
  const lin = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const luma = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const t = Math.min(1, luma / 0.2), k = 0.45 + 0.55 * t * t * (3 - 2 * t);
  return lin.map((c) => {
    const dull = c + (luma - c) * 0.12;
    const v = c + (dull + (1 - dull) * 0.09 - c) * k;
    return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  }) as [number, number, number];
}

/**
 * How ragged the fine edge is by direction (mean about 1): `across` = |sin| of the angle between the edge and the grain, `ratio` =
 * PaperGrain.tearRatio. Fibres that lie across the tear are pulled out whole, fibres along it part cleanly; across : along =
 * sqrt(ratio), 1.6 : 1 on newspaper and 1.1 : 1 on office paper.
 */
export function raggedness(across: number, ratio: number): number {
  const R = Math.sqrt(Math.max(1, ratio));
  return (2 * (1 + (R - 1) * across)) / (1 + R);
}
