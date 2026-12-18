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
import { area, bounds, normalizeOrientation, perimeter, pointInRing, resample, signedArea, smoothRing, type Ring } from '../geometry/polygon';
import { boxDownsample, rasterizeCoverage } from '../geometry/raster';
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { fbm2D } from '../geometry/noise';
import { hashSeed } from '../util/random';
import { lap, now, skillTable } from './context';
import { bladeScale } from './decorative';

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
 * Region parameters per tool, driven by skill (0..1) and roughness (0..1). `featureMm` is the
 * subject's typical stroke width (2 * area / perimeter, see subjectFeatureMm): small pieces and
 * letters get proportionally smaller closings so their notches and counters survive.
 */
export function regionParams(tool: CutToolId, skill: number, roughness: number, marginMm: number, fillHoles: boolean | 'auto', featureMm = Infinity): RegionParams {
  const sk = clamp01(skill);
  const ro = clamp01(roughness);
  const rf = 0.6 + 0.8 * ro;
  // margin unevenness scales down for tiny margins (lettering cut on the line still wobbles);
  // cutting well inside the subject there is no line to follow either, so it wobbles like a margin
  const mscale = Math.min(1, 0.4 + Math.abs(marginMm) / 4);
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
      // the fold tool decides itself which notches it can follow (short folds / a quick tear)
      // and which it bridges, so the region only removes what no hand could fold into
      p = { cellMm: lerp(0.4, 0.25, sk), closeMm: lerp(4, 1.5, sk), unevenMm: lerp(1.5, 0.2, sk) * rf * mscale, unevenWavelengthMm: 40, minIslandMm2: 20, keepHoleRadiusMm: lerp(6, 2, sk) };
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
  // Decorative blades on small things (letters, thin strips): a closing of 2.5-4 mm swallows the
  // counters and notches of a 2 mm stroke. Scale with the stroke width (big pieces: no change).
  if (tool === 'pinking' || tool === 'deckle') {
    const bs = bladeScale(featureMm);
    if (bs < 1) p.closeMm = Math.min(p.closeMm * bs, Math.max(0.3, 0.3 * featureMm));
  }
  if (p.unevenBias) p.unevenBias *= Math.min(1, mg / 2);
  // ... and cut the letter counters (R, A, O): kids skip the small ones, adults poke them out
  if (tool === 'scissors' && mg < 0.5) p.keepHoleRadiusMm = Math.min(p.keepHoleRadiusMm, lerp(5, 1.2, sk));
  // a craft knife cutting on the line keeps counters down to ~0.4 mm radius (E, R, A at 8 mm cap
  // height); beginners still fill the small ones
  if (tool === 'knife' && mg < 0.5) p.keepHoleRadiusMm = Math.min(p.keepHoleRadiusMm, skillTable(sk, [2.4, 1.2, 0.6, 0.45, 0.4]));
  // small pieces: closing never more than ~half the stroke width, and the margin wobble of a
  // letter cut on the line can't be so big that it bridges the letter's notches (E, M, W)
  // (a closing of radius r bridges gaps narrower than 2r, and the wobble narrows them from both
  // sides; the notches of an E are only ~0.7-0.8 of a stroke wide)
  if (Number.isFinite(featureMm)) {
    p.closeMm = Math.min(p.closeMm, Math.max(0.15, 0.25 * featureMm));
    p.unevenMm = Math.min(p.unevenMm, 0.08 * featureMm + mg);
    // cut ON the line (lettering): heavy display fonts have notches of only ~1/3 stroke (an
    // Archivo Black E at 8 mm: 0.6 mm); every tool simplifies further on its own
    if (mg < 0.5) p.closeMm = Math.min(p.closeMm, Math.max(0.12, 0.13 * featureMm));
  }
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
  return { rings, subject: [] };
}

export type { Vec2 };
