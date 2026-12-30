/**
 * Per-glue-type generators painting into a GlueField (all coordinates in mm over the piece rect).
 * Channels: under (R: bond under the paper), surf (G: visible glue on the surface below),
 * height (B: bead / blob height, normalised per glue type), glit (A: glitter density).
 *
 * Discrete mess features (crumbs, lumps, drops, smudges, fingerprints, strings, pads sticking out)
 * are counted per piece in proportion to the piece's size (PaintArgs.count): a word cut from 80
 * letters gets about as much mess as one piece of the same total size, not 80x as much.
 * Pure functions over typed arrays (no DOM): safe in a Web Worker.
 */
import type { PaperType } from '../model/types';
import { Rng } from '../util/random';
import type { GlueField } from './field';
import { climbLobes, lobeTail, meltTogether, renderHot, type HotBlob, type HotLobe, type HotTail } from './hotGlue';
import { beyondPhysicsScale } from '../model/skill';
import { hotOverdose } from './hotEnds';
import { clamp01, lerp, noise1, noise2, smoothstep } from './noise';
import { edt } from './sdf';
import { stickDeposit, stickStrokes } from './stickHand';

export interface PaintArgs {
  amount: number;
  mess: number;
  seed: number;
  paper: PaperType;
  /**
   * Count scale for discrete mess features of this piece (see messCountScale): 1 for a piece of
   * MESS_REF_AREA_MM2, proportional to the area for smaller pieces. Default 1.
   */
  count?: number;
  /** Linear size factor 0.25..1 (messSizeScale): small pieces get shorter smears. Default 1. */
  size?: number;
  /**
   * The maker's skill as a LADDER value (0 Daycare .. 1 God-like; look.cut.skill passed on unconverted: beyondPhysicsScale
   * converts it). Default 0.5. Up to Master (0.75) the tool limits are untouched; at God-like the squeeze-out bead's
   * minimum width is x0.75 (SKL-42). The beads' width variation is the glue's own flow (noise of mess/amount), not a
   * hand jitter, so there is nothing for beyondHumanScale to remove here.
   */
  skill?: number;
  /** Multiplier on the squeeze-out bead width of wet glues from an explicit pressing (contact.pressingSpreadScale). Default 1. */
  spread?: number;
  /** Glue stick put on as a hand puts it on (pieces made from now on, drawV 8: stickHand.ts). */
  byHand?: boolean;
}

/** Tool-limit scale (1 up to Master, 0.75 at God-like) for the painters' physical minimums. */
const physicsOf = (a: PaintArgs): number => beyondPhysicsScale(a.skill ?? 0.5);

/** Reference piece area (mm^2) for mess counts: a ~35 x 35 mm piece. */
export const MESS_REF_AREA_MM2 = 1200;

/** Count scale for discrete mess features: area / ref for small pieces, sqrt(area / ref) for big ones. */
export function messCountScale(areaMm2: number): number {
  const r = Math.max(0, areaMm2) / MESS_REF_AREA_MM2;
  return r <= 1 ? r : Math.sqrt(r);
}

/** Linear size factor (0.25..1) for extents of smears / squeeze-out on small pieces. */
export function messSizeScale(areaMm2: number): number {
  return Math.max(0.25, Math.min(1, Math.sqrt(Math.max(0, areaMm2) / MESS_REF_AREA_MM2)));
}

/** Stochastic rounding of an expected count (seeded). */
export function countOf(rng: Rng, expected: number): number {
  if (!(expected > 0)) return 0;
  const n = Math.floor(expected);
  return n + (rng.float() < expected - n ? 1 : 0);
}

/** Indices of outside cells hugging the edge (sd in (-1.2 cells, 0)). */
function edgeCells(f: GlueField): number[] {
  const out: number[] = [];
  const lim = -1.2 * f.mm;
  for (let k = 0; k < f.sd.length; k++) if (f.sd[k] < 0 && f.sd[k] > lim) out.push(k);
  return out;
}

/** Outward unit normal at a mm position from the sd gradient. */
function outward(f: GlueField, x: number, y: number): [number, number] {
  const e = f.mm;
  const gx = f.sdAt(x + e, y) - f.sdAt(x - e, y);
  const gy = f.sdAt(x, y + e) - f.sdAt(x, y - e);
  const l = Math.hypot(gx, gy) || 1;
  return [-gx / l, -gy / l];
}

function cellXY(f: GlueField, k: number): [number, number] {
  return [f.X(k % f.w), f.Y(Math.floor(k / f.w))];
}

/** Random point in the band outside the edge at distance [d0, d1] mm. */
function pointOutside(f: GlueField, rng: Rng, edges: number[], d0: number, d1: number): [number, number, number, number] | null {
  if (!edges.length) return null;
  const k = edges[rng.int(0, edges.length - 1)];
  const [x, y] = cellXY(f, k);
  const [nx, ny] = outward(f, x, y);
  const d = rng.range(d0, d1);
  return [x + nx * d, y + ny * d, nx, ny];
}

/**
 * Crumbs / pellets right at the piece edge (references 06: glue-stick "boogers" and rubbed-off
 * rubber cement sit along the glue band edges, mostly half hidden under the piece). Only edge cells
 * whose nearest inside cell has adhesive (`under` > 0.35) are used, so crumbs never appear where no
 * glue reached the edge; the centre is placed `dMin..dMax` mm outside the edge (negative = under).
 */
function edgeCrumbs(
  f: GlueField,
  rng: Rng,
  edges: number[],
  n: number,
  o: { dMin: number; dMax: number; rMin: number; rMax: number; elong: [number, number]; h: [number, number]; big?: number; glit?: number; /** Never further out than touches the paper: a pellet floating beside the piece reads as a fleck of dirt on the picture. */ touching?: boolean },
): void {
  if (!edges.length || n <= 0) return;
  for (let i = 0, placed = 0; i < n * 25 && placed < n; i++) {
    const k = edges[rng.int(0, edges.length - 1)];
    const ni = f.nearestInside[k];
    if (ni < 0 || f.under[ni] < 0.35) continue;
    placed++;
    const [x, y] = cellXY(f, k);
    const [nx, ny] = outward(f, x, y);
    // most crumbs sit right at the edge; a few a little further out (never more than dMax)
    const t = rng.float();
    let d = lerp(o.dMin, o.dMax, t * t);
    let r = lerp(o.rMin, o.rMax, rng.float() ** 2);
    if (o.big && rng.chance(o.big)) r *= 1.6;
    // (the cell itself may lie off the paper: count that too, or "touching" still floats)
    if (o.touching) d = Math.min(d, r * 0.25 + f.sd[k]);
    // elongated along the edge (rolled / dragged along it); stamped at full resolution
    const ang = Math.atan2(ny, nx) + Math.PI / 2 + rng.gauss() * 0.5;
    f.stamps.push({
      kind: 'blob',
      cx: x + nx * d,
      cy: y + ny * d,
      rx: r * rng.range(o.elong[0], o.elong[1]),
      ry: r,
      angle: ang,
      h: rng.range(o.h[0], o.h[1]),
      surf: 1,
      glit: o.glit ?? 0,
      irr: 0.3,
      seed: rng.int(0, 1 << 30),
    });
  }
}

/** Restrict an "inside" adhesive pattern P to the shape (R channel). */
function writeUnder(f: GlueField, P: Float32Array, strength = 1): void {
  for (let k = 0; k < P.length; k++) {
    if (!f.inside[k]) continue;
    const v = P[k] * strength;
    if (v > f.under[k]) f.under[k] = v;
  }
}

/**
 * Squeeze-out bead hugging the outside of the edge, fed by the adhesive at the nearest edge point.
 * width(mm) = P_edge * widthMm * (0.4 .. 1.6 along the edge); height normalised to `hNorm` at full width.
 */
function squeezeBead(
  f: GlueField,
  P: Float32Array,
  widthMm: number,
  opts: { seed: number; hNorm: number; surf?: number; glit?: number; lumpy?: number; minW?: number; gate?: number; physics?: number },
): void {
  if (widthMm <= 0.02) return;
  const maxW = widthMm * 1.8 + f.mm;
  const lumpy = opts.lumpy ?? 0.6;
  const minW = (opts.minW ?? 0.12) * (opts.physics ?? 1);
  // gate < 1: only about that fraction of the perimeter oozes (segments of a few mm that taper
  // out), whatever the glue under it; references 06: squeeze-out shows on 30-70 % of the edge
  const gate = opts.gate ?? 1;
  const gth = lerp(0.66, 0.34, clamp01(gate));
  for (let k = 0; k < f.sd.length; k++) {
    const sd = f.sd[k];
    if (sd >= 0 || sd < -maxW) continue;
    const ni = f.nearestInside[k];
    if (ni < 0) continue;
    const pe = P[ni];
    if (pe <= 0.02) continue;
    const [nx, ny] = cellXY(f, ni);
    const var1 = noise2(nx * 0.22, ny * 0.22, opts.seed);
    const var2 = noise2(nx * 0.9, ny * 0.9, opts.seed + 3);
    let bw = pe * widthMm * (0.35 + 1.25 * var1 * (1 - lumpy * 0.5) + lumpy * 0.45 * var2);
    if (gate < 1) bw *= smoothstep(gth - 0.07, gth + 0.07, noise2(nx * 0.14 + 31, ny * 0.14 - 17, opts.seed + 11));
    if (bw < minW) continue;
    const t = -sd / bw;
    if (t >= 1) continue;
    const cov = smoothstep(1, 0.82, t);
    const prof = Math.sqrt(Math.max(0, 1 - t * t)) * (1 - 0.3 * t);
    const hh = opts.hNorm * Math.min(1, bw / Math.max(widthMm, 0.3)) * prof;
    const s = (opts.surf ?? 1) * cov;
    if (s > f.surf[k]) f.surf[k] = s;
    if (hh > f.height[k]) f.height[k] = hh;
    if (opts.glit !== undefined && opts.glit * cov > f.glit[k]) f.glit[k] = opts.glit * cov;
  }
}

/**
 * White glue pressed out from under a piece: beads and gaps, most on the side that was pressed hardest, almost none on the
 * far side. A clumsy hand has put on more of it, more unevenly; a skilled one little and nearly even. Rounded everywhere.
 */
function pressedOut(f: GlueField, P: Float32Array, widthMm: number, hNorm: number, seed: number, skill: number, minW: number): void {
  if (widthMm <= 0.02) return;
  const much = lerp(1.0, 0.4, clamp01(skill)), uneven = lerp(1, 0.35, clamp01(skill));
  const n = f.sd.length, maxW = widthMm * much * 3.4 + f.mm;
  const phi = new Rng(seed).range(0, Math.PI * 2), px = Math.cos(phi), py = Math.sin(phi);
  const cover = new Float32Array(n), tall = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const sd = f.sd[k];
    if (sd >= f.mm || sd < -maxW) continue;
    const ni = sd < 0 ? f.nearestInside[k] : k;
    if (ni < 0 || P[ni] <= 0.02) continue;
    const [nx, ny] = cellXY(f, ni), [x, y] = cellXY(f, k);
    const d = Math.hypot(x - nx, y - ny) || 1;
    const side = 0.5 + 0.5 * (((x - nx) * px + (y - ny) * py) / d);
    const patch = noise2(nx * 0.11 + 7, ny * 0.11, seed + 5) + uneven * 0.5 * (side - 0.55);
    const keep = smoothstep(0.36, 0.54, patch);
    const lump = smoothstep(0.3, 0.75, noise2(nx * 0.32, ny * 0.32, seed));
    const bw = P[ni] * widthMm * much * keep * (0.45 + 1.3 * uneven * lump + 0.55 * (1 - uneven)) * (1 + uneven * (side - 0.5));
    if (bw < minW) continue;
    const t = Math.max(0, -sd) / bw;
    if (t >= 1) continue;
    cover[k] = 1;
    tall[k] = hNorm * Math.min(1, bw / Math.max(widthMm, 0.3)) * Math.sqrt(1 - t * t) * (1 - 0.3 * t);
  }
  // surface tension: no corner sharper than the bead is wide
  const r = Math.max(1, Math.round(0.4 / f.mm));
  const c = boxBlur(cover, f.w, f.h, r), h = boxBlur(tall, f.w, f.h, r);
  for (let k = 0; k < n; k++) {
    if (c[k] <= 0.2) continue;
    const s = smoothstep(0.3, 0.7, c[k]);
    if (s > f.surf[k]) f.surf[k] = s;
    if (h[k] > f.height[k]) f.height[k] = h[k];
  }
}

/** Two box blurs of radius r cells, zero outside. */
function boxBlur(src: Float32Array, w: number, rows: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  let from = src;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < rows; y++) {
      let sum = 0;
      for (let x = -r; x < w; x++) {
        if (x + r < w) sum += from[y * w + x + r];
        if (x - r - 1 >= 0) sum -= from[y * w + x - r - 1];
        if (x >= 0) tmp[y * w + x] = sum / (2 * r + 1);
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y < rows; y++) {
        if (y + r < rows) sum += tmp[(y + r) * w + x];
        if (y - r - 1 >= 0) sum -= tmp[(y - r - 1) * w + x];
        if (y >= 0) out[y * w + x] = sum / (2 * r + 1);
      }
    }
    from = out;
  }
  return out;
}

/** Thin squeeze line (glue that oozed a fraction of a mm out from under the edge). */
function edgeLine(f: GlueField, P: Float32Array, strength: number, widthMm: number): void {
  if (strength <= 0) return;
  for (let k = 0; k < f.sd.length; k++) {
    const sd = f.sd[k];
    if (sd >= 0 || sd < -widthMm * 3) continue;
    const ni = f.nearestInside[k];
    if (ni < 0) continue;
    const v = strength * P[ni] * Math.exp(sd / widthMm);
    if (v > f.surf[k]) f.surf[k] = v;
  }
}

// ---------------------------------------------------------------------------
// Glue stick
// ---------------------------------------------------------------------------

export function paintGlueStick(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  if (a.byHand) {
    const hand = { amount: a.amount, mess: a.mess, size: a.size ?? 1, skill: a.skill ?? 0.5 };
    const strokes = stickStrokes(f, rng, hand);
    // (what gets past the edge is dry and thin: a dull film with the paper's tooth open in it)
    if (strokes.length) finishStick(f, a, rng, stickDeposit(f, strokes, hand), 0.85, 0.05);
    return;
  }
  const A = a.amount, M = a.mess;
  const sz = a.size ?? 1;
  const theta = f.axis + (rng.chance(0.25) ? Math.PI / 2 : 0) + rng.gauss() * 0.18;
  const c = Math.cos(theta), s = Math.sin(theta);
  // extent of the shape in the stroke frame
  let vmin = Infinity, vmax = -Infinity;
  const binMm = 1;
  let nIn = 0;
  for (let j = 0, k = 0; j < f.h; j++) {
    const y = f.Y(j);
    for (let i = 0; i < f.w; i++, k++) {
      if (!f.inside[k]) continue;
      nIn++;
      const v = -f.X(i) * s + y * c;
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
    }
  }
  if (!nIn) return;
  const nb = Math.ceil((vmax - vmin) / binMm) + 1;
  const umin = new Float32Array(nb).fill(Infinity);
  const umax = new Float32Array(nb).fill(-Infinity);
  for (let j = 0, k = 0; j < f.h; j++) {
    const y = f.Y(j);
    for (let i = 0; i < f.w; i++, k++) {
      if (!f.inside[k]) continue;
      const x = f.X(i);
      const u = x * c + y * s;
      const b = Math.floor((-x * s + y * c - vmin) / binMm);
      if (u < umin[b]) umin[b] = u;
      if (u > umax[b]) umax[b] = u;
    }
  }
  // a narrow piece (a letter, a ribbon) gets a dab with the edge of the stick, not a full 15-20 mm
  // swath that paints a wide band of card on both sides of it
  const across = vmax - vmin;
  const Ws = Math.min(rng.range(15, 20), Math.max(5, across * 1.05 + 1 + M * 5 * sz));
  const spacing = Ws * lerp(1.02, 0.58, A);
  // how far the outermost swaths reach past (or fall short of) the piece's sides
  // (scaled with the piece: a letter gets a dab, not a 9 mm overshoot)
  const reach = () => (-(1 - A) * rng.range(0, 6) + M * rng.range(0, 9)) * sz;
  const reachLo = reach();
  const reachHi = reach();
  const vStart = vmin - reachLo + Ws / 2;
  const vEnd = vmax + reachHi - Ws / 2;
  const centres: number[] = [];
  if (vEnd <= vStart) centres.push((vmin + vmax) / 2 + rng.gauss() * Math.min(3, Ws * 0.1));
  else {
    const n = Math.max(1, Math.round((vEnd - vStart) / spacing) + 1);
    for (let i = 0; i < n; i++) centres.push(n === 1 ? (vStart + vEnd) / 2 : lerp(vStart, vEnd, i / (n - 1)) + rng.gauss() * spacing * 0.08);
  }
  // a second pass on a few lanes when lots of glue is used
  if (A > 0.6) {
    const extra = Math.floor((A - 0.6) * 5 * rng.float() * centres.length * 0.5);
    for (let i = 0; i < extra; i++) centres.push(lerp(vmin, vmax, rng.float()));
  }
  interface Lane {
    ox: number; oy: number; dx: number; dy: number; nx: number; ny: number;
    len: number; half: number; bow: number; tail: number; seed: number; press: number;
  }
  const lanes: Lane[] = [];
  for (const vc of centres) {
    const b0 = Math.max(0, Math.floor((vc - Ws / 2 - vmin) / binMm));
    const b1 = Math.min(nb - 1, Math.ceil((vc + Ws / 2 - vmin) / binMm));
    let lo = Infinity, hi = -Infinity;
    for (let b = b0; b <= b1; b++) {
      if (umin[b] < lo) lo = umin[b];
      if (umax[b] > hi) hi = umax[b];
    }
    if (!isFinite(lo)) continue;
    const over = () => (lerp(-6, 2.5, A) * rng.range(0.3, 1) + M * rng.range(0, 16)) * sz;
    const o0 = over();
    const o1 = over();
    let u0 = lo - o0, u1 = hi + o1;
    if (u1 - u0 < 3) {
      // tiny piece: one short dab over its middle
      const mid = (lo + hi) / 2;
      u0 = mid - 1.6;
      u1 = mid + 1.6;
    }
    const forward = rng.chance(0.5);
    if (!forward) [u0, u1] = [u1, u0];
    const th = theta + rng.gauss() * 0.035;
    const dx = Math.cos(th) * (forward ? 1 : -1), dy = Math.sin(th) * (forward ? 1 : -1);
    // start point: (u0, vc) in the stroke frame -> rect mm
    const ox = u0 * c - vc * s;
    const oy = u0 * s + vc * c;
    lanes.push({
      ox, oy, dx, dy, nx: -dy, ny: dx,
      len: Math.abs(u1 - u0),
      half: Ws / 2,
      bow: rng.gauss() * 1.4,
      tail: Math.min(Math.abs(u1 - u0) * 0.5, rng.range(3, 9)),
      seed: rng.int(0, 1 << 30),
      press: rng.range(0.75, 1),
    });
  }
  const dep = new Float32Array(f.sd.length);
  const dryness = (1 - A) * 0.22;
  for (const L of lanes) rasterLane(f, L, dep, dryness);
  finishStick(f, a, rng, dep, 1);
}

/** What the deposit makes: the bond under the paper, the film past the edge (`outside` of its strength), the line and crumbs. */
function finishStick(f: GlueField, a: PaintArgs, rng: Rng, dep: Float32Array, outside: number, bond = 0.1): void {
  const A = a.amount, M = a.mess;
  const cnt = a.count ?? 1, sz = a.size ?? 1;
  // bond under the piece
  for (let k = 0; k < dep.length; k++) if (f.inside[k]) f.under[k] = smoothstep(bond, bond + 0.32, dep[k]);
  // visible smears on the card: only when the glue was swiped on the card itself (mess)
  const vis = smoothstep(0, 0.35, M) * lerp(0.6, 1, A) * lerp(0.55, 1, sz) * outside;
  if (vis > 0) for (let k = 0; k < dep.length; k++) if (!f.inside[k] && dep[k] > 0) f.surf[k] = Math.max(f.surf[k], dep[k] * vis);
  // a slight line of glue pushed out from under the edge
  edgeLine(f, f.under, 0.18 + 0.3 * M, 0.25);
  // crumbs ("glue boogers"): small pellets that rolled off the stick where a swath crossed the
  // piece edge. They sit at the edge (centre <= ~1.2 mm out, often half under the paper), are
  // small (0.4-1.2 mm, rarely ~2 mm) and rare; never loose on the card far from the piece.
  const edges = edgeCells(f);
  edgeCrumbs(f, rng, edges, countOf(rng, M * (2.2 + 0.5 * A) * cnt), {
    dMin: -0.25,
    dMax: 1.15,
    rMin: 0.2,
    rMax: 0.55,
    elong: [1, 1.6],
    h: [0.5, 0.95],
    big: 0.1,
    touching: true,
  });
}

/** Deposit of one glue-stick swath (scanline over its rotated rectangle). */
function rasterLane(
  f: GlueField,
  L: { ox: number; oy: number; dx: number; dy: number; nx: number; ny: number; len: number; half: number; bow: number; tail: number; seed: number; press: number },
  dep: Float32Array,
  dryness: number,
): void {
  const mm = f.mm;
  const R = L.half + 0.35 + Math.abs(L.bow);
  // streak noise st(lv, lu) on a lattice (lv 0.2 mm, lu 2 mm): it varies slowly along the swath
  const luStep = 2, lvStep = 0.2;
  const lu0 = -1, lv0 = -R - 0.2;
  const nLu = Math.ceil((L.len + 2) / luStep) + 2;
  const nLv = Math.ceil((2 * R + 0.4) / lvStep) + 2;
  const st = new Float32Array(nLu * nLv);
  for (let u = 0; u < nLu; u++) {
    const lu = lu0 + u * luStep;
    for (let v = 0; v < nLv; v++) {
      const lv = lv0 + v * lvStep;
      st[u * nLv + v] = 0.62 * noise2(lv * 1.5 + 11, lu * 0.035, L.seed) + 0.38 * noise2(lv * 4.2 - 7, lu * 0.07, L.seed + 1);
    }
  }
  // half-width wobble along the swath (0.5 mm lattice)
  const nH = Math.ceil((L.len + 2) / 0.5) + 2;
  const hw = new Float32Array(nH);
  for (let i = 0; i < nH; i++) hw[i] = L.half * (1 + 0.025 * (noise1((-1 + i * 0.5) * 0.35, L.seed) - 0.5));
  const ex = L.ox + L.dx * L.len, ey = L.oy + L.dy * L.len;
  const j0 = Math.max(0, Math.floor((Math.min(L.oy, ey) - R - 1) / mm - 0.5));
  const j1 = Math.min(f.h - 1, Math.ceil((Math.max(L.oy, ey) + R + 1) / mm - 0.5));
  const tStart = L.len - L.tail;
  for (let j = j0; j <= j1; j++) {
    const py = (j + 0.5) * mm - L.oy;
    // x range (relative to ox) of the slab |lv| <= R and the lane -0.5 <= lu <= len + 0.5
    let xa = -Infinity, xb = Infinity;
    if (Math.abs(L.nx) > 1e-9) {
      const c1 = (-R - py * L.ny) / L.nx, c2 = (R - py * L.ny) / L.nx;
      xa = Math.max(xa, Math.min(c1, c2));
      xb = Math.min(xb, Math.max(c1, c2));
    } else if (Math.abs(py * L.ny) > R) continue;
    if (Math.abs(L.dx) > 1e-9) {
      const c1 = (-0.5 - py * L.dy) / L.dx, c2 = (L.len + 0.5 - py * L.dy) / L.dx;
      xa = Math.max(xa, Math.min(c1, c2));
      xb = Math.min(xb, Math.max(c1, c2));
    } else {
      const lu = py * L.dy;
      if (lu < -0.5 || lu > L.len + 0.5) continue;
    }
    if (!(xa <= xb)) continue;
    const i0 = Math.max(0, Math.floor((xa + L.ox) / mm - 0.5));
    const i1 = Math.min(f.w - 1, Math.ceil((xb + L.ox) / mm - 0.5));
    const row = j * f.w;
    for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * mm - L.ox;
      const lu = px * L.dx + py * L.dy;
      if (lu < -0.5 || lu > L.len + 0.5) continue;
      const tt = lu / L.len;
      const lv = px * L.nx + py * L.ny - L.bow * 4 * tt * (1 - tt);
      const av = lv < 0 ? -lv : lv;
      // half-width (lattice lookup)
      const hf = (lu + 1) / 0.5;
      const hi = Math.max(0, Math.min(nH - 2, Math.floor(hf)));
      const half = hw[hi] + (hw[hi + 1] - hw[hi]) * Math.min(1, Math.max(0, hf - hi));
      if (av > half + 0.3) continue;
      // round leading edge of the stick, ragged trailing edge
      let arc = 0;
      if (lu < L.half * 0.31) arc = (L.half - Math.sqrt(Math.max(0, L.half * L.half - lv * lv))) * 0.3;
      if (lu < arc) continue;
      const e = smoothstep(half, half - 0.45, av);
      const rd = (half - 0.7 - av) / 0.45;
      const ridge = rd * rd < 9 ? Math.exp(-rd * rd) * 0.35 : 0;
      // streak noise (bilinear lattice lookup)
      const fu = (lu - lu0) / luStep, fv = (lv - lv0) / lvStep;
      const ui = Math.max(0, Math.min(nLu - 2, Math.floor(fu))), vi = Math.max(0, Math.min(nLv - 2, Math.floor(fv)));
      const tu = Math.min(1, Math.max(0, fu - ui)), tv = Math.min(1, Math.max(0, fv - vi));
      const q = ui * nLv + vi;
      const sa = st[q] + (st[q + 1] - st[q]) * tv;
      const sb = st[q + nLv] + (st[q + nLv + 1] - st[q + nLv]) * tv;
      const stv = sa + (sb - sa) * tu;
      let d = 0.78 * L.press * e * (0.3 + 0.85 * smoothstep(0.22 + dryness, 0.62 + dryness, stv)) * (1 + ridge);
      // heavier deposit where the stick lands
      const la = (lu - arc) / 1.6;
      if (la < 7) d *= 1 + 0.55 * Math.exp(-la);
      // tail: thins out and breaks into streaks
      if (lu > tStart && L.tail > 0) {
        const qq = (lu - tStart) / L.tail;
        d *= smoothstep(1.05, 0.55, qq);
        if (stv < qq * 0.85) d *= 0.12;
      }
      const k = row + i;
      dep[k] = 1 - (1 - dep[k]) * (1 - clamp01(d));
    }
  }
}

// ---------------------------------------------------------------------------
// PVA / white school glue (also the base for glitter glue)
// ---------------------------------------------------------------------------

type PvaPattern = 'dots' | 'zigzag' | 'outline' | 'puddle';

/** Spread adhesive patches under the piece (after pressing), 0..1. */
function wetPatches(f: GlueField, rng: Rng, A: number, M: number, pattern: PvaPattern, scale = 1): Float32Array {
  const P = new Float32Array(f.sd.length);
  const seed = rng.int(0, 1 << 30);
  const theta = f.axis + rng.gauss() * 0.3;
  const c = Math.cos(theta), s = Math.sin(theta);
  if (pattern === 'dots') {
    const sp = lerp(17, 9, A) * scale;
    const big = f.maxX - f.minX + f.maxY - f.minY;
    const x0 = f.minX - sp, y0 = f.minY - sp;
    const n = Math.ceil(big / sp) + 3;
    // jittered grid in a rotated frame around the centroid
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const gu = (i + (j & 1) * 0.5) * sp + rng.gauss() * sp * 0.15;
        const gv = j * sp * 0.88 + rng.gauss() * sp * 0.15;
        const x = f.cx + gu * c - gv * s;
        const y = f.cy + gu * s + gv * c;
        if (x < x0 || y < y0 || x > f.maxX + sp || y > f.maxY + sp) continue;
        const sd = f.sdAt(x, y);
        const r = sp * rng.range(0.3, 0.5) * lerp(0.7, 1.15, A);
        // careful people keep dots away from the edge; messy ones don't
        const keep = lerp(r * 0.9, -r * 0.3, M * rng.float());
        if (sd < keep) continue;
        paintDisc(f, P, x, y, r, 0.7, 0.28, seed + i * 131 + j);
      }
    }
  } else if (pattern === 'zigzag') {
    // a squiggly bottle line meandering across the piece
    const span = (f.maxX - f.minX) * Math.abs(c) + (f.maxY - f.minY) * Math.abs(s);
    const across = (f.maxX - f.minX) * Math.abs(s) + (f.maxY - f.minY) * Math.abs(c);
    const period = rng.range(9, 15) * scale;
    const amp = Math.max(1, across / 2 - lerp(4, 1, M));
    const w = rng.range(1.8, 3.2) * lerp(0.75, 1.2, A) * scale;
    const steps = Math.max(8, Math.ceil(span / 0.8));
    let px = 0, py = 0;
    for (let i = 0; i <= steps; i++) {
      const u = -span / 2 + (span * i) / steps;
      const ph = (u / period) * Math.PI * 2;
      const v = amp * (0.85 * Math.sin(ph) + 0.15 * Math.sin(ph * 2.3 + 1)) + (noise1(u * 0.2, seed) - 0.5) * 3;
      const x = f.cx + u * c - v * s;
      const y = f.cy + u * s + v * c;
      if (i) paintCapsule(f, P, px, py, x, y, w * (0.85 + 0.3 * noise1(u * 0.3, seed + 5)), 0.6);
      px = x;
      py = y;
    }
  } else if (pattern === 'outline') {
    const inset = rng.range(2.5, 5) * scale;
    const w = rng.range(1.5, 2.8) * lerp(0.8, 1.2, A) * scale;
    for (let k = 0; k < P.length; k++) {
      const sd = f.sd[k];
      if (sd < -1 || sd > inset + w + 4) continue;
      const [x, y] = cellXY(f, k);
      const il = inset * (0.7 + 0.6 * noise2(x * 0.12, y * 0.12, seed)) - M * 1.5;
      const d = Math.abs(sd - il);
      const v = smoothstep(w + 0.6, w - 0.6, d);
      if (v > P[k]) P[k] = v;
    }
    // and a few dots in the middle
    const nd = f.maxInsideSd > 12 ? rng.int(1, 4) : 0;
    for (let i = 0; i < nd; i++) {
      const x = lerp(f.minX, f.maxX, rng.float());
      const y = lerp(f.minY, f.maxY, rng.float());
      if (f.sdAt(x, y) < 8) continue;
      paintDisc(f, P, x, y, rng.range(3, 6) * scale, 0.7, 0.25, seed + 77 + i);
    }
  } else {
    // puddle spread with a finger/brush over most of the back
    const N1 = f.lowNoise(0.08, seed, 3);
    const N2 = f.lowNoise(0.3, seed + 1, 1);
    for (let k = 0; k < P.length; k++) {
      const sd = f.sd[k];
      if (sd < -3) continue;
      const margin = lerp(4, -0.8, M) * (0.4 + 1.2 * N1[k]) - 0.5 + (1 - A) * 3;
      const v = smoothstep(margin - 0.7, margin + 0.7, sd) * (0.75 + 0.25 * N2[k]);
      if (v > P[k]) P[k] = v;
    }
  }
  return P;
}

const DISC_NT = 64;

function paintDisc(f: GlueField, P: Float32Array, cx: number, cy: number, r: number, soft: number, irr: number, seed: number): void {
  const R = r * (1 + irr) + soft;
  const rin = r * (1 - irr) - soft * 0.5;
  const R2 = R * R, rin2 = rin > 0 ? rin * rin : -1;
  // irregular outline radius by angle (table: the outline noise is smooth in the angle)
  const tab = new Float32Array(DISC_NT + 1);
  for (let i = 0; i <= DISC_NT; i++) {
    const a = (i / DISC_NT) * 2 * Math.PI - Math.PI;
    tab[i] = r * (1 + irr * (noise2(Math.cos(a) * 1.6 + 4, Math.sin(a) * 1.6 + 4, seed) * 2 - 1));
  }
  const s0 = soft * 0.5;
  const kA = DISC_NT / (2 * Math.PI);
  f.box(cx - R, cy - R, cx + R, cy + R, (k, x, y) => {
    const dx = x - cx, dy = y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R2) return;
    let v: number;
    if (d2 <= rin2) v = 1;
    else {
      const t = (Math.atan2(dy, dx) + Math.PI) * kA;
      const ti = Math.min(DISC_NT - 1, t | 0);
      const rr = tab[ti] + (tab[ti + 1] - tab[ti]) * (t - ti);
      v = smoothstep(rr + s0, rr - s0, Math.sqrt(d2));
    }
    if (v > P[k]) P[k] = v;
  });
}

function paintCapsule(f: GlueField, P: Float32Array, ax: number, ay: number, bx: number, by: number, r: number, soft: number): void {
  const R = r + soft;
  const R2 = R * R;
  const vx = bx - ax, vy = by - ay;
  const L2 = vx * vx + vy * vy || 1e-9;
  const s0 = soft * 0.5;
  const in2 = r - s0 > 0 ? (r - s0) * (r - s0) : -1;
  f.box(Math.min(ax, bx) - R, Math.min(ay, by) - R, Math.max(ax, bx) + R, Math.max(ay, by) + R, (k, x, y) => {
    if (P[k] >= 1) return;
    let t = ((x - ax) * vx + (y - ay) * vy) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - ax - vx * t, dy = y - ay - vy * t;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R2) return;
    const v = d2 <= in2 ? 1 : smoothstep(r + s0, r - s0, Math.sqrt(d2));
    if (v > P[k]) P[k] = v;
  });
}

/** Smudges: thin wiped films with drag streaks near the edge. */
function smudges(f: GlueField, rng: Rng, edges: number[], count: number, strength: number, sz: number): void {
  for (let i = 0; i < count; i++) {
    const p = pointOutside(f, rng, edges, -1, 4 * sz);
    if (!p) continue;
    const [x, y, nx, ny] = p;
    // wiped along the edge tangent mostly
    const ang = Math.atan2(ny, nx) + Math.PI / 2 + rng.gauss() * 0.5;
    const rx = rng.range(4, 12) * lerp(0.5, 1, sz), ry = rng.range(1.5, 4) * lerp(0.6, 1, sz);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const seed = rng.int(0, 1 << 30);
    const st = strength * rng.range(0.5, 1);
    const R = rx + 1;
    f.box(x - R, y - R, x + R, y + R, (k, X, Y) => {
      if (f.sd[k] > 0) return;
      const dx = X - x, dy = Y - y;
      const u = (dx * ca + dy * sa) / rx;
      const v = (-dx * sa + dy * ca) / ry;
      const r2 = u * u + v * v * (1 + 0.6 * u);
      if (r2 >= 1) return;
      const streak = noise2(v * ry * 2.2, u * 1.2, seed);
      const val = st * (1 - r2) * (0.35 + 0.9 * smoothstep(0.3, 0.75, streak));
      if (val > f.surf[k]) f.surf[k] = val;
    });
  }
}

function fingerprints(f: GlueField, rng: Rng, edges: number[], count: number, strength: number): void {
  for (let i = 0; i < count; i++) {
    const p = pointOutside(f, rng, edges, 1.5, 7);
    if (!p) continue;
    const [x, y, nx, ny] = p;
    // the finger presses the piece down at the edge: print oriented roughly towards the piece
    const ang = Math.atan2(ny, nx) + Math.PI / 2 + rng.gauss() * 0.4;
    f.stamps.push({ kind: 'fingerprint', cx: x, cy: y, rx: rng.range(5.5, 7.5), ry: rng.range(7.5, 9.5), angle: ang, strength: strength * rng.range(0.6, 1), seed: rng.int(0, 1 << 30) });
  }
}

function drops(f: GlueField, rng: Rng, edges: number[], count: number, r0: number, r1: number, h: number, glit = 0, dMax = 9): void {
  for (let i = 0; i < count; i++) {
    const p = pointOutside(f, rng, edges, r1 * 0.6, Math.max(r1 * 0.6 + 0.2, dMax));
    if (!p) continue;
    const r = rng.range(r0, r1);
    f.dome(p[0], p[1], r * rng.range(1, 1.5), r, rng.range(0, Math.PI), h * rng.range(0.6, 1), 1, glit, 0.18, rng.int(0, 1 << 30));
  }
}

/**
 * Pressing the piece down flattens the wet glue: patches spread outwards by up to `radiusMm`
 * (irregularly). Returns a new pattern; the spread rim is a little thinner than the core.
 */
export function spreadPatches(f: GlueField, P: Float32Array, radiusMm: number, seed: number): Float32Array {
  if (radiusMm <= 0.05) return P;
  const n = P.length;
  const feat = new Uint8Array(n);
  let any = false;
  for (let k = 0; k < n; k++) if (P[k] > 0.5) { feat[k] = 1; any = true; }
  if (!any) return P;
  const { dist2 } = edt(feat, f.w, f.h);
  const N = f.lowNoise(0.09, seed, 3);
  const maxR = radiusMm * 1.55;
  const maxD2 = (maxR / f.mm) ** 2;
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let v = P[k];
    const d2 = dist2[k];
    if (v < 1 && d2 > 0 && d2 < maxD2) {
      const d = Math.sqrt(d2) * f.mm;
      const rad = radiusMm * (0.45 + 1.1 * N[k]);
      v = Math.max(v, 0.8 * smoothstep(rad, rad * 0.55, d));
    }
    out[k] = v;
  }
  return out;
}

export function paintPva(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const cnt = a.count ?? 1, sz = a.size ?? 1;
  const r = rng.float();
  const pattern: PvaPattern = r < 0.4 ? 'dots' : r < 0.65 ? 'zigzag' : r < 0.85 ? 'outline' : 'puddle';
  const P0 = wetPatches(f, rng, A, M, pattern, lerp(0.45, 1, sz));
  // more glue (and a heavier press) spreads further towards the edges
  const P = spreadPatches(f, P0, lerp(0.8, 4.5, A) * lerp(0.6, 1.5, M) * lerp(0.6, 1, sz), rng.int(0, 1 << 30));
  writeUnder(f, P);
  const porous = a.paper.inkAbsorption;
  // squeeze-out bead: glue pushed out where the spread patch meets the edge
  // (a small piece gets a small dot of glue: a narrower bead)
  const bw = lerp(0.18, 2.3, M) * lerp(0.7, 1.2, A) * (1 - 0.35 * porous) * lerp(0.55, 1, sz) * (a.spread ?? 1);
  pressedOut(f, P, bw, lerp(0.35, 1, M), rng.int(0, 1 << 30), a.skill ?? 0.5, 0.12 * physicsOf(a));
  edgeLine(f, P, 0.25 * (0.3 + M), 0.2);
  const edges = edgeCells(f);
  smudges(f, rng, edges, countOf(rng, M * rng.range(0.5, 3.5) * cnt), 0.45, sz);
  if (M > 0.4) fingerprints(f, rng, edges, countOf(rng, rng.float() * M * 2.4 * cnt), 0.5);
  drops(f, rng, edges, countOf(rng, M * rng.range(0, 4) * cnt), 0.5, 1.6, 0.7, 0, lerp(2.5, 9, sz));
}

// ---------------------------------------------------------------------------
// Rubber cement
// ---------------------------------------------------------------------------

export function paintRubberCement(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const cnt = a.count ?? 1, sz = a.size ?? 1;
  const seed = rng.int(0, 1 << 30);
  // brushed-on even coat; low amounts leave brushy patches
  const bang = rng.range(0, Math.PI);
  const bc = Math.cos(bang), bs = Math.sin(bang);
  const N1 = f.lowNoise(0.06, seed + 1, 3);
  for (let k = 0; k < f.sd.length; k++) {
    if (!f.inside[k]) continue;
    const [x, y] = cellXY(f, k);
    const brush = noise2((-x * bs + y * bc) * 0.18, (x * bc + y * bs) * 0.03, seed);
    const v = N1[k] * 0.5 + brush * 0.5 + A * 0.9 - 0.25;
    f.under[k] = smoothstep(0.15, 0.4, v);
  }
  // excess film around the edge (amber, rubbery), irregular outline
  const filmVis = smoothstep(0, 0.3, M);
  if (filmVis > 0) {
    const maxW = (M * 6 + 1) * lerp(0.5, 1, sz);
    const N2 = f.lowNoise(0.1, seed + 2, 3);
    const N4 = f.lowNoise(0.5, seed + 4, 2);
    for (let k = 0; k < f.sd.length; k++) {
      const sd = f.sd[k];
      if (sd >= 0 || sd < -maxW) continue;
      const ni = f.nearestInside[k];
      if (ni < 0) continue;
      const bandW = M * (0.6 + 5 * N2[ni] ** 1.5) * lerp(0.5, 1, sz);
      const d = -sd;
      if (d > bandW) continue;
      const [x, y] = cellXY(f, k);
      const streak = noise2((-x * bs + y * bc) * 1.4, (x * bc + y * bs) * 0.1, seed + 3);
      const v = filmVis * f.under[ni] * (0.45 + 0.35 * N4[k] + 0.2 * streak) * smoothstep(bandW, bandW - 0.5, d);
      if (v > f.surf[k]) f.surf[k] = v;
    }
  }
  // rolled crumbs where excess was rubbed off: small, along the film band, close to the edge
  const edges = edgeCells(f);
  edgeCrumbs(f, rng, edges, countOf(rng, (M * 9 + (M > 0.08 ? 1 : 0)) * cnt), {
    dMin: 0.1,
    dMax: lerp(1.2, 3, M) * lerp(0.6, 1, sz),
    rMin: 0.13,
    rMax: 0.3,
    elong: [1.8, 3.6],
    h: [0.55, 1],
  });
}

// ---------------------------------------------------------------------------
// Spray adhesive
// ---------------------------------------------------------------------------

export function paintSpray(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const cnt = a.count ?? 1;
  const seed = rng.int(0, 1 << 30);
  // a full coat unless very little was sprayed: skip the noise when it cannot matter
  if (A - 0.3 >= 0.35) {
    for (let k = 0; k < f.sd.length; k++) if (f.inside[k]) f.under[k] = 1;
  } else {
    const N = f.lowNoise(0.04, seed, 3);
    for (let k = 0; k < f.sd.length; k++) if (f.inside[k]) f.under[k] = smoothstep(0.05, 0.35, A + (N[k] - 0.5) * 0.6);
  }
  const dens = smoothstep(0, 0.25, M) * lerp(0.55, 1, A);
  if (dens <= 0) return;
  const lambda = 2 + 9 * M;
  const phi = rng.range(0, Math.PI * 2);
  const bias = rng.range(0.4, 0.85);
  const N = f.lowNoise(0.14, seed + 1, 3);
  // beyond ~6 decay lengths the density is < 0.3 %
  const far = lambda * (1 + bias) * 6;
  for (let k = 0; k < f.sd.length; k++) {
    const sd = f.sd[k];
    if (sd >= 0 || sd < -far) continue;
    const [x, y] = cellXY(f, k);
    const ang = Math.atan2(y - f.cy, x - f.cx);
    const dir = 1 + bias * Math.cos(ang - phi);
    const d = -sd / (lambda * dir * 0.5 + lambda * 0.5);
    const v = dens * Math.exp(-d) * (0.7 + 0.6 * N[k]) * smoothstep(0, 0.25, -sd);
    if (v > f.surf[k]) f.surf[k] = clamp01(v);
  }
  // occasional spitting droplets
  const edges = edgeCells(f);
  const n = countOf(rng, M * rng.range(2, 9) * cnt);
  for (let i = 0; i < n; i++) {
    const p = pointOutside(f, rng, edges, 0.5, lambda * 1.5);
    if (!p) continue;
    const r = rng.range(0.12, 0.4);
    f.stamps.push({ kind: 'blob', cx: p[0], cy: p[1], rx: r, ry: r * rng.range(0.8, 1), angle: rng.range(0, Math.PI), h: rng.range(0.4, 0.8), surf: 1, glit: 0, irr: 0.15, seed: rng.int(0, 1 << 30) });
  }
}

// ---------------------------------------------------------------------------
// Glitter glue
// ---------------------------------------------------------------------------

export function paintGlitterGlue(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const cnt = a.count ?? 1, sz = a.size ?? 1;
  const pattern: PvaPattern = rng.chance(0.55) ? 'zigzag' : 'dots';
  // narrow pieces (letter strokes, ribbons): the glue spread from a line down the middle reaches both
  // edges everywhere, which outlined every letter in a thick continuous glitter rim. Less spread and
  // a thinner bead where the piece is narrow.
  const nar = Math.min(1, Math.max(0.35, f.maxInsideSd / 5));
  const P0 = wetPatches(f, rng, A, M, pattern, 0.7 * lerp(0.5, 1, sz));
  const P = spreadPatches(f, P0, lerp(0.5, 3, A) * lerp(0.6, 1.4, M) * lerp(0.6, 1, sz) * lerp(0.5, 1, nar), rng.int(0, 1 << 30));
  writeUnder(f, P);
  const bw = lerp(0.1, 2.6, M) * lerp(0.7, 1.15, A) * lerp(0.55, 1, sz) * nar * (a.spread ?? 1);
  // narrow pieces: the bead breaks up into segments on part of the outline (a word must not come
  // out with every letter outlined in a continuous glitter rim)
  const gate = nar >= 1 ? 1 : lerp(0.4, 1, (nar - 0.35) / 0.65);
  squeezeBead(f, P, bw, { seed: rng.int(0, 1 << 30), hNorm: lerp(0.4, 1, M), glit: 1, lumpy: 0.8, minW: 0.25, gate, physics: physicsOf(a) });
  const edges = edgeCells(f);
  // a few gel blobs that stayed attached to the bead (not loose dots on the card: those read as confetti)
  drops(f, rng, edges, countOf(rng, M * rng.range(0.5, 2.5) * cnt), 0.45, 1.1, 0.85, 1, lerp(0.8, 2.2, M) * lerp(0.6, 1, sz) + bw * 0.6);
  // stray flakes: glitter gets everywhere, but as sparse single specks fading out within a few mm
  const stray = M * 0.14 * Math.min(1, Math.sqrt(cnt));
  if (stray > 0.008) {
    const seed = rng.int(0, 1 << 30);
    const N = f.lowNoise(0.12, seed, 3);
    const reachMm = lerp(2, 4.5, M) * lerp(0.6, 1, sz);
    for (let k = 0; k < f.sd.length; k++) {
      const sd = f.sd[k];
      if (sd >= 0 || sd < -reachMm * 4) continue;
      const v = stray * Math.exp(sd / reachMm) * smoothstep(0.3, 0.7, N[k]);
      if (v > f.glit[k]) f.glit[k] = v;
    }
  }
}

// ---------------------------------------------------------------------------
// Hot glue
// ---------------------------------------------------------------------------

export function paintHotGlue(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const cnt = a.count ?? 1, sz = a.size ?? 1;
  const P = new Float32Array(f.sd.length);
  const seed = rng.int(0, 1 << 30);
  const nBlobs = Math.max(1, Math.min(8, Math.round((f.area / 700) * lerp(0.6, 1.4, A) + rng.range(0.5, 1.5))));
  // the dabs of hot glue under the paper (hidden by the piece: they bond it, and feed the squeeze-out)
  const blobs: HotBlob[] = [];
  for (let tries = 0; blobs.length < nBlobs && tries < nBlobs * 30; tries++) {
    const x = lerp(f.minX, f.maxX, rng.float());
    const y = lerp(f.minY, f.maxY, rng.float());
    const r = rng.range(3.5, 7) * lerp(0.75, 1.2, A) * lerp(0.45, 1, sz);
    const sd = f.sdAt(x, y);
    if (sd < r * lerp(0.9, -0.15, M)) continue;
    if (blobs.some((b) => Math.hypot(b.x - x, b.y - y) < r * 1.6)) continue;
    blobs.push({ x, y, r });
    paintDisc(f, P, x, y, r, 0.5, 0.3, seed + tries);
  }
  if (!blobs.length) {
    // tiny piece: one blob in the middle
    const r = Math.max(1.5, Math.min(5, f.maxInsideSd));
    blobs.push({ x: f.cx, y: f.cy, r });
    paintDisc(f, P, f.cx, f.cy, r, 0.5, 0.25, seed);
  }
  writeUnder(f, P);
  // what shows: a thin film squeezed out along the edge where a blob reaches it, lobes that oozed
  // out further (some with the pointed tail of the lifting nozzle), a few drips, a few hairs
  // how much too much this hand lays: 1 = Weekend crafter, 0 = God-like (nothing comes out), little at Master
  const over = hotOverdose(a.skill ?? 0.5);
  const bw = Math.max(0.01, lerp(0.45, 3.0, M) * lerp(0.75, 1.2, A) * lerp(0.55, 1, sz) * Math.min(1.2, over));
  const lobes: HotLobe[] = [];
  const tails: HotTail[] = [];
  const tips: [number, number, number][] = [];
  const all = edgeCells(f);
  // only where glue reached the edge
  const fed = all.filter((k) => {
    const ni = f.nearestInside[k];
    return ni >= 0 && f.under[ni] >= 0.35;
  });
  const edges = fed.length ? fed : all;
  const ls = lerp(0.6, 1, sz);
  const addLobe = (x: number, y: number, nx: number, ny: number, r: number, T: number, tailChance: number) => {
    const along = Math.atan2(ny, nx) + Math.PI / 2 + rng.gauss() * 0.35;
    const L: HotLobe = { x, y, a: r * rng.range(1.2, 2.4), b: r * rng.range(0.65, 0.95), ang: along, T };
    lobes.push(L);
    if (rng.chance(tailChance)) {
      const t = lobeTail(rng, L, Math.atan2(ny, nx) + rng.gauss() * 1.0, ls);
      tails.push(t.tail);
      tips.push(t.tip);
    }
  };
  if (edges.length) {
    // oozed-out lobes, centred on the edge
    const nOoze = countOf(rng, (M * rng.range(1.2, 4) + (M > 0.25 ? 0.6 : 0)) * cnt * over);
    for (let i = 0; i < nOoze; i++) {
      const k = edges[rng.int(0, edges.length - 1)];
      const [ex, ey] = cellXY(f, k);
      const [nx, ny] = outward(f, ex, ey);
      const r = rng.range(1.5, 3.4) * lerp(0.85, 1.2, A) * ls;
      const off = r * rng.range(0.05, 0.7);
      addLobe(ex + nx * off, ey + ny * off, nx, ny, r, Math.min(2.2, Math.max(0.5, r * rng.range(0.4, 0.7))), 0.4);
    }
    // drips on the card next to the piece
    // (a drop that lands beside the piece is a clumsy accident)
    const nDrip = countOf(rng, M * rng.range(0.3, 2.2) * cnt * Math.max(0, over - 0.6));
    for (let i = 0; i < nDrip; i++) {
      const p = pointOutside(f, rng, edges, 1.8, lerp(3, 8, sz));
      if (!p) continue;
      const r = rng.range(0.9, 2.1) * lerp(0.8, 1, sz);
      addLobe(p[0], p[1], p[2], p[3], r, Math.min(1.6, Math.max(0.45, r * rng.range(0.45, 0.7))), 0.55);
    }
  }
  // (what rose over the edge is the same glue: its part beside the piece belongs to this mass)
  const climbed = climbLobes(f.ringsMm, { seed: a.seed, mess: M, amount: A, over: hotOverdose(a.skill ?? 0.5) });
  lobes.push(...climbed.lobes);
  tails.push(...climbed.tails);
  renderHot(f, { lobes, tails, band: { bw, seed: seed + 1, blobs }, seed: seed + 2, wobble: lerp(0.3, 0.55, M), tuck: true });
  meltTogether(f, 0.45);
  // angel hair is no longer stamped here (3-6 mm strands inside the piece field): real strings are 20-150 mm and leave the
  // piece, so they are their own skill-dependent map (hotStringMap.ts, drawn by gluePass.ts). `tips` stays for the lobes' tails.
  void tips;
}

// ---------------------------------------------------------------------------
// Foam pads
// ---------------------------------------------------------------------------

/**
 * Stamp one foam pad (square of foam tape) into the field: R under the piece, G/B where it sticks
 * out. Die-cut pads have rounded corners; hand-cut ones (snipped off a foam strip with scissors) are
 * a little skewed with sharper corners. The cut itself is clean.
 */
export function stampFoamPad(
  f: GlueField,
  x: number,
  y: number,
  size: number,
  ang: number,
  o: { handCut: boolean; seed: number; aspect?: number; skew?: number; onlyOutside?: boolean },
): void {
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const hx = (size / 2) * (o.aspect ?? 1), hy = size / 2 / (o.aspect ?? 1);
  const skew = o.skew ?? 0;
  const rc = o.handCut ? 0.25 : Math.min(1.1, size * 0.14);
  const R = Math.max(hx, hy) * 1.5 + 0.5;
  const sd = o.seed, ramp = Math.max(0.2, 1.4 * f.mm);
  f.box(x - R, y - R, x + R, y + R, (k, X, Y) => {
    const dx = X - x, dy = Y - y;
    let u = dx * ca + dy * sa;
    const v = -dx * sa + dy * ca;
    u -= v * skew;
    const au = Math.abs(u), av = Math.abs(v);
    // rounded rectangle distance
    const qx = Math.max(au - hx + rc, 0), qy = Math.max(av - hy + rc, 0);
    let d = Math.hypot(qx, qy) + Math.min(Math.max(au - hx + rc, av - hy + rc), 0) - rc;
    if (d > 0.6) return;
    // (scissors do not go quite straight)
    if (o.handCut) d += (noise2(X * 0.7, Y * 0.7, sd + 1) - 0.5) * 0.12;
    // (the ramp is as wide as a cell: a steeper one makes steps of a slanting edge)
    const cov = Math.max(0, Math.min(1, 0.5 - d / ramp));
    if (cov <= 0) return;
    if (f.inside[k] && !o.onlyOutside && cov > f.under[k]) f.under[k] = cov;
    // the part of a pad sticking out from under the piece: flat top, upright sides. It goes on a little under the paper, or there is a gap beside it
    if (f.sd[k] < 1.5 * f.mm) {
      if (cov > f.surf[k]) f.surf[k] = cov;
      if (cov > f.height[k]) f.height[k] = cov;
    }
  });
}

/** How far (mm) a small child's pads stick out where they do; nobody's do from Weekend crafter up. */
const PAD_OUT_MM = 1.5;
/** What is left of the piece round a pad that was cut to fit, and the narrowest strip of foam anybody cuts. */
const PAD_CLEAR_MM = 0.25, PAD_LEAST_MM = 0.8;

/** Half the width and half the length of the biggest pad up to `size` that fits under the piece at (x, y), and how it lies. */
function fitPad(f: GlueField, x: number, y: number, size: number, ang: number, clear: number): [number, number, number] {
  const free = f.sdAt(x, y) - clear, most = size / 2, w = Math.max(PAD_LEAST_MM / 2, Math.min(most, free * 0.9));
  let best = 0, turn = ang;
  for (let i = 0; i < 8 && best < most; i++) {
    const t = ang + ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 8, c = Math.cos(t), s = Math.sin(t);
    const fits = (u: number): boolean => [u, -u].every((p) => [w, 0, -w].every((v) => f.sdAt(x + p * c - v * s, y + p * s + v * c) >= clear));
    let u = 0;
    while (u < most && fits(Math.min(most, u + 0.25))) u += 0.25;
    if (u > best + 0.1) {
      best = Math.min(most, u);
      turn = t;
    }
  }
  return [w, Math.max(PAD_LEAST_MM / 2, best), turn];
}

export function paintFoamPads(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount;
  const cnt = a.count ?? 1;
  // Only a sloppy crafter lets pads stick out, and on small pieces (letters) it is rarer still:
  // a word should not show a white pad under every letter. The chance is proportional to the area
  // (count scale): a sloppy letter's pads stick out further than a big piece's (a standard pad is
  // wider than a letter stroke), so a word of N letters should get about one sloppy piece, like a
  // single piece of the same total area (with cnt * 2.5 a word showed 3-4x the pads).
  const sloppy = rng.chance(Math.min(1, a.mess * 1.6 * Math.min(1, cnt)));
  const M = sloppy ? a.mess : a.mess * 0.1;
  const handCut = rng.chance(0.45);
  const big = Math.max(f.maxX - f.minX, f.maxY - f.minY);
  // pads are cut down to fit a thin strip (ribbon, trunk); a child doesn't always bother
  const clear = PAD_CLEAR_MM - (sloppy ? (PAD_CLEAR_MM + PAD_OUT_MM) * Math.max(0, 1 - 2 * (a.skill ?? 0.5)) : 0);
  const r = f.maxInsideSd;
  const fit = 2 * r * lerp(0.8, 1.6, M);
  const size = Math.max(2, Math.min(rng.range(6, 10), big * 0.38, Math.max(3.5 * M, fit)));
  const spacing = Math.max(size * 1.8, lerp(34, 20, A));
  const theta = f.axis + rng.gauss() * 0.05;
  const c = Math.cos(theta), s = Math.sin(theta);
  const pads: [number, number, number][] = [];
  const n = Math.ceil(big / spacing) + 2;
  const keep = Math.min(size * 0.72, r * 0.85) * (1 - M * 0.85);
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      const gu = i * spacing + rng.gauss() * spacing * 0.12;
      const gv = j * spacing + rng.gauss() * spacing * 0.12;
      const x = f.cx + gu * c - gv * s;
      const y = f.cy + gu * s + gv * c;
      if (f.sdAt(x, y) < keep) continue;
      pads.push([x, y, theta + rng.gauss() * 0.15]);
    }
  // thin or oddly shaped parts the grid missed: greedily add pads along the thickest stretches
  {
    const step = Math.max(1, Math.round(1 / f.mm));
    const cand: number[] = [];
    for (let j = 0; j < f.h; j += step) for (let i = 0; i < f.w; i += step) {
      const k = j * f.w + i;
      if (f.sd[k] >= keep) cand.push(k);
    }
    cand.sort((p, q) => f.sd[q] - f.sd[p]);
    const minD2 = (spacing * 0.85) ** 2;
    for (const k of cand) {
      const [x, y] = cellXY(f, k);
      let near = false;
      for (const [px, py] of pads) if ((px - x) ** 2 + (py - y) ** 2 < minD2) { near = true; break; }
      if (!near) pads.push([x, y, theta + rng.gauss() * 0.15]);
    }
  }
  if (!pads.length) {
    // place one on the thickest point
    let best = -1, bk = 0;
    for (let k = 0; k < f.sd.length; k++) if (f.sd[k] > best) { best = f.sd[k]; bk = k; }
    const [x, y] = cellXY(f, bk);
    pads.push([x, y, theta]);
  }
  for (const [x, y, ang] of pads) {
    const [w, l, turn] = fitPad(f, x, y, size * rng.range(0.92, 1.08), ang, clear);
    stampFoamPad(f, x, y, 2 * Math.sqrt(w * l), turn, {
      handCut,
      seed: rng.int(0, 1 << 30),
      aspect: Math.sqrt(l / w) * (handCut ? rng.range(0.96, 1.04) : 1),
      skew: handCut ? rng.gauss() * 0.04 : 0,
    });
  }
}
