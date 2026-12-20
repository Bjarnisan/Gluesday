/**
 * Folded-paper snowflakes, made the way a child makes them: a paper circle is folded into a
 * 30-degree wedge (6 arms, each mirrored), snipped along the folds and the open edge, and
 * unfolded. Every cut therefore appears 12 times (or 6 times when it sits on a fold line), with
 * the tiny mismatches of paper layers that slipped while cutting.
 *
 * Coordinates: "folded space" is the wedge 0..30 degrees, u along the arm axis (fold line at
 * angle 0), v towards the 30-degree fold line, radius 1 = arm tip. The unfolded flake is
 * evaluated per point by folding it back into the wedge.
 */
import type { Raster } from '../build/types';
import type { Vec2 } from '../model/types';
import { Rng } from '../util/random';
import { edtSquared, pointInRing, rasterizeRings, type Ring } from './geom';

const D = Math.PI / 180;
const S30: Vec2 = [Math.cos(30 * D), Math.sin(30 * D)];
/** Unit normal of the 30-degree fold line pointing into the wedge. */
const N30: Vec2 = [Math.sin(30 * D), -Math.cos(30 * D)];

const polar = (r: number, deg: number): Vec2 => [r * Math.cos(deg * D), r * Math.sin(deg * D)];

interface Poly {
  pts: Ring;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function poly(pts: Ring): Poly {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { pts, x0, y0, x1, y1 };
}

const inPoly = (p: Poly, x: number, y: number) => x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1 && pointInRing([x, y], p.pts);

export interface FlakeDesign {
  style: string;
  /** Paper outline of the folded wedge (folded space). */
  outer: Ring;
  /** Snipped-out regions (folded space). */
  cuts: Ring[];
  /** Per sector (12) slip of the paper layers: rotation (degrees) and radial scale. */
  slip: { rot: number; scale: number }[];
}

/** A design compiled for fast evaluation. */
export interface FlakeEval {
  design: FlakeDesign;
  paper: (x: number, y: number, slip?: boolean) => boolean;
}

/** Folds a point of the unfolded flake (unit radius, y down, one arm pointing up) into the wedge. */
export function foldPoint(x: number, y: number, slip?: FlakeDesign['slip']): Vec2 {
  let r = Math.hypot(x, y);
  let th = Math.atan2(y, x) / D + 90; // arm pointing up = 0
  th = ((th % 360) + 360) % 360;
  const k = Math.min(11, Math.floor(th / 30));
  let local = th - 30 * k;
  if (slip) {
    local += slip[k].rot;
    r *= slip[k].scale;
  }
  if (k & 1) local = 30 - local;
  local = local < 0 ? 0 : local > 30 ? 30 : local;
  return [r * Math.cos(local * D), r * Math.sin(local * D)];
}

export function compileFlake(design: FlakeDesign): FlakeEval {
  const outer = poly(design.outer);
  const cuts = design.cuts.map(poly);
  const paperFolded = (u: number, v: number) => {
    if (!inPoly(outer, u, v)) return false;
    for (const c of cuts) if (inPoly(c, u, v)) return false;
    return true;
  };
  return {
    design,
    paper: (x, y, slip = false) => {
      const [u, v] = foldPoint(x, y, slip ? design.slip : undefined);
      return paperFolded(u, v);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Design generation
// ---------------------------------------------------------------------------------------------

function outerProfile(rng: Rng): { style: string; pts: Ring } {
  const O: Vec2 = [-0.02, 0];
  const r = rng.float();
  if (r < 0.3) {
    // six pointed arms
    const w = rng.range(0.07, 0.12);
    const rv = rng.range(0.46, 0.64);
    const elbow = rng.range(0.66, 0.8);
    return { style: 'arms', pts: [O, [1, 0], [0.86, w], [elbow, w + rng.range(0.01, 0.05)], polar(rv, 30), polar(0, 30)] };
  }
  if (r < 0.55) {
    // arms with side branches
    const spikeR = rng.range(0.78, 0.9);
    const spikeA = rng.range(17, 23);
    const rv = rng.range(0.48, 0.6);
    return {
      style: 'branch',
      pts: [O, [1, 0], [rng.range(0.78, 0.84), rng.range(0.05, 0.07)], polar(spikeR, spikeA), [rng.range(0.56, 0.64), rng.range(0.11, 0.15)], polar(rv, 30), polar(0, 30)],
    };
  }
  if (r < 0.78) {
    // hexagon (flat or slightly pointed edges)
    const mid = rng.range(0.8, 0.9);
    return { style: 'hex', pts: [O, [1, 0], polar(mid, 30), polar(0, 30)] };
  }
  // round doily with scallops
  const m = rng.chance(0.5) ? 0.5 : 1;
  const base = rng.range(0.9, 0.94);
  const amp = rng.range(0.05, 0.08);
  const pts: Ring = [O];
  for (let i = 0; i <= 24; i++) {
    const th = (30 * i) / 24;
    pts.push(polar(base + amp * Math.cos((Math.PI * th * m) / 15), th));
  }
  pts.push(polar(0, 30));
  return { style: 'round', pts };
}

/** Outer radius of the profile along angle `deg` (ray cast). */
function outerRadiusAt(outer: Ring, deg: number): number {
  const d: Vec2 = [Math.cos(deg * D), Math.sin(deg * D)];
  let best = 0;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i];
    const b = outer[(i + 1) % outer.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (a[0] * ey - a[1] * ex) / den;
    const s = (a[0] * d[1] - a[1] * d[0]) / den;
    if (t > 0 && s >= 0 && s <= 1 && t > best) best = t;
  }
  return best;
}

type CutGen = (rng: Rng, outer: Ring, minW: number) => Ring | null;

/** Triangle / half-round notch on the arm fold line: a diamond or round hole down the arm. */
const axisNotch: CutGen = (rng, outer, minW) => {
  const tip = outerRadiusAt(outer, 0);
  const len = rng.range(Math.max(minW * 1.6, 0.08), Math.max(minW * 1.8, 0.24));
  const u0 = rng.range(0.12, Math.max(0.14, tip - len - 0.04));
  const h = rng.range(Math.max(minW * 0.6, 0.035), Math.max(minW * 0.7, 0.11));
  const k = rng.float();
  if (k < 0.45) return [[u0, -0.03], [u0 + len, -0.03], [u0 + len * rng.range(0.3, 0.7), h]];
  if (k < 0.7) {
    const pts: Ring = [];
    const cx = u0 + len / 2;
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (i / 12);
      pts.push([cx + (len / 2) * Math.cos(a), Math.max(-0.03, h * 1.1 * Math.sin(a) - 0.001)]);
    }
    pts.unshift([u0 + len, -0.03]);
    pts.push([u0, -0.03]);
    return pts;
  }
  // stepped notch (rectangle with a pointed end): an arrow-shaped hole
  return [[u0, -0.03], [u0 + len, -0.03], [u0 + len, h * 0.6], [u0 + len * 0.45, h], [u0, h * 0.6]];
};

/** Notch on the 30-degree fold line: holes between the arms. */
const mirrorNotch: CutGen = (rng, outer, minW) => {
  const rv = outerRadiusAt(outer, 30);
  const len = rng.range(Math.max(minW * 1.6, 0.08), Math.max(minW * 1.8, 0.2));
  if (rv - len - 0.05 < 0.1) return null;
  const t0 = rng.range(0.1, rv - len - 0.05);
  const h = rng.range(Math.max(minW * 0.6, 0.035), Math.max(minW * 0.7, 0.1));
  const at = (t: number, off: number): Vec2 => [S30[0] * t + N30[0] * off, S30[1] * t + N30[1] * off];
  return [at(t0, -0.03), at(t0 + len, -0.03), at(t0 + len * rng.range(0.35, 0.65), h)];
};

/** Free-standing hole inside the wedge (diamond, triangle, teardrop). */
const interiorHole: CutGen = (rng, outer, minW) => {
  const th = rng.range(9, 21);
  const ro = outerRadiusAt(outer, th);
  const len = rng.range(Math.max(minW * 1.5, 0.07), Math.max(minW * 1.7, 0.17));
  const wd = rng.range(Math.max(minW, 0.04), Math.max(minW * 1.2, 0.08));
  const rMin = 0.18 + len / 2;
  const rMax = ro - len / 2 - 0.06;
  if (rMax <= rMin) return null;
  const r = rng.range(rMin, rMax);
  const c = polar(r, th);
  const dr: Vec2 = [Math.cos(th * D), Math.sin(th * D)];
  const dn: Vec2 = [-dr[1], dr[0]];
  const spin = rng.range(-0.5, 0.5);
  const cs = Math.cos(spin), sn = Math.sin(spin);
  const ax: Vec2 = [dr[0] * cs - dn[0] * sn, dr[1] * cs - dn[1] * sn];
  const ay: Vec2 = [dn[0] * cs + dr[0] * sn, dn[1] * cs + dr[1] * sn];
  const P = (a: number, b: number): Vec2 => [c[0] + ax[0] * a + ay[0] * b, c[1] + ax[1] * a + ay[1] * b];
  const k = rng.float();
  if (k < 0.5) return [P(-len / 2, 0), P(0, -wd / 2), P(len / 2, 0), P(0, wd / 2)];
  if (k < 0.75) return [P(-len / 2, -wd / 2), P(len / 2, 0), P(-len / 2, wd / 2)];
  const pts: Ring = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const x = Math.cos(a);
    pts.push(P((x * len) / 2, (Math.sin(a) * wd * (0.62 - 0.38 * x)) / 1.0));
  }
  return pts;
};

/** V-shaped bite from the open edge. */
const edgeBite: CutGen = (rng, outer, minW) => {
  const th = rng.range(5, 25);
  const ro = outerRadiusAt(outer, th);
  const depth = rng.range(Math.max(minW * 1.4, 0.07), Math.max(minW * 1.6, 0.2));
  const half = rng.range(Math.max(minW * 0.7, 0.03), Math.max(minW * 0.8, 0.08)) / Math.max(0.3, ro);
  const apex = polar(ro - depth, th);
  const curve = rng.chance(0.35);
  if (curve) {
    const pts: Ring = [apex];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      pts.push(polar(ro + 0.06, th + (half / D) * (2 * t - 1) * 1.2));
    }
    return pts;
  }
  return [apex, polar(ro + 0.06, th - half / D), polar(ro + 0.06, th + half / D)];
};

/** Centre hole: circle or six-pointed star (snipped off the folded point). */
function centreHole(rng: Rng, minW: number): Ring {
  const rc = rng.range(Math.max(minW * 0.8, 0.05), Math.max(minW, 0.13));
  if (rng.chance(0.5)) {
    const pts: Ring = [];
    for (let i = 0; i < 24; i++) pts.push(polar(rc, (i / 24) * 360));
    return pts;
  }
  return [[-0.08, -0.05], [rc * 1.9, 0], polar(rc * 0.75, 34), [-0.08, 0.2]];
}

function areaOf(mask: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < mask.length; i++) s += mask[i];
  return s;
}

/** Largest 4-connected component size and total set pixels. */
function components(mask: Uint8Array, n: number): { largest: number; total: number } {
  const seen = new Uint8Array(n * n);
  const stack: number[] = [];
  let largest = 0;
  let total = 0;
  for (let i = 0; i < n * n; i++) {
    if (!mask[i] || seen[i]) continue;
    let size = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      size++;
      const x = j % n;
      const y = (j / n) | 0;
      if (x > 0 && mask[j - 1] && !seen[j - 1]) (seen[j - 1] = 1), stack.push(j - 1);
      if (x < n - 1 && mask[j + 1] && !seen[j + 1]) (seen[j + 1] = 1), stack.push(j + 1);
      if (y > 0 && mask[j - n] && !seen[j - n]) (seen[j - n] = 1), stack.push(j - n);
      if (y < n - 1 && mask[j + n] && !seen[j + n]) (seen[j + n] = 1), stack.push(j + n);
    }
    total += size;
    if (size > largest) largest = size;
  }
  return { largest, total };
}

const GRID = 88;

/** Coarse unfolded raster of a design for validation. */
function coarse(outer: Ring, cuts: Ring[]): Uint8Array {
  const ev = compileFlake({ style: '', outer, cuts, slip: [] });
  const m = new Uint8Array(GRID * GRID);
  for (let j = 0; j < GRID; j++)
    for (let i = 0; i < GRID; i++) {
      const x = ((i + 0.5) / GRID) * 2.1 - 1.05;
      const y = ((j + 0.5) / GRID) * 2.1 - 1.05;
      if (ev.paper(x, y)) m[j * GRID + i] = 1;
    }
  return m;
}

/**
 * Extends a wedge outline (O, profile..., O) with its mirror images across both fold lines, so
 * the paper edge never lies exactly on a fold (that would leave an anti-aliased seam there).
 */
function mirroredOuter(wedge: Ring): Ring {
  const prof = wedge.slice(1, -1);
  const m0 = (p: Vec2): Vec2 => [p[0], -p[1]];
  const m30 = (p: Vec2): Vec2 => {
    const r = Math.hypot(p[0], p[1]);
    const a = Math.atan2(p[1], p[0]);
    return [r * Math.cos(60 * D - a), r * Math.sin(60 * D - a)];
  };
  const below = prof.slice(1).map(m0).reverse();
  const beyond = prof.slice(0, -1).map(m30).reverse();
  return [[-0.04, 0], ...below, ...prof, ...beyond];
}

/**
 * Generates a seeded design. `complexity` 0..1 sets the number of snips; `minW` is the smallest
 * cut / bridge width in units of the flake radius (so tiny flakes get fewer, bolder snips that
 * scissors can actually cut). `human` (beyondHumanScale, default 1) scales the layer slip.
 */
export function designFlake(seed: number, complexity: number, minW: number, human = 1): FlakeDesign {
  const rng = new Rng(seed);
  const prof = outerProfile(rng);
  const style = prof.style;
  const outer = mirroredOuter(prof.pts);
  const cuts: Ring[] = [];
  const full = coarse(outer, []);
  const fullArea = areaOf(full);
  const bridge = Math.max(minW * 0.55, 0.03) / (2.1 / GRID);
  const ok = (cand: Ring[]): number => {
    const m = coarse(outer, cand);
    const a = areaOf(m);
    if (a < fullArea * 0.4) return -1;
    const c = components(m, GRID);
    if (c.largest < c.total * 0.985) return -1;
    // bridges must stay wide enough to survive the scissors (eroded paper still in one piece)
    const d2 = edtSquared(GRID, GRID, (i) => !m[i]);
    const er = new Uint8Array(GRID * GRID);
    for (let i = 0; i < er.length; i++) er[i] = m[i] && d2[i] >= bridge * bridge ? 1 : 0;
    const ce = components(er, GRID);
    if (ce.total === 0 || ce.largest < ce.total * 0.97) return -1;
    return a;
  };
  let area = fullArea;
  if (rng.chance(0.6)) {
    const c = centreHole(rng, minW);
    const a = ok([c]);
    if (a > 0) {
      cuts.push(c);
      area = a;
    }
  }
  const target = Math.round(3 + complexity * 8);
  const gens: [CutGen, number][] = [
    [axisNotch, 0.3],
    [mirrorNotch, 0.2],
    [interiorHole, 0.32],
    [edgeBite, 0.18],
  ];
  let placed = 0;
  for (let attempt = 0; attempt < target * 6 && placed < target; attempt++) {
    let r = rng.float();
    let gen = gens[0][0];
    for (const [g, w] of gens) {
      if (r < w) {
        gen = g;
        break;
      }
      r -= w;
    }
    const cut = gen(rng, outer, minW);
    if (!cut) continue;
    const a = ok([...cuts, cut]);
    if (a < 0 || area - a < fullArea * 0.006) continue;
    cuts.push(cut);
    area = a;
    placed++;
  }
  const slip: FlakeDesign['slip'] = [];
  // the layers slip while cutting: a hand error, x beyondHumanScale (0 at God-like: the folds line up exactly)
  for (let k = 0; k < 12; k++) slip.push({ rot: rng.range(-0.55, 0.55) * human, scale: 1 + rng.range(-0.012, 0.012) * human });
  return { style, outer, cuts, slip };
}

/**
 * Rasterizes the unfolded flake into a coverage mask. The flake spans rx x ry px around the
 * layer centre; (ox, oy) is the layer px of mask pixel (0,0).
 *
 * The folded wedge is rasterized once with exact-area coverage (outer x (1 - cuts)); every output
 * pixel is then folded back into the wedge and samples that table bilinearly (anti-aliased, fast).
 */
export function rasterizeFlake(design: FlakeDesign, rx: number, ry: number, width: number, height: number, ox: number, oy: number): Raster {
  const R = Math.max(rx, ry);
  const k = Math.min(2 * R, 2200); // table px per unit radius
  const U0 = -0.05;
  const V0 = -0.05;
  const tw = Math.ceil(1.12 * k) + 2;
  const th = Math.ceil(0.66 * k) + 2;
  const toT = (r: Ring): Ring => {
    const m = r.map(([u, v]) => [(u - U0) * k, (v - V0) * k] as Vec2);
    return signedAreaOf(m) < 0 ? m.reverse() : m;
  };
  const outer = rasterizeRingsLocal([toT(design.outer)], tw, th);
  const cuts = design.cuts.length ? rasterizeRingsLocal(design.cuts.map(toT), tw, th) : null;
  const table = new Float32Array(tw * th);
  for (let i = 0; i < table.length; i++) table[i] = (outer[i] * (cuts ? 255 - cuts[i] : 255)) / 65025;
  const sample = (tx: number, ty: number) => {
    const x0 = Math.floor(tx), y0 = Math.floor(ty);
    if (x0 < 0 || y0 < 0 || x0 >= tw - 1 || y0 >= th - 1) return 0;
    const fx = tx - x0, fy = ty - y0;
    const i = y0 * tw + x0;
    const a = table[i] + (table[i + 1] - table[i]) * fx;
    const b = table[i + tw] + (table[i + tw + 1] - table[i + tw]) * fx;
    return a + (b - a) * fy;
  };
  const data = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) {
    const y = (j + 0.5 + oy) / ry;
    for (let i = 0; i < width; i++) {
      const x = (i + 0.5 + ox) / rx;
      if (x * x + y * y > 1.3) continue;
      const [u, v] = foldPoint(x, y, design.slip);
      const c = sample((u - U0) * k - 0.5, (v - V0) * k - 0.5);
      if (c > 0) data[j * width + i] = Math.round(c * 255);
    }
  }
  return { width, height, data };
}

function signedAreaOf(r: Ring): number {
  let s = 0;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return s / 2;
}

function rasterizeRingsLocal(rings: Ring[], w: number, h: number): Uint8Array {
  return rasterizeRings(rings, w, h).data;
}
