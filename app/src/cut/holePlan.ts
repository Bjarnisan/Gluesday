/**
 * Scissors v2, subject holes (design section 4.1, H1-H8): found once, sized by their TRUE inscribed diameter,
 * decided without a seed, ranked rotation-invariantly, and given a technique (pierce / slit / fold) from the
 * look seed so copies of a piece cut the same holes the same way.
 *
 *   findHoles   H1 find (designed: the outline's nested negative rings, exact; traced: the background components
 *               of the subject coverage on the work grid that do not touch the border) and H2 size (2 x max EDT
 *               inside the hole on a fine local grid, plus area and centroid).
 *   decideHoles H3 decide ('Leave' fills; 'Cut out' cuts every designed hole and traced holes above a skill
 *               floor; 'auto' cuts holes of at least D_auto = contract holeMm x physics, x1.3 traced),
 *               H4 rank, H5 hole margin, H7 technique (fold needs mirror symmetry; card halves the poke share
 *               below Weekend crafter).
 *   slitTargets H8 access slits chain to the nearest already-open region (outer ring or an earlier slit hole).
 *
 * All lengths in mm unless named Px. Deterministic: hash32 / hashU01 only.
 */
import type { Research } from '../model/skill';
import type { PieceSource } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, bounds, centroid, nestingDepths, normalizeOrientation, perimeter, pointInRing, resample, signedArea, type Ring } from '../geometry/polygon';
import { rasterizeCoverage } from '../geometry/raster';
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { atLevel, beyondHumanScale, hash32, hashU01, minFeatureMm, skillRow, type Level7 } from './scale';
import type { HoleTechnique } from './planTypes';

// ---------------------------------------------------------------------------------------------------------------
// Small shared helpers (also used by plan.ts)
// ---------------------------------------------------------------------------------------------------------------

/** Uniform grid hash of points for nearest-vertex queries. */
export class PointHash {
  private cells = new Map<number, number[]>();
  private inv: number;
  constructor(readonly pts: readonly Vec2[], readonly cell: number) {
    this.inv = 1 / Math.max(1e-6, cell);
    for (let i = 0; i < pts.length; i++) {
      const k = this.key(Math.floor(pts[i][0] * this.inv), Math.floor(pts[i][1] * this.inv));
      let l = this.cells.get(k);
      if (!l) this.cells.set(k, (l = []));
      l.push(i);
    }
  }
  private key(ix: number, iy: number): number {
    return (ix + 32768) * 65536 + (iy + 32768);
  }
  /** Index of the nearest point within maxDist (Infinity = unbounded search up to 64 rings), or -1. */
  nearest(x: number, y: number, maxDist = Infinity): { i: number; d: number } {
    const cx = Math.floor(x * this.inv), cy = Math.floor(y * this.inv);
    let best = -1, bd = maxDist * maxDist;
    const maxR = Number.isFinite(maxDist) ? Math.ceil(maxDist * this.inv) + 1 : 64;
    for (let r = 0; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const l = this.cells.get(this.key(cx + dx, cy + dy));
          if (!l) continue;
          for (const i of l) {
            const ex = this.pts[i][0] - x, ey = this.pts[i][1] - y;
            const d2 = ex * ex + ey * ey;
            if (d2 < bd) {
              bd = d2;
              best = i;
            }
          }
        }
      // every point in ring r+1 is at least r * cell away
      if (best >= 0 && r * this.cell >= Math.sqrt(bd)) break;
    }
    return { i: best, d: best >= 0 ? Math.sqrt(bd) : Infinity };
  }
  /** Indices of the points within radius of (x, y). */
  within(x: number, y: number, radius: number, out: number[] = []): number[] {
    out.length = 0;
    const r2 = radius * radius;
    const x0 = Math.floor((x - radius) * this.inv), x1 = Math.floor((x + radius) * this.inv);
    const y0 = Math.floor((y - radius) * this.inv), y1 = Math.floor((y + radius) * this.inv);
    for (let iy = y0; iy <= y1; iy++)
      for (let ix = x0; ix <= x1; ix++) {
        const l = this.cells.get(this.key(ix, iy));
        if (!l) continue;
        for (const i of l) {
          const ex = this.pts[i][0] - x, ey = this.pts[i][1] - y;
          if (ex * ex + ey * ey <= r2) out.push(i);
        }
      }
    return out;
  }
}

/** A fine local grid around one hole: signed distance to the subject in cells (+ inside the hole, i.e. waste). */
export interface LocalField {
  /** Mask px per cell. */
  cellPx: number;
  /** Mask px of the top-left corner of cell (0, 0). */
  ox: number;
  oy: number;
  gw: number;
  gh: number;
  /** Signed distance to the subject boundary, cells (+ in the hole's waste, - in the paper / subject). */
  sdf: Float32Array;
  /** Hole coverage 0..1 (1 = waste of this hole). */
  cov: Float32Array;
}

/** Bilinear sample of a local field (cells); outside the grid: -1e3 (paper). */
export function sampleLocal(f: LocalField, x: number, y: number): number {
  const gx = (x - f.ox) / f.cellPx - 0.5, gy = (y - f.oy) / f.cellPx - 0.5;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  if (ix < 0 || iy < 0 || ix + 1 >= f.gw || iy + 1 >= f.gh) return -1e3;
  const fx = gx - ix, fy = gy - iy;
  const k = iy * f.gw + ix;
  const D = f.sdf;
  const a = D[k], b = D[k + 1], c = D[k + f.gw], d = D[k + f.gw + 1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

// ---------------------------------------------------------------------------------------------------------------
// H1 / H2: find and size
// ---------------------------------------------------------------------------------------------------------------

export interface SubjectHole {
  /** Detection index (input order of decideHoles). */
  id: number;
  /** Exact outline (glyphs, shapes) vs traced from the mask. */
  designed: boolean;
  /** Subject hole boundary, mask px, negative orientation (a hole of the subject). */
  ring: Ring;
  /** Subject islands inside the hole (a dot in a ring), mask px, positive orientation. */
  islands: Ring[];
  /** Subject-hole area A_s (hole minus its islands), mm^2. */
  areaMm2: number;
  /** Area centroid of the hole ring, mask px. */
  centroid: Vec2;
  /** Centre of the inscribed circle (max EDT): always inside the hole's waste. Mask px. */
  interior: Vec2;
  /** True inscribed diameter (2 x max EDT), mm. NaN when not measured (too small to matter: diameterUpperMm). */
  diameterMm: number;
  /** Upper bound of the inscribed diameter from the area (a disc), mm. */
  diameterUpperMm: number;
  /** Fine local field (absent when not measured). */
  field?: LocalField;
}

export interface FindHolesOptions {
  /** Work grid (traced subjects are searched on its coverage). */
  grid?: { gx0: number; gy0: number; f: number; gw: number; gh: number };
  /** Subject coverage on the work grid (traced). */
  cov?: Float32Array;
  /** Subject rings already traced on the work grid (marchingSquares of cov at .5): skips a second pass. */
  traced?: Ring[];
  /** Holes whose area-based upper bound diameter is below this are not measured (mm). */
  minUsefulDiameterMm?: number;
}

/** Subject outline rings: designed (normalised) or traced from the work-grid coverage at 50 %. */
export function tracedSubject(cov: Float32Array, g: { gx0: number; gy0: number; f: number; gw: number; gh: number }): Ring[] {
  return marchingSquares(cov, g.gw, g.gh, 0.5, { ox: g.gx0 + 0.5 * g.f, oy: g.gy0 + 0.5 * g.f, cell: g.f });
}

/**
 * H1 + H2. Designed: the outline's negative rings nested inside an outer ring (exact). Traced: the negative rings of
 * the subject coverage traced at 50 % on the work grid (= the background components not connected to the border;
 * the grid cell is the work cell, see the handoff), each re-measured on a fine local grid from the mask.
 */
export function findHoles(src: PieceSource, pxPerMm: number, o: FindHolesOptions = {}): SubjectHole[] {
  const mm2 = pxPerMm * pxPerMm;
  const minUseful = o.minUsefulDiameterMm ?? 0;
  const out: SubjectHole[] = [];
  if (src.outline && src.outline.length) {
    const rings = normalizeOrientation(src.outline);
    const depth = nestingDepths(rings);
    for (let i = 0; i < rings.length; i++) {
      if (depth[i] % 2 !== 1) continue;
      const hole = rings[i];
      const ha = area(hole);
      if (ha <= 0) continue;
      const hb = bounds([hole]);
      // islands: rings one level deeper that sit inside this hole
      const islands: Ring[] = [];
      for (let j = 0; j < rings.length; j++) {
        if (depth[j] !== depth[i] + 1) continue;
        const p = rings[j][0];
        if (p[0] < hb.minX || p[0] > hb.maxX || p[1] < hb.minY || p[1] > hb.maxY) continue;
        if (pointInRing(p[0], p[1], hole)) islands.push(rings[j]);
      }
      const isl = islands.reduce((s, r) => s + area(r), 0);
      const aMm2 = Math.max(0, ha - isl) / mm2;
      const dUp = 2 * Math.sqrt(aMm2 / Math.PI);
      const h: SubjectHole = { id: out.length, designed: true, ring: hole, islands, areaMm2: aMm2, centroid: centroid(hole), interior: centroid(hole), diameterMm: NaN, diameterUpperMm: dUp };
      if (dUp >= minUseful) measureDesigned(h, pxPerMm);
      out.push(h);
    }
    return out;
  }
  if (!o.grid || !o.cov) return out;
  const g = o.grid;
  const rings = o.traced ?? tracedSubject(o.cov, g);
  const holes = rings.filter((r) => signedArea(r) < 0);
  const outersIn = rings.filter((r) => signedArea(r) > 0);
  for (const hole of holes) {
    const ha = area(hole);
    // specks of background (< .05 mm^2) are print noise, not holes
    if (ha < 0.05 * mm2) continue;
    const hb = bounds([hole]);
    const islands = outersIn.filter((r) => {
      const p = r[0];
      return p[0] >= hb.minX && p[0] <= hb.maxX && p[1] >= hb.minY && p[1] <= hb.maxY && pointInRing(p[0], p[1], hole);
    });
    const isl = islands.reduce((s, r) => s + area(r), 0);
    const aMm2 = Math.max(0, ha - isl) / mm2;
    const dUp = 2 * Math.sqrt(aMm2 / Math.PI);
    const h: SubjectHole = { id: out.length, designed: false, ring: hole, islands, areaMm2: aMm2, centroid: centroid(hole), interior: centroid(hole), diameterMm: NaN, diameterUpperMm: dUp };
    if (dUp >= minUseful) measureTraced(h, src, pxPerMm, g.f);
    out.push(h);
  }
  return out;
}

/** Local grid around a hole: cell = clamp(min bbox side / 24, .03, .25) mm, at most ~60k cells. */
function localGridFor(ring: Ring, pxPerMm: number, padPx: number, cellMm?: number): { cellPx: number; ox: number; oy: number; gw: number; gh: number } {
  const b = bounds([ring]);
  const minSideMm = Math.min(b.maxX - b.minX, b.maxY - b.minY) / pxPerMm;
  let cellPx = (cellMm ?? clamp(minSideMm / 24, 0.03, 0.25)) * pxPerMm;
  const W = b.maxX - b.minX + 2 * padPx, H = b.maxY - b.minY + 2 * padPx;
  cellPx = Math.max(cellPx, Math.sqrt((W * H) / 60_000));
  const pad = padPx + 3 * cellPx;
  const ox = b.minX - pad, oy = b.minY - pad;
  const gw = Math.ceil((b.maxX - b.minX + 2 * pad) / cellPx) + 1, gh = Math.ceil((b.maxY - b.minY + 2 * pad) / cellPx) + 1;
  return { cellPx, ox, oy, gw, gh };
}

/** Signed distance (cells) from a hole coverage; fills field, diameter and interior point. */
function finishField(h: SubjectHole, lg: { cellPx: number; ox: number; oy: number; gw: number; gh: number }, cov: Float32Array, pxPerMm: number): void {
  const sdf = sdfFromCoverage(cov, lg.gw, lg.gh, 1, 'both');
  let best = -Infinity, bi = 0;
  for (let i = 0; i < sdf.length; i++)
    if (sdf[i] > best) {
      best = sdf[i];
      bi = i;
    }
  h.field = { ...lg, sdf, cov };
  h.diameterMm = Math.max(0, (2 * best * lg.cellPx) / pxPerMm);
  const ix = bi % lg.gw, iy = (bi - ix) / lg.gw;
  h.interior = [lg.ox + (ix + 0.5) * lg.cellPx, lg.oy + (iy + 0.5) * lg.cellPx];
}

function measureDesigned(h: SubjectHole, pxPerMm: number, cellMm?: number): void {
  const lg = localGridFor(h.ring, pxPerMm, 0, cellMm);
  // the hole as a region (positive), its islands cut out of it
  const cov = rasterizeCoverage([h.ring, ...h.islands], lg.gw, lg.gh, lg.ox, lg.oy, 1 / lg.cellPx);
  finishField(h, lg, cov, pxPerMm);
}

function measureTraced(h: SubjectHole, src: PieceSource, pxPerMm: number, workCellPx: number, cellMm?: number): void {
  const lg = localGridFor(h.ring, pxPerMm, 1.5 * workCellPx, cellMm);
  const { width: MW, height: MH, data } = src.mask;
  const n = lg.gw * lg.gh;
  const hc = new Float32Array(n);
  // hole coverage = 1 - mask, bilinear at the cell centres
  for (let j = 0; j < lg.gh; j++) {
    const y = lg.oy + (j + 0.5) * lg.cellPx - 0.5;
    const iy = Math.floor(y), fy = y - iy;
    for (let i = 0; i < lg.gw; i++) {
      const x = lg.ox + (i + 0.5) * lg.cellPx - 0.5;
      const ix = Math.floor(x), fx = x - ix;
      const m = (xx: number, yy: number) => (xx < 0 || yy < 0 || xx >= MW || yy >= MH ? 0 : data[yy * MW + xx]);
      const v = m(ix, iy) * (1 - fx) * (1 - fy) + m(ix + 1, iy) * fx * (1 - fy) + m(ix, iy + 1) * (1 - fx) * fy + m(ix + 1, iy + 1) * fx * fy;
      hc[j * lg.gw + i] = 1 - v / 255;
    }
  }
  // keep only this hole's component (4-connected through cells more than half waste), dilated by one cell
  // for the anti-aliased rim
  let seed = -1;
  const cx = Math.floor((h.centroid[0] - lg.ox) / lg.cellPx), cy = Math.floor((h.centroid[1] - lg.oy) / lg.cellPx);
  if (cx >= 0 && cy >= 0 && cx < lg.gw && cy < lg.gh && hc[cy * lg.gw + cx] > 0.5 && pointInRing(h.centroid[0], h.centroid[1], h.ring)) seed = cy * lg.gw + cx;
  if (seed < 0) {
    let bv = 0.5;
    for (let j = 0; j < lg.gh && seed < 0; j++)
      for (let i = 0; i < lg.gw; i++) {
        const k = j * lg.gw + i;
        if (hc[k] <= bv) continue;
        const px = lg.ox + (i + 0.5) * lg.cellPx, py = lg.oy + (j + 0.5) * lg.cellPx;
        if (pointInRing(px, py, h.ring)) {
          seed = k;
          break;
        }
      }
  }
  const comp = new Uint8Array(n);
  if (seed >= 0) {
    const stack = new Int32Array(n);
    let sp = 0;
    stack[sp++] = seed;
    comp[seed] = 1;
    while (sp > 0) {
      const k = stack[--sp];
      const i = k % lg.gw, j = (k - i) / lg.gw;
      const nb = [i > 0 ? k - 1 : -1, i + 1 < lg.gw ? k + 1 : -1, j > 0 ? k - lg.gw : -1, j + 1 < lg.gh ? k + lg.gw : -1];
      for (const q of nb)
        if (q >= 0 && !comp[q] && hc[q] > 0.5) {
          comp[q] = 1;
          stack[sp++] = q;
        }
    }
  }
  const cov = new Float32Array(n);
  for (let j = 0; j < lg.gh; j++)
    for (let i = 0; i < lg.gw; i++) {
      const k = j * lg.gw + i;
      let near = comp[k];
      if (!near) {
        if (i > 0 && comp[k - 1]) near = 1;
        else if (i + 1 < lg.gw && comp[k + 1]) near = 1;
        else if (j > 0 && comp[k - lg.gw]) near = 1;
        else if (j + 1 < lg.gh && comp[k + lg.gw]) near = 1;
      }
      cov[k] = near ? hc[k] : 0;
    }
  finishField(h, lg, cov, pxPerMm);
  // the traced hole outline and its islands, from the fine field
  const rings = marchingSquares(cov, lg.gw, lg.gh, 0.5, { ox: lg.ox + 0.5 * lg.cellPx, oy: lg.oy + 0.5 * lg.cellPx, cell: lg.cellPx });
  let outer: Ring | null = null;
  for (const r of rings) if (signedArea(r) > 0 && (!outer || area(r) > area(outer))) outer = r;
  if (outer && outer.length >= 3) {
    h.ring = outer.slice().reverse();
    h.islands = rings.filter((r) => signedArea(r) < 0 && area(r) > 0.05 * pxPerMm * pxPerMm).map((r) => r.slice().reverse());
    h.centroid = centroid(h.ring);
  }
}

/** Re-measures a hole's local field at a given cell (mm): H6 plans each cut hole at clamp(D/24, .03 mm, work cell). */
export function refineHoleField(h: SubjectHole, src: PieceSource, pxPerMm: number, workCellPx: number, cellMm: number): LocalField | undefined {
  const copy: SubjectHole = { ...h, field: undefined };
  if (h.designed) measureDesigned(copy, pxPerMm, cellMm);
  else measureTraced(copy, src, pxPerMm, workCellPx, cellMm);
  return copy.field;
}

// ---------------------------------------------------------------------------------------------------------------
// H3 - H7: decide, rank, margin, technique
// ---------------------------------------------------------------------------------------------------------------

/** 'Cut out' floor for TRACED holes (inscribed diameter, mm; row kind P). */
export const D_CUTOUT_TRACED: Level7 = [6, 5, 4, 3, 2, 1.5, 1.2];
/** Technique shares by level (pierce, slit, fold), section 7 "Holes". God-like: always a poke with the tip. */
export const TECHNIQUE_PIERCE: Level7 = [0, 0, 0, 0.25, 0.8, 0.9, 0.97];
export const TECHNIQUE_SLIT: Level7 = [0.9, 0.9, 0.8, 0.45, 0.05, 0, 0];
/** Thick card (>= .25 mm) halves the pierce share below Weekend crafter (moved to slit). */
export const CARD_THICKNESS_MM = 0.25;

/** Scissors 'auto' hole size (inscribed diameter, mm): contract holeMm x physics (Infinity below Kindergarten). */
export function scissorsAutoHoleMm(r: Research, physics: number): number {
  return minFeatureMm('scissors', r).holeMm * physics;
}

export interface DecideHolesOptions {
  fillHoles: boolean | 'auto';
  /** Ladder value, research index, beyondHumanScale, beyondPhysicsScale. */
  ladder: number;
  r: Research;
  human: number;
  physics: number;
  /** Requested margin m and the aim margin m_a (mm). */
  marginMm: number;
  aimMarginMm: number;
  /** look.cut.seed (copies share it: same technique per hole). */
  lookSeed: number;
  /** The piece's cut seed (marks seed). */
  cutSeed: number;
  /** Grain angle (radians, mask px space). */
  grainAngle: number;
  /** Area centroid of the piece (mask px). */
  pieceCentroid: Vec2;
  /** Paper thickness (mm): card halves the poke share below Weekend crafter. */
  thicknessMm: number;
  pxPerMm: number;
}

export interface HoleDecision {
  cut: boolean;
  /** 'leave', 'cutout', 'auto', 'small' (below the floor), 'tiny' (below the designed .4 mm^2 / .25 mm inradius). */
  reason: 'leave' | 'cutout' | 'auto' | 'small' | 'tiny';
  rank: number;
  /** Hole margin m_h (mm, H5). */
  marginMm: number;
  technique: HoleTechnique;
  /** Marks seed: hash(piece cut seed, rank). */
  seed: number;
  fold?: { p: Vec2; d: Vec2; across: boolean };
}

/** H4: rotation-invariant hole order (area desc within .5 %, then centroid distance, then angle to the grain). */
export function rankHoles(holes: readonly SubjectHole[], pieceCentroid: Vec2, grainAngle: number, pxPerMm: number): number[] {
  const key = holes.map((h) => {
    const dx = h.centroid[0] - pieceCentroid[0], dy = h.centroid[1] - pieceCentroid[1];
    const dist = Math.round(Math.hypot(dx, dy) / pxPerMm / 0.25);
    let ang = Math.atan2(dy, dx) - grainAngle;
    ang = ((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return { a: h.areaMm2, dist, ang };
  });
  const order = holes.map((_h, i) => i);
  order.sort((i, j) => {
    const A = key[i], B = key[j];
    if (Math.abs(A.a - B.a) > 0.005 * Math.max(A.a, B.a)) return B.a - A.a;
    if (A.dist !== B.dist) return A.dist - B.dist;
    if (Math.abs(A.ang - B.ang) > 1e-6) return A.ang - B.ang;
    return i - j;
  });
  const rank = new Array<number>(holes.length);
  order.forEach((hi, r) => (rank[hi] = r));
  return rank;
}

/** Area of the hole left after a margin m_h (mm^2), from the local field. */
function shrunkAreaMm2(h: SubjectHole, mhMm: number, pxPerMm: number): number {
  const f = h.field;
  if (!f) return h.areaMm2;
  const thr = (mhMm * pxPerMm) / f.cellPx;
  let n = 0;
  for (let i = 0; i < f.sdf.length; i++) if (f.sdf[i] > thr) n++;
  return (n * f.cellPx * f.cellPx) / (pxPerMm * pxPerMm);
}

/** H5: m_h = min(m_a, .4 x D / 2) for m >= 0 (a hole never closes because of the border), m for m < 0. */
export function holeMarginMm(marginMm: number, aimMarginMm: number, diameterMm: number): number {
  if (marginMm < 0) return marginMm;
  return Math.max(0, Math.min(aimMarginMm, 0.4 * 0.5 * (Number.isFinite(diameterMm) ? diameterMm : 0)));
}

/**
 * H3 + H4 + H5 + H7 for every subject hole (aligned with `holes`). No seed in the cut decision: copies cut the same
 * holes; the technique comes from (look seed, rank) so copies also use the same technique per hole.
 */
export function decideHoles(holes: readonly SubjectHole[], o: DecideHolesOptions): HoleDecision[] {
  const rank = rankHoles(holes, o.pieceCentroid, o.grainAngle, o.pxPerMm);
  const dAuto = scissorsAutoHoleMm(o.r, o.physics);
  const dCutTraced = skillRow('P', o.ladder, D_CUTOUT_TRACED);
  return holes.map((h, i) => {
    const D = Number.isFinite(h.diameterMm) ? h.diameterMm : h.diameterUpperMm;
    const mh = holeMarginMm(o.marginMm, o.aimMarginMm, D);
    let cut = false;
    let reason: HoleDecision['reason'] = 'leave';
    if (o.fillHoles === true) {
      cut = false;
      reason = 'leave';
    } else if (o.fillHoles === false) {
      if (h.designed) {
        // seed-free: the shrunk area at the REQUESTED margin (the aim margin is a per-piece draw)
        cut = D >= 0.5 && shrunkAreaMm2(h, Math.max(0, holeMarginMm(o.marginMm, o.marginMm, D)), o.pxPerMm) >= 0.4;
        reason = cut ? 'cutout' : 'tiny';
      } else {
        cut = D >= dCutTraced;
        reason = cut ? 'cutout' : 'small';
      }
    } else {
      cut = D >= dAuto * (h.designed ? 1 : 1.3);
      reason = cut ? 'auto' : 'small';
    }
    const seed = hash32(o.cutSeed, 0x4f00 + rank[i]);
    const dec: HoleDecision = { cut, reason, rank: rank[i], marginMm: mh, technique: 'pierce', seed };
    if (cut) {
      const t = chooseTechnique(h, rank[i], D, o);
      dec.technique = t.technique;
      if (t.fold) dec.fold = t.fold;
    }
    return dec;
  });
}

/** Technique shares (pierce, slit, fold) at a ladder value; God-like = always a poke. */
export function techniqueShares(ladder: number, thicknessMm: number): { pierce: number; slit: number; fold: number } {
  let pierce = skillRow('Q', ladder, TECHNIQUE_PIERCE, 1);
  const hS = beyondHumanScale(ladder);
  let slit = atLevel(ladder, TECHNIQUE_SLIT) * hS;
  // card: the poke share halves below Weekend crafter and goes to the slit
  if (thicknessMm >= CARD_THICKNESS_MM && ladder < 0.5) {
    slit += 0.5 * pierce;
    pierce *= 0.5;
  }
  const fold = Math.max(0, 1 - pierce - slit);
  return { pierce, slit, fold };
}

function chooseTechnique(h: SubjectHole, rank: number, D: number, o: DecideHolesOptions): { technique: HoleTechnique; fold?: HoleDecision['fold'] } {
  const sh = techniqueShares(o.ladder, o.thicknessMm);
  const u = hashU01(o.lookSeed >>> 0, rank);
  if (u < sh.pierce) return { technique: 'pierce' };
  if (u < sh.pierce + sh.slit) return { technique: 'slit' };
  // fold share: needs a mirror axis
  const axis = mirrorAxis(h.ring, D * o.pxPerMm, o.grainAngle);
  if (axis) return { technique: 'fold', fold: { p: axis.p, d: axis.d, across: o.ladder < 0.375 } };
  return { technique: o.ladder >= 0.375 ? 'pierce' : 'slit' };
}

/**
 * Fold test: candidate axes through the centroid (the 2 principal axes, the axes to the 6 farthest vertices and
 * their perpendiculars, the grain direction and its perpendicular). An axis is a mirror axis when the mean distance of
 * the mirrored vertices to the ring, / (D/2), is < .08. Returns the mirror axis closest to the grain direction.
 */
export function mirrorAxis(ring: Ring, diameterPx: number, grainAngle: number): { p: Vec2; d: Vec2 } | null {
  if (ring.length < 3 || !(diameterPx > 0)) return null;
  const P = perimeter(ring);
  const src = resample(ring, P / 64);
  const dense = resample(ring, P / 256);
  const c = centroid(ring);
  const hash = new PointHash(dense, Math.max(1e-3, P / 64));
  // candidate directions (angles mod pi)
  const angs: number[] = [grainAngle, grainAngle + Math.PI / 2];
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of src) {
    const dx = p[0] - c[0], dy = p[1] - c[1];
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  angs.push(th, th + Math.PI / 2);
  const far = src
    .map((p, i) => ({ i, d: Math.hypot(p[0] - c[0], p[1] - c[1]) }))
    .sort((a, b) => b.d - a.d || a.i - b.i)
    .slice(0, 6);
  for (const f of far) {
    const a = Math.atan2(src[f.i][1] - c[1], src[f.i][0] - c[0]);
    angs.push(a, a + Math.PI / 2);
  }
  let best: { d: Vec2; score: number } | null = null;
  const half = diameterPx / 2;
  for (const a of angs) {
    const dx = Math.cos(a), dy = Math.sin(a);
    let sum = 0;
    for (const p of src) {
      // mirror p across the line through c along (dx, dy)
      const vx = p[0] - c[0], vy = p[1] - c[1];
      const t = vx * dx + vy * dy;
      const mx = c[0] + 2 * t * dx - vx, my = c[1] + 2 * t * dy - vy;
      sum += hash.nearest(mx, my).d;
    }
    const mean = sum / src.length;
    if (mean / half >= 0.08) continue;
    // closeness to the grain direction (axes are lines: mod pi)
    const score = Math.abs(Math.sin(a - grainAngle));
    if (!best || score < best.score - 1e-9) best = { d: [dx, dy], score };
  }
  return best ? { p: c, d: best.d } : null;
}

// ---------------------------------------------------------------------------------------------------------------
// H8: access-slit targets
// ---------------------------------------------------------------------------------------------------------------

export interface SlitTarget {
  /** Vertex index on the hole's plan ring where the loop starts. */
  anchor: number;
  /** Unit direction from the anchor toward the target region. */
  dir: Vec2;
  /** Index of the target ring (outer ring or an earlier slit hole). */
  to: number;
  /** Wall thickness crossed by the slit (px). */
  wallPx: number;
}

/**
 * Orders the slit holes by their wall distance to the outer plan ring; each slit opens into the nearest
 * already-open region: the outer ring, or an earlier slit hole of the same piece (the kids' chain of cuts).
 * `holes` lists ring indices of slit holes and of the outer ring holding each.
 */
export function slitTargets(rings: readonly Ring[], holes: readonly { ring: number; outer: number }[], spacingPx: number): Map<number, SlitTarget> {
  const out = new Map<number, SlitTarget>();
  if (!holes.length) return out;
  void spacingPx;
  /** Closest vertex pair (hole ring, target ring): strided search, then a full search around the best pair. */
  const closest = (hole: number, target: number) => {
    const A = rings[hole], B = rings[target];
    const na = A.length, nb = B.length;
    let best = { anchor: -1, d: Infinity, q: -1 };
    if (!na || !nb) return best;
    const sa = Math.max(1, Math.floor(na / 48)), sb = Math.max(1, Math.floor(nb / 192));
    let bestD2 = Infinity;
    const scan = (a0: number, a1: number, as: number, b0: number, b1: number, bs: number) => {
      for (let ka = a0; ka <= a1; ka += as) {
        const k = ((ka % na) + na) % na;
        const px = A[k][0], py = A[k][1];
        for (let kb = b0; kb <= b1; kb += bs) {
          const j = ((kb % nb) + nb) % nb;
          const dx = B[j][0] - px, dy = B[j][1] - py;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = { anchor: k, d: Math.sqrt(d2), q: j };
          }
        }
      }
    };
    scan(0, na - 1, sa, 0, nb - 1, sb);
    // refine: every vertex within two strides of the coarse pair (twice, the pair may move)
    for (let it = 0; it < 2; it++) {
      const a = best.anchor, q = best.q;
      scan(a - 2 * sa, a + 2 * sa, 1, q - 2 * sb, q + 2 * sb, 1);
    }
    return best;
  };
  // ring boxes: an earlier slit hole farther than the best target so far is skipped
  const box = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  const boxOf = (i: number) => {
    let b = box.get(i);
    if (!b) {
      const bb = bounds([rings[i]]);
      box.set(i, (b = { x0: bb.minX, y0: bb.minY, x1: bb.maxX, y1: bb.maxY }));
    }
    return b;
  };
  const boxGap = (i: number, j: number) => {
    const a = boxOf(i), b = boxOf(j);
    return Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
  };
  const toOuter = new Map<number, ReturnType<typeof closest>>();
  for (const h of holes) toOuter.set(h.ring, closest(h.ring, h.outer));
  const order = holes
    .map((h) => ({ ...h, wall: toOuter.get(h.ring)!.d }))
    .sort((a, b) => a.wall - b.wall || a.ring - b.ring);
  const open: { ring: number; outer: number }[] = [];
  for (const h of order) {
    let best = toOuter.get(h.ring)!, to = h.outer;
    for (const o of open) {
      if (o.outer !== h.outer || boxGap(h.ring, o.ring) >= best.d) continue;
      const c = closest(h.ring, o.ring);
      if (c.d < best.d - 1e-9) {
        best = c;
        to = o.ring;
      }
    }
    if (best.anchor < 0) continue;
    const a = rings[h.ring][best.anchor], q = rings[to][best.q];
    const dx = q[0] - a[0], dy = q[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    out.set(h.ring, { anchor: best.anchor, dir: [dx / l, dy / l], to, wallPx: l });
    open.push({ ring: h.ring, outer: h.outer });
  }
  return out;
}
