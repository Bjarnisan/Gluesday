/**
 * Step 1 of every cut: where (roughly) does the hand go?
 *
 * subject (mask or outline) -> work grid coverage -> signed distance field ->
 *   margin offset (+ low-frequency unevenness that grows as skill drops) ->
 *   closing (a hand can't steer into notches narrower than the tool allows; merges near islands) ->
 *   iso-contour -> island / hole filtering.
 *
 * Everything is done on fields, so the resulting "ideal" rings never self-intersect.
 * Output coordinates are mask px.
 */
import { asResearch } from '../model/skill';
import type { Research } from '../model/skill';
import type { PieceSource } from '../build/types';
import { roughFactor } from './scale';
import type { CutToolId, Vec2 } from '../model/types';
import { area, bounds, normalizeOrientation, perimeter, pointInRing, resample, signedArea, smoothRing, type Ring } from '../geometry/polygon';
import { boxDownsample, rasterizeCoverage, rasterizeInside } from '../geometry/raster';
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { fbm2D } from '../geometry/noise';
import { hashSeed } from '../util/random';
import { lap, now, skillTable } from './context';
import { toolRegionParams } from './toolRegion';

export interface RegionParams {
  /** Work grid cell size (mm). */
  cellMm: number;
  /** Closing radius (mm): concavities narrower than ~2x this are bridged. */
  closeMm: number;
  /** Margin unevenness amplitude (mm) and its wavelength (mm). */
  unevenMm: number;
  unevenWavelengthMm: number;
  /** Islands smaller than this are dropped (mm^2). */
  minIslandMm2: number;
  /** Holes whose inradius (2A/P) is at least this are kept (mm). Infinity = fill all. 0 = keep all. */
  keepHoleRadiusMm: number;
  /** Mean extra margin as a fraction of unevenMm (clumsy cutters leave more, rarely less). */
  unevenBias?: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Region parameters per tool, driven by skill (RESEARCH index 0..1, ctx.skill) and roughness (0..1). `featureMm` is
 * the subject's typical stroke width (2 * area / perimeter, see subjectFeatureMm): small pieces and letters get
 * proportionally smaller closings so their notches and counters survive.
 *
 * Every tool but scissors is delegated to toolRegion.ts toolRegionParams (other-tools role; checked against the
 * golden snapshot of the pre-v2 parameters). `opts` (ladder value and beyondPhysicsScale) is passed through to it.
 * The scissors branch below is the pre-v2 table: the scissors v2 plan path (plan.ts -> scissorsRegion) no longer
 * uses it.
 */
export function regionParams(tool: CutToolId, skill: Research, roughness: number, marginMm: number, fillHoles: boolean | 'auto', featureMm = Infinity, opts: { ladder?: number; physics?: number } = {}): RegionParams {
  if (tool !== 'scissors') return toolRegionParams(tool, skill, roughness, marginMm, fillHoles, featureMm, opts);
  const sk = asResearch(skill);
  const ro = clamp01(roughness);
  const rf = roughFactor(ro);
  // margin unevenness scales down for tiny margins (lettering cut on the line still wobbles);
  // cutting well inside the subject there is no line to follow either, so it wobbles like a margin
  const mscale = Math.min(1, 0.4 + Math.abs(marginMm) / 4);
  // references/01-scissors-cuts NOTES section 2: concave detail skipped below 20 / 10 / 5 / 2 /
  // 0.3 mm (closing radius ~ half of that), margin noise 5 / 3 / 1.5 / 0.3 / 0.1 mm at
  // wavelengths 20 / 30 / 40 / 60 / 80 mm (Daycare .. expert)
  const p: RegionParams = {
    cellMm: lerp(0.45, 0.14, sk),
    closeMm: skillTable(sk, [7, 4, 2, 0.8, 0.35]),
    unevenMm: skillTable(sk, [4.2, 2.8, 1.4, 0.35, 0.1]) * rf * mscale,
    unevenWavelengthMm: skillTable(sk, [20, 30, 40, 60, 80]),
    minIslandMm2: lerp(8, 2, sk),
    keepHoleRadiusMm: 12,
    unevenBias: lerp(0.9, 0, Math.pow(sk, 0.7)),
  };
  const mg = Math.max(0, marginMm);
  p.closeMm = clampCloseMm(p.closeMm, marginMm, featureMm);
  if (p.unevenBias) p.unevenBias *= Math.min(1, mg / 2);
  // ... and cut the letter counters (R, A, O): kids skip the small ones, adults poke them out
  if (mg < 0.5) p.keepHoleRadiusMm = Math.min(p.keepHoleRadiusMm, lerp(5, 1.2, sk));
  if (Number.isFinite(featureMm)) p.unevenMm = Math.min(p.unevenMm, 0.08 * featureMm + mg);
  if (fillHoles === true) p.keepHoleRadiusMm = Infinity;
  else if (fillHoles === false) p.keepHoleRadiusMm = 0;
  return p;
}

/**
 * The closing clamps every scissors region keeps (contract amendment e: they protect punched dots and lettering
 * notches). Cutting on the line (lettering, margin ~0): don't bridge the glyph's notches and counters away; small
 * pieces: the closing is never more than ~half the stroke width (a closing of radius r bridges gaps narrower than
 * 2r; the notches of an E are only ~0.7-0.8 of a stroke wide), and on the line heavy display fonts have notches of
 * only ~1/3 stroke (an Archivo Black E at 8 mm: 0.6 mm).
 */
export function clampCloseMm(closeMm: number, marginMm: number, featureMm: number): number {
  const mg = Math.max(0, marginMm);
  let c = Math.min(closeMm, 0.6 + 1.2 * mg);
  if (Number.isFinite(featureMm)) {
    c = Math.min(c, Math.max(0.15, 0.25 * featureMm));
    if (mg < 0.5) c = Math.min(c, Math.max(0.12, 0.13 * featureMm));
  }
  return c;
}

export interface IdealRegion {
  /** Outer rings (positive area) and holes (negative area), mask px. */
  rings: Ring[];
  /** Subject outline (mask px) as traced (for debugging / bites). */
  subject: Ring[];
  /** How far (mask px) a point lies outside the subject; 0 on or inside it. */
  outside?: (x: number, y: number) => number;
}

/** Bounding box of the subject in mask px, or null if empty. */
export function subjectBounds(src: PieceSource): { x0: number; y0: number; x1: number; y1: number } | null {
  if (src.outline && src.outline.length) {
    const b = bounds(src.outline);
    if (!isFinite(b.minX)) return null;
    return { x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY };
  }
  // first / last non-empty rows, then per row only the pixels outside the current x range
  // (the interior of the subject is never read)
  const { width, height, data } = src.mask;
  const rowHit = (y: number): boolean => {
    for (let p = y * width, e = p + width; p < e; p++) if (data[p] > 8) return true;
    return false;
  };
  let y0 = 0;
  while (y0 < height && !rowHit(y0)) y0++;
  if (y0 >= height) return null;
  let y1 = height - 1;
  while (y1 > y0 && !rowHit(y1)) y1--;
  let x0 = width, x1 = -1;
  for (let y = y0; y <= y1; y++) {
    const row = y * width;
    for (let x = 0; x < x0; x++)
      if (data[row + x] > 8) {
        x0 = x;
        break;
      }
    for (let x = width - 1; x > x1; x--)
      if (data[row + x] > 8) {
        x1 = x;
        break;
      }
  }
  if (x1 < 0) return null;
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

export interface WorkGrid {
  /** Mask px of the top-left corner of cell (0,0). */
  gx0: number;
  gy0: number;
  /** Mask px per cell (integer). */
  f: number;
  gw: number;
  gh: number;
}

export function makeGrid(b: { x0: number; y0: number; x1: number; y1: number }, extentPx: number, cellPx: number, maxCells = 700_000): WorkGrid {
  const W = b.x1 - b.x0 + 2 * extentPx, H = b.y1 - b.y0 + 2 * extentPx;
  let f = Math.max(1, Math.floor(cellPx));
  f = Math.max(f, Math.ceil(Math.sqrt((W * H) / maxCells)));
  const gx0 = Math.floor(b.x0 - extentPx), gy0 = Math.floor(b.y0 - extentPx);
  const gw = Math.ceil((b.x1 + extentPx - gx0) / f) + 1;
  const gh = Math.ceil((b.y1 + extentPx - gy0) / f) + 1;
  return { gx0, gy0, f, gw, gh };
}

/** Subject coverage (0..1) on the work grid. */
export function subjectCoverage(src: PieceSource, g: WorkGrid): Float32Array {
  if (src.outline && src.outline.length) return rasterizeCoverage(src.outline, g.gw, g.gh, g.gx0, g.gy0, 1 / g.f);
  return boxDownsample(src.mask.data, src.mask.width, src.mask.height, g.f, g.gx0, g.gy0, g.gw, g.gh);
}

export function contourGrid(field: Float32Array, g: WorkGrid, iso = 0): Ring[] {
  return marchingSquares(field, g.gw, g.gh, iso, { ox: g.gx0 + 0.5 * g.f, oy: g.gy0 + 0.5 * g.f, cell: g.f });
}

/** Inradius estimate of a ring: 2A/P (exact for discs and regular polygons). */
export function inradius(r: Ring): number {
  return (2 * area(r)) / Math.max(1e-9, perimeter(r));
}

/**
 * Splits rings into outers / holes, drops small islands (and their holes) and holes that the
 * tool would not cut. Returns outers followed by their kept holes.
 */
export function filterRings(rings: Ring[], pxPerMm: number, minIslandMm2: number, keepHoleRadiusMm: number, minHoleMm2 = 0.4, speckMm2 = 0): Ring[] {
  const outers = rings.filter((r) => signedArea(r) > 0).sort((a, b) => area(b) - area(a));
  const holes = rings.filter((r) => signedArea(r) < 0);
  const mm2 = pxPerMm * pxPerMm;
  const largest = outers.length ? area(outers[0]) : 0;
  // islands: the tool's minimum scaled down for small pieces (the dot of a small 'i' is a few
  // mm^2 and a hand still cuts / tears it), specks (tiny subject content), and tiny bits
  // relative to the main piece
  const minIsland = Math.max(Math.min(minIslandMm2 * mm2, largest * 0.05), speckMm2 * mm2, Math.min(25 * mm2, largest * 0.004));
  const keptOuters = outers.filter((r, i) => i === 0 || area(r) >= minIsland);
  const out: Ring[] = [...keptOuters];
  const ob = keptOuters.map((r) => bounds([r]));
  for (const h of holes) {
    const a = area(h);
    if (a < minHoleMm2 * mm2) continue;
    if (!(inradius(h) >= keepHoleRadiusMm * pxPerMm)) continue;
    // parent must be a kept outer
    const [px, py] = h[0];
    let parent = -1;
    for (let i = 0; i < keptOuters.length; i++) {
      const b = ob[i];
      if (px < b.minX || px > b.maxX || py < b.minY || py > b.maxY) continue;
      if (pointInRing(px, py, keptOuters[i])) {
        parent = i;
        break;
      }
    }
    if (parent >= 0) out.push(h);
  }
  return out;
}

export interface RegionOptions {
  marginMm: number;
  seed: number;
  params: RegionParams;
  /** Subject bounds if already known (subjectBounds). */
  bounds?: { x0: number; y0: number; x1: number; y1: number } | null;
}

/**
 * Typical stroke width of the subject in mm: 2 * area / perimeter (the width of a strip, the
 * radius of a disc). From the outline when there is one, else estimated from mask rows sampled
 * every ~0.5 mm: area from the covered pixels, perimeter from the crossings with horizontal and
 * vertical lines spaced k (Cauchy-Crofton: P = pi/4 * k * crossings on average).
 */
export function subjectFeatureMm(src: PieceSource, pxPerMm: number, b: { x0: number; y0: number; x1: number; y1: number } | null): number {
  if (!b) return Infinity;
  if (src.outline && src.outline.length) {
    let a = 0, per = 0;
    for (const r of normalizeOrientation(src.outline)) {
      a += signedArea(r);
      per += perimeter(r);
    }
    return per > 0 ? (2 * Math.abs(a)) / per / pxPerMm : Infinity;
  }
  const k = Math.max(1, Math.round(0.5 * pxPerMm));
  const { width: W, height: H, data } = src.mask;
  const xa = Math.max(0, Math.floor(b.x0)), xb = Math.min(W, Math.ceil(b.x1));
  const ya = Math.max(0, Math.floor(b.y0)), yb = Math.min(H, Math.ceil(b.y1));
  const h0 = k >> 1;
  let cnt = 0, cross = 0, prevRow = -1;
  for (let y = ya + h0; y < yb; y += k) {
    const row = y * W;
    let prev = 0;
    for (let p = row + xa, e = row + xb; p < e; p++) {
      const v = data[p] >= 128 ? 1 : 0;
      cnt += v;
      if (v !== prev) cross++;
      prev = v;
    }
    if (prev) cross++;
    for (let x = xa + h0; x < xb; x += k) {
      const v = data[row + x] >= 128 ? 1 : 0;
      const pv = prevRow >= 0 && data[prevRow + x] >= 128 ? 1 : 0;
      if (v !== pv) cross++;
    }
    prevRow = row;
  }
  if (prevRow >= 0) for (let x = xa + h0; x < xb; x += k) if (data[prevRow + x] >= 128) cross++;
  if (!cross) {
    // thinner than the sampling (hairline subjects): a stroke of about the sample spacing
    return Math.max(0.05, k / pxPerMm);
  }
  const P = (Math.PI / 4) * k * cross;
  return (2 * cnt * k) / P / pxPerMm;
}

/**
 * The ideal cut region: margin offset of the (closed) subject, with low-frequency margin noise.
 * Returns rings in mask px; outer rings positive, holes negative.
 */
export function idealRegion(src: PieceSource, pxPerMm: number, o: RegionOptions): IdealRegion {
  let tt = now();
  const b = o.bounds === undefined ? subjectBounds(src) : o.bounds;
  tt = lap(tt, 'r.bounds');
  if (!b) return { rings: [], subject: [] };
  const p = o.params;
  const mPx = o.marginMm * pxPerMm;
  const unevenPx = p.unevenMm * pxPerMm;
  const closePx = p.closeMm * pxPerMm;
  // small pieces (letters): a finer work grid (~30 cells across the narrow side) so 1-2 mm
  // strokes keep their corners; big pieces are unaffected
  const cellPx = Math.min(p.cellMm * pxPerMm, Math.max(1, 0.1 * pxPerMm, Math.min(b.x1 - b.x0, b.y1 - b.y0) / 30));
  const extent = Math.max(0, mPx) + unevenPx * (1.3 + (p.unevenBias ?? 0)) + closePx + 6 * Math.max(1, cellPx);
  const g = makeGrid(b, extent, cellPx);
  const cov = subjectCoverage(src, g);
  tt = lap(tt, 'r.cov');
  const { gw, gh, f } = g;
  const n = gw * gh;

  // margin field (cells): m(x) = margin + unevenness noise
  const m = new Float32Array(n);
  const seedN = hashSeed(o.seed, 'margin');
  let minM = Infinity;
  // evaluate noise on a coarse lattice and interpolate (noise is low frequency)
  const step = Math.max(1, Math.round((p.unevenWavelengthMm * pxPerMm) / f / 12));
  const lw = Math.ceil(gw / step) + 2, lh = Math.ceil(gh / step) + 2;
  const lat = new Float32Array(lw * lh);
  const wlPx = p.unevenWavelengthMm * pxPerMm;
  const bias = (p.unevenBias ?? 0) * unevenPx;
  // the cut rarely goes far into the subject: squash the margin below a floor. With a negative
  // margin the cut is meant to be inside: the floor is the requested line itself (only wobble that
  // goes deeper than asked is squashed), so -2 mm really cuts ~2 mm in
  const floorPx = mPx >= 0 ? 0.45 * mPx : mPx;
  for (let j = 0; j < lh; j++)
    for (let i = 0; i < lw; i++) {
      const x = g.gx0 + (i * step + 0.5) * f, y = g.gy0 + (j * step + 0.5) * f;
      lat[j * lw + i] = unevenPx > 0 ? fbm2D(x, y, seedN, wlPx, 2, 0.45) : 0;
    }
  for (let y = 0; y < gh; y++) {
    const ly = y / step, jy = Math.floor(ly), fy = ly - jy;
    for (let x = 0; x < gw; x++) {
      const lx = x / step, ix = Math.floor(lx), fx = lx - ix;
      const a = lat[jy * lw + ix], bb = lat[jy * lw + ix + 1], c = lat[(jy + 1) * lw + ix], d = lat[(jy + 1) * lw + ix + 1];
      const nv = a + (bb - a) * fx + (c - a) * fy + (a - bb - c + d) * fx * fy;
      // noise is roughly in [-0.6, 0.6]; scale so the amplitude is ~unevenPx
      let vp = mPx + bias + unevenPx * nv * 1.6;
      if (vp < floorPx) vp = floorPx + (vp - floorPx) * 0.3;
      const v = vp / f;
      m[y * gw + x] = v;
      if (v < minM) minM = v;
    }
  }

  tt = lap(tt, 'r.margin');
  const rc = closePx / f;
  // Signed distance to the subject. If the iso-line stays well outside the subject we only need
  // the outside half of the field.
  const s1 = sdfFromCoverage(cov, gw, gh, 1, minM > 1.5 ? 'outside' : 'both');
  tt = lap(tt, 'r.sdf');
  let F: Float32Array;
  if (rc > 0.75) {
    // D1 = subject dilated by margin + rc; then erode by rc
    const covD = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = s1[i] + m[i] + rc + 0.5;
      covD[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    const s2 = sdfFromCoverage(covD, gw, gh, 1, rc > 1.5 ? 'inside' : 'both');
    F = s2;
    for (let i = 0; i < n; i++) F[i] = s2[i] - rc;
  } else {
    F = s1;
    for (let i = 0; i < n; i++) F[i] = s1[i] + m[i];
  }
  tt = lap(tt, 'r.close');
  const raw = contourGrid(F, g, 0);
  tt = lap(tt, 'r.contour');
  // an island is a speck when its subject content is tiny: compare with a 0.6 mm dot plus margin.
  // An exact outline (glyphs, punched dots, shapes) has no specks: every island in it is meant
  // (the dots of a hole-punch letter, an i's dot), so only crumbs go: a 0.25 mm radius dot
  // (0.2 mm^2 as traced: a 0.6 mm punched dot of 0.28 mm^2 survives the field's rounding).
  const dotMm = src.outline && src.outline.length ? 0.25 : 0.6;
  const mr = Math.max(0, o.marginMm) + dotMm;
  const kept = filterRings(raw, pxPerMm, p.minIslandMm2, p.keepHoleRadiusMm, 0.4, Math.PI * mr * mr);
  tt = lap(tt, 'r.filter');
  // The EDT of the coverage grid has sub-cell staircase errors (+-0.3 cells along diagonals),
  // which become 20-35 deg kinks every few cells of the contour and confuse the corner / facet
  // analysis of the tools. Smooth them out (sigma ~ 1 cell: real corners move < 0.1 mm).
  const sp = 0.5 * f;
  const rings = kept.map((r) => {
    const rr = resample(r, sp);
    return rr.length >= 8 ? smoothRing(rr, f, sp) : r;
  });
  lap(tt, 'r.smooth');
  const outside = (x: number, y: number): number => {
    const u = Math.min(gw - 1.001, Math.max(0, (x - g.gx0) / f - 0.5)), v = Math.min(gh - 1.001, Math.max(0, (y - g.gy0) / f - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * gw + i;
    const d = (s1[k] * (1 - a) + s1[k + 1] * a) * (1 - b) + (s1[k + gw] * (1 - a) + s1[k + gw + 1] * a) * b;
    return Math.max(0, -d) * f;
  };
  return { rings, subject: [], outside };
}

// ---------------------------------------------------------------------------------------------------------------
// Scissors v2: the field stage (design section 4.2). The outer silhouette only: subject holes are decided once
// (holePlan.ts) and each cut hole is planned in its own fine local grid (plan.ts); no fbm margin noise (the margin
// varies for reasons, in the executor); a closing only below Weekend crafter (chords do the rest); the field is kept
// for width queries and the subject distance.
// ---------------------------------------------------------------------------------------------------------------

export interface ScissorsPrepared {
  /** Aim margin m_a (mm): the margin the hand aims at (plan.ts section 4.3). */
  aimMarginMm: number;
  /** Designed outlines: the rings to rasterise as the subject (outer rings; for m < 0 also the cut holes). */
  coverRings?: Ring[];
  /** Traced subjects: holes whose cells get coverage 1 (filled out of the global field). */
  fillRings?: Ring[];
  /** How far (px) a fill ring may sit inside its hole (the cell of the grid it was traced on). */
  fillSlackPx?: number;
  /** m < 0: offset holes are kept only when they contain one of these points (a cut subject hole). */
  keepHoleAt?: Vec2[];
}

export interface ScissorsRegionOptions {
  /** Requested margin m (mm, already clamped to the slider range). */
  marginMm: number;
  /** Upper bound of the aim margin (grid extent), mm. */
  maxAimMarginMm: number;
  /** Work cell (mm). */
  cellMm: number;
  /** Closing radius (mm) before the clamps (clampCloseMm is applied here). */
  closeMm: number;
  minIslandMm2: number;
  featureMm: number;
  bounds?: { x0: number; y0: number; x1: number; y1: number } | null;
  /**
   * Called once the subject is on the work grid (designed: cov is null, the subject is the normalised outline;
   * traced: cov is the box-downsampled mask and the subject its 50 % contour): decides the holes and the aim
   * margin.
   */
  prepare(g: WorkGrid, cov: Float32Array | null, subject: Ring[]): ScissorsPrepared;
}

export interface ScissorsRegion {
  /** Outer rings (positive) of the cut region, plus (m < 0 only) the cut holes (negative); smoothed; mask px. */
  rings: Ring[];
  /** Subject outline, mask px (designed: the normalised outline; traced: the 50 % contour of the coverage). */
  subject: Ring[];
  designed: boolean;
  g: WorkGrid;
  /** Offset field, cells: > 0 inside the cut region, 0 on the planned line (the closing included). */
  F: Float32Array;
  /** Signed distance to the subject, cells (+ inside). Holes filled out for m >= 0. Only the outside half is exact when sMode is 'outside'. */
  S: Float32Array;
  sMode: 'both' | 'outside';
  aimMarginMm: number;
  closeMm: number;
  prepared: ScissorsPrepared;
}

/** Bilinear sample of a work-grid field (cells) at mask px (x, y); outside the grid: `outside`. */
export function sampleGrid(field: Float32Array, g: WorkGrid, x: number, y: number, outside = -1e3): number {
  const gx = (x - g.gx0) / g.f - 0.5, gy = (y - g.gy0) / g.f - 0.5;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  if (ix < 0 || iy < 0 || ix + 1 >= g.gw || iy + 1 >= g.gh) return outside;
  const fx = gx - ix, fy = gy - iy;
  const k = iy * g.gw + ix;
  const a = field[k], b = field[k + 1], c = field[k + g.gw], d = field[k + g.gw + 1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * Sets the coverage of the hole bounded by `ring` to 1: the cells inside the ring, then the rest of the hole's
 * component on the work grid (cells under 50 % coverage reached from them, within a few cells of the ring: the ring
 * may come from a coarser local grid and sit up to half its cell inside the hole), then the anti-aliased rim.
 */
function fillCoverage(cov: Float32Array, g: WorkGrid, ring: Ring, slackPx = 0): void {
  const b = bounds([ring]);
  const pad = 2 + Math.ceil(slackPx / g.f);
  const i0 = Math.max(0, Math.floor((b.minX - g.gx0) / g.f) - pad), i1 = Math.min(g.gw - 1, Math.ceil((b.maxX - g.gx0) / g.f) + pad);
  const j0 = Math.max(0, Math.floor((b.minY - g.gy0) / g.f) - pad), j1 = Math.min(g.gh - 1, Math.ceil((b.maxY - g.gy0) / g.f) + pad);
  const w = i1 - i0 + 1, h = j1 - j0 + 1;
  if (w <= 0 || h <= 0) return;
  const ins = rasterizeInside([ring], w, h, g.gx0 + i0 * g.f, g.gy0 + j0 * g.f, 1 / g.f);
  const seen = new Uint8Array(w * h);
  const set: number[] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (ins[j * w + i]) {
        seen[j * w + i] = 1;
        set.push(j * w + i);
      }
  // flood the rest of the hole (4-connected, < 50 % paper) inside the padded box
  for (let s = 0; s < set.length; s++) {
    const k = set[s], li = k % w, lj = (k - li) / w;
    const nb = [li > 0 ? k - 1 : -1, li + 1 < w ? k + 1 : -1, lj > 0 ? k - w : -1, lj + 1 < h ? k + w : -1];
    for (const q of nb) {
      if (q < 0 || seen[q]) continue;
      const qi = q % w, qj = (q - qi) / w;
      if (cov[(j0 + qj) * g.gw + (i0 + qi)] >= 0.5) continue;
      seen[q] = 1;
      set.push(q);
    }
  }
  for (const k of set) {
    const li = k % w, lj = (k - li) / w;
    cov[(j0 + lj) * g.gw + (i0 + li)] = 1;
  }
  // rim: partially covered neighbours of the filled cells
  for (const k of set) {
    const li = k % w, lj = (k - li) / w;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const ii = i0 + li + dx, jj = j0 + lj + dy;
        if (ii < 0 || jj < 0 || ii >= g.gw || jj >= g.gh) continue;
        const q = jj * g.gw + ii;
        if (cov[q] > 0) cov[q] = 1;
      }
  }
}

/**
 * The scissors field stage. Coverage as for every tool; for m >= 0 every subject hole is filled (the global field
 * sees the outer silhouette); no margin noise; a closing (radius closeMm, clamped by clampCloseMm) merges what a
 * clumsy hand cuts around together; contour, islands and specks as before; offset holes are kept only when they
 * contain a cut subject hole (m < 0); smoothing as before. Returns null for an empty subject.
 */
export function scissorsRegion(src: PieceSource, pxPerMm: number, o: ScissorsRegionOptions): ScissorsRegion | null {
  let tt = now();
  const b = o.bounds === undefined ? subjectBounds(src) : o.bounds;
  if (!b) return null;
  const designed = !!(src.outline && src.outline.length);
  const closeMm = clampCloseMm(Math.max(0, o.closeMm), o.marginMm, o.featureMm);
  const closePx = closeMm * pxPerMm;
  const cellPx = Math.min(o.cellMm * pxPerMm, Math.max(1, 0.1 * pxPerMm, Math.min(b.x1 - b.x0, b.y1 - b.y0) / 30));
  const extent = Math.max(0, o.maxAimMarginMm * pxPerMm) + closePx + 6 * Math.max(1, cellPx);
  const g = makeGrid(b, extent, cellPx);
  const { gw, gh, f } = g;
  const n = gw * gh;
  let cov: Float32Array;
  let subject: Ring[];
  let prep: ScissorsPrepared;
  if (designed) {
    subject = normalizeOrientation(src.outline as Ring[]);
    prep = o.prepare(g, null, subject);
    cov = rasterizeCoverage(prep.coverRings ?? (src.outline as Ring[]), gw, gh, g.gx0, g.gy0, 1 / f);
  } else {
    cov = boxDownsample(src.mask.data, src.mask.width, src.mask.height, f, g.gx0, g.gy0, gw, gh);
    subject = marchingSquares(cov, gw, gh, 0.5, { ox: g.gx0 + 0.5 * f, oy: g.gy0 + 0.5 * f, cell: f });
    prep = o.prepare(g, cov, subject);
    for (const r of prep.fillRings ?? []) fillCoverage(cov, g, r, prep.fillSlackPx ?? 0);
  }
  tt = lap(tt, 'r.cov');
  const mA = prep.aimMarginMm;
  const mPx = mA * pxPerMm;
  const sMode: 'both' | 'outside' = mPx / f > 1.5 ? 'outside' : 'both';
  const S = sdfFromCoverage(cov, gw, gh, 1, sMode);
  tt = lap(tt, 'r.sdf');
  const rc = closePx / f;
  const mc = mPx / f;
  const F = new Float32Array(n);
  if (rc > 0.75) {
    // closing: dilate the subject by margin + rc, then erode by rc
    const covD = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = S[i] + mc + rc + 0.5;
      covD[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    const s2 = sdfFromCoverage(covD, gw, gh, 1, rc > 1.5 ? 'inside' : 'both');
    for (let i = 0; i < n; i++) F[i] = s2[i] - rc;
  } else {
    for (let i = 0; i < n; i++) F[i] = S[i] + mc;
  }
  tt = lap(tt, 'r.close');
  const raw = contourGrid(F, g, 0);
  tt = lap(tt, 'r.contour');
  const dotMm = designed ? 0.25 : 0.6;
  const mr = Math.max(0, o.marginMm) + dotMm;
  let kept = filterRings(raw, pxPerMm, o.minIslandMm2, 0, 0.4, Math.PI * mr * mr);
  // offset holes: only those holding a cut subject hole (m < 0); a C pinched shut by the margin is filled
  const keepAt = prep.keepHoleAt ?? [];
  kept = kept.filter((r) => signedArea(r) > 0 || keepAt.some((p) => pointInRing(p[0], p[1], r)));
  tt = lap(tt, 'r.filter');
  const sp = 0.5 * f;
  const rings = kept.map((r) => {
    const rr = resample(r, sp);
    return rr.length >= 8 ? smoothRing(rr, f, sp) : r;
  });
  lap(tt, 'r.smooth');
  return { rings, subject, designed, g, F, S, sMode, aimMarginMm: mA, closeMm, prepared: prep };
}

export type { Vec2 };
