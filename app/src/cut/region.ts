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
import type { PieceSource } from '../build/types';
import type { CutToolId, Vec2 } from '../model/types';
import { getCutTool } from '../model/cutTools';
import { area, bounds, perimeter, pointInRing, resample, signedArea, smoothRing, type Ring } from '../geometry/polygon';
import { boxDownsample, rasterizeCoverage } from '../geometry/raster';
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { fbm2D } from '../geometry/noise';
import { hashSeed } from '../util/random';
import { skillTable } from './context';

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

/** Region parameters per tool, driven by skill (0..1) and roughness (0..1). */
export function regionParams(tool: CutToolId, skill: number, roughness: number, marginMm: number, fillHoles: boolean | 'auto'): RegionParams {
  const sk = clamp01(skill);
  const ro = clamp01(roughness);
  const rf = 0.6 + 0.8 * ro;
  // margin unevenness scales down for tiny margins (lettering cut on the line still wobbles)
  const mscale = Math.min(1, 0.4 + Math.max(0, marginMm) / 4);
  let p: RegionParams;
  switch (tool) {
    case 'knife':
      p = { cellMm: lerp(0.2, 0.1, sk), closeMm: lerp(1.2, 0.15, sk), unevenMm: lerp(0.7, 0.04, sk) * rf * mscale, unevenWavelengthMm: 18, minIslandMm2: 1.2, keepHoleRadiusMm: lerp(3.5, 1.2, sk), unevenBias: lerp(0.6, 0, sk) };
      break;
    case 'laser':
      p = { cellMm: 0.1, closeMm: 0.25, unevenMm: 0, unevenWavelengthMm: 20, minIslandMm2: 0.6, keepHoleRadiusMm: 1.0 };
      break;
    case 'torn':
      p = { cellMm: lerp(0.45, 0.25, sk), closeMm: lerp(5, 2.2, sk), unevenMm: lerp(2.5, 0.6, sk) * rf * mscale, unevenWavelengthMm: 30, minIslandMm2: 12, keepHoleRadiusMm: 14, unevenBias: lerp(0.5, 0, sk) };
      break;
    case 'burned':
      p = { cellMm: lerp(0.4, 0.25, sk), closeMm: lerp(3.5, 1.5, sk), unevenMm: lerp(2.2, 0.5, sk) * rf * mscale, unevenWavelengthMm: 22, minIslandMm2: 10, keepHoleRadiusMm: 14, unevenBias: lerp(0.5, 0, sk) };
      break;
    case 'folded':
      p = { cellMm: 0.4, closeMm: 6, unevenMm: lerp(1.5, 0.2, sk) * rf * mscale, unevenWavelengthMm: 40, minIslandMm2: 20, keepHoleRadiusMm: Infinity };
      break;
    case 'pinking':
      p = { cellMm: 0.3, closeMm: lerp(4, 2.5, sk), unevenMm: lerp(2.2, 0.3, sk) * rf * mscale, unevenWavelengthMm: 30, minIslandMm2: 12, keepHoleRadiusMm: 15, unevenBias: lerp(0.7, 0, sk) };
      break;
    case 'deckle':
      p = { cellMm: 0.3, closeMm: lerp(4, 2.5, sk), unevenMm: lerp(2.2, 0.3, sk) * rf * mscale, unevenWavelengthMm: 30, minIslandMm2: 12, keepHoleRadiusMm: 15, unevenBias: lerp(0.7, 0, sk) };
      break;
    case 'scissors':
    default:
      // references/01-scissors-cuts NOTES section 2: concave detail skipped below 20 / 10 / 5 / 2 /
      // 0.3 mm (closing radius ~ half of that), margin noise 5 / 3 / 1.5 / 0.3 / 0.1 mm at
      // wavelengths 20 / 30 / 40 / 60 / 80 mm (toddler .. expert)
      p = {
        cellMm: lerp(0.45, 0.14, sk),
        closeMm: skillTable(sk, [7, 4, 2, 0.8, 0.35]),
        unevenMm: skillTable(sk, [4.2, 2.8, 1.4, 0.35, 0.1]) * rf * mscale,
        unevenWavelengthMm: skillTable(sk, [20, 30, 40, 60, 80]),
        minIslandMm2: lerp(8, 2, sk),
        keepHoleRadiusMm: 12,
        unevenBias: lerp(0.9, 0, Math.pow(sk, 0.7)),
      };
  }
  // Cutting on the line (lettering, margin ~0): don't bridge the glyph's notches and counters
  // away, and wobble in AND out rather than leaving extra paper.
  const mg = Math.max(0, marginMm);
  p.closeMm = Math.min(p.closeMm, 0.6 + 1.2 * mg);
  if (p.unevenBias) p.unevenBias *= Math.min(1, mg / 2);
  // ... and cut the letter counters (R, A, O): kids skip the small ones, adults poke them out
  if (tool === 'scissors' && mg < 0.5) p.keepHoleRadiusMm = Math.min(p.keepHoleRadiusMm, lerp(5, 1.2, sk));
  if (fillHoles === true) p.keepHoleRadiusMm = Infinity;
  else if (fillHoles === false) p.keepHoleRadiusMm = 0;
  else if (!getCutTool(tool).canCutHoles && tool !== 'scissors') p.keepHoleRadiusMm = Math.max(p.keepHoleRadiusMm, 12);
  return p;
}

export interface IdealRegion {
  /** Outer rings (positive area) and holes (negative area), mask px. */
  rings: Ring[];
  /** Subject outline (mask px) as traced (for debugging / bites). */
  subject: Ring[];
}

/** Bounding box of the subject in mask px, or null if empty. */
export function subjectBounds(src: PieceSource): { x0: number; y0: number; x1: number; y1: number } | null {
  if (src.outline && src.outline.length) {
    const b = bounds(src.outline);
    if (!isFinite(b.minX)) return null;
    return { x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY };
  }
  const { width, height, data } = src.mask;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let first = -1, last = -1;
    for (let x = 0; x < width; x++)
      if (data[row + x] > 8) {
        if (first < 0) first = x;
        last = x;
      }
    if (first >= 0) {
      if (first < x0) x0 = first;
      if (last > x1) x1 = last;
      if (y < y0) y0 = y;
      y1 = y;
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
export function filterRings(rings: Ring[], pxPerMm: number, minIslandMm2: number, keepHoleRadiusMm: number, minHoleMm2 = 0.4): Ring[] {
  const outers = rings.filter((r) => signedArea(r) > 0).sort((a, b) => area(b) - area(a));
  const holes = rings.filter((r) => signedArea(r) < 0);
  const mm2 = pxPerMm * pxPerMm;
  const largest = outers.length ? area(outers[0]) : 0;
  // islands: absolute minimum, plus tiny specks relative to the main piece
  const minIsland = Math.max(minIslandMm2 * mm2, Math.min(25 * mm2, largest * 0.004));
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
}

/**
 * The ideal cut region: margin offset of the (closed) subject, with low-frequency margin noise.
 * Returns rings in mask px; outer rings positive, holes negative.
 */
export function idealRegion(src: PieceSource, pxPerMm: number, o: RegionOptions): IdealRegion {
  const b = subjectBounds(src);
  if (!b) return { rings: [], subject: [] };
  const p = o.params;
  const mPx = o.marginMm * pxPerMm;
  const unevenPx = p.unevenMm * pxPerMm;
  const closePx = p.closeMm * pxPerMm;
  const extent = Math.max(0, mPx) + unevenPx * (1.3 + (p.unevenBias ?? 0)) + closePx + 6 * Math.max(1, p.cellMm * pxPerMm);
  const g = makeGrid(b, extent, p.cellMm * pxPerMm);
  const cov = subjectCoverage(src, g);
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
  // the cut rarely goes far into the subject: squash the margin below a floor
  const floorPx = 0.45 * Math.max(0, mPx);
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

  const rc = closePx / f;
  // Signed distance to the subject. If the iso-line stays well outside the subject we only need
  // the outside half of the field.
  const s1 = sdfFromCoverage(cov, gw, gh, 1, minM > 1.5 ? 'outside' : 'both');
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
  const raw = contourGrid(F, g, 0);
  // an island is a speck when its subject content is tiny: compare with a 0.6 mm dot plus margin
  const mr = Math.max(0, o.marginMm) + 0.6;
  const kept = filterRings(raw, pxPerMm, Math.max(p.minIslandMm2, Math.PI * mr * mr), p.keepHoleRadiusMm);
  // The EDT of the coverage grid has sub-cell staircase errors (+-0.3 cells along diagonals),
  // which become 20-35 deg kinks every few cells of the contour and confuse the corner / facet
  // analysis of the tools. Smooth them out (sigma ~ 1 cell: real corners move < 0.1 mm).
  const sp = 0.5 * f;
  const rings = kept.map((r) => {
    const rr = resample(r, sp);
    return rr.length >= 8 ? smoothRing(rr, f, sp) : r;
  });
  return { rings, subject: [] };
}

export type { Vec2 };
