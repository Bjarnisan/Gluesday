/**
 * Per-glue-type generators painting into a GlueField (all coordinates in mm over the piece rect).
 * Channels: under (R: bond under the paper), surf (G: visible glue on the surface below),
 * height (B: bead / blob height, normalised per glue type), glit (A: glitter density).
 */
import type { PaperType } from '../model/types';
import { Rng } from '../util/random';
import type { GlueField } from './field';
import { clamp01, fbm2, lerp, noise1, noise2, smoothstep } from './noise';
import { edt } from './sdf';

export interface PaintArgs {
  amount: number;
  mess: number;
  seed: number;
  paper: PaperType;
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
function squeezeBead(f: GlueField, P: Float32Array, widthMm: number, opts: { seed: number; hNorm: number; surf?: number; glit?: number; lumpy?: number; minW?: number }): void {
  if (widthMm <= 0.02) return;
  const maxW = widthMm * 1.8 + f.mm;
  const lumpy = opts.lumpy ?? 0.6;
  const minW = opts.minW ?? 0.12;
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
    const bw = pe * widthMm * (0.35 + 1.25 * var1 * (1 - lumpy * 0.5) + lumpy * 0.45 * var2);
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
  const A = a.amount, M = a.mess;
  const theta = f.axis + (rng.chance(0.25) ? Math.PI / 2 : 0) + rng.gauss() * 0.18;
  const c = Math.cos(theta), s = Math.sin(theta);
  // extent of the shape in the stroke frame
  let vmin = Infinity, vmax = -Infinity;
  const binMm = 1;
  const inside: number[] = [];
  for (let k = 0; k < f.inside.length; k++) if (f.inside[k]) inside.push(k);
  if (!inside.length) return;
  for (const k of inside) {
    const [x, y] = cellXY(f, k);
    const v = -x * s + y * c;
    if (v < vmin) vmin = v;
    if (v > vmax) vmax = v;
  }
  const nb = Math.ceil((vmax - vmin) / binMm) + 1;
  const umin = new Float32Array(nb).fill(Infinity);
  const umax = new Float32Array(nb).fill(-Infinity);
  for (const k of inside) {
    const [x, y] = cellXY(f, k);
    const u = x * c + y * s;
    const b = Math.floor((-x * s + y * c - vmin) / binMm);
    if (u < umin[b]) umin[b] = u;
    if (u > umax[b]) umax[b] = u;
  }
  const Ws = rng.range(15, 20);
  const spacing = Ws * lerp(1.02, 0.58, A);
  // how far the outermost swaths reach past (or fall short of) the piece's sides
  const reach = () => -(1 - A) * rng.range(0, 6) + M * rng.range(0, 9);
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
    const over = () => lerp(-6, 2.5, A) * rng.range(0.3, 1) + M * rng.range(0, 16);
    const o0 = over();
    const o1 = over();
    let u0 = lo - o0, u1 = hi + o1;
    if (u1 - u0 < 3) continue;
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
      tail: rng.range(3, 9),
      seed: rng.int(0, 1 << 30),
      press: rng.range(0.75, 1),
    });
  }
  const dep = new Float32Array(f.sd.length);
  const dryness = (1 - A) * 0.22;
  for (const L of lanes) {
    // bbox of the lane
    const ex = L.ox + L.dx * L.len, ey = L.oy + L.dy * L.len;
    const r = L.half + 2;
    const x0 = Math.min(L.ox, ex) - r, x1 = Math.max(L.ox, ex) + r;
    const y0 = Math.min(L.oy, ey) - r, y1 = Math.max(L.oy, ey) + r;
    f.box(x0, y0, x1, y1, (k, x, y) => {
      const px = x - L.ox, py = y - L.oy;
      const lu = px * L.dx + py * L.dy;
      if (lu < -0.5 || lu > L.len + 0.5) return;
      const tt = lu / L.len;
      const lv = px * L.nx + py * L.ny - L.bow * 4 * tt * (1 - tt);
      const half = L.half * (1 + 0.025 * (noise1(lu * 0.35, L.seed) - 0.5));
      const av = Math.abs(lv);
      if (av > half + 0.3) return;
      // round leading edge of the stick, ragged trailing edge
      const arc = (L.half - Math.sqrt(Math.max(0, L.half * L.half - lv * lv))) * 0.3;
      if (lu < arc) return;
      const e = smoothstep(half, half - 0.45, av);
      const ridge = Math.exp(-(((half - 0.7 - av) / 0.45) ** 2)) * 0.35;
      const st = 0.62 * noise2(lv * 1.5 + 11, lu * 0.035, L.seed) + 0.38 * noise2(lv * 4.2 - 7, lu * 0.07, L.seed + 1);
      let d = 0.78 * L.press * e * (0.3 + 0.85 * smoothstep(0.22 + dryness, 0.62 + dryness, st)) * (1 + ridge);
      // heavier deposit where the stick lands
      d *= 1 + 0.55 * Math.exp(-(lu - arc) / 1.6);
      // tail: thins out and breaks into streaks
      const tStart = L.len - L.tail;
      if (lu > tStart) {
        const q = (lu - tStart) / L.tail;
        d *= smoothstep(1.05, 0.55, q);
        if (st < q * 0.85) d *= 0.12;
      }
      dep[k] = 1 - (1 - dep[k]) * (1 - clamp01(d));
    });
  }
  // bond under the piece
  for (let k = 0; k < dep.length; k++) if (f.inside[k]) f.under[k] = smoothstep(0.1, 0.42, dep[k]);
  // visible smears on the card: only when the glue was swiped on the card itself (mess)
  const vis = smoothstep(0, 0.35, M) * lerp(0.6, 1, A);
  if (vis > 0) for (let k = 0; k < dep.length; k++) if (!f.inside[k]) f.surf[k] = Math.max(f.surf[k], dep[k] * vis);
  // a slight line of glue pushed out from under the edge
  edgeLine(f, f.under, 0.18 + 0.3 * M, 0.25);
  // lumps / crumbs ("glue boogers") at stroke starts and along smear edges
  const edges = edgeCells(f);
  const nLumps = Math.round(M * rng.range(3, 10) + A * rng.range(0, 2));
  for (let i = 0; i < nLumps; i++) {
    let x: number, y: number;
    if (lanes.length && rng.chance(0.6)) {
      const L = lanes[rng.int(0, lanes.length - 1)];
      const lu = rng.chance(0.6) ? rng.range(0, 3) : L.len - rng.range(0, L.tail);
      const lv = rng.range(-L.half, L.half);
      x = L.ox + L.dx * lu + L.nx * lv;
      y = L.oy + L.dy * lu + L.ny * lv;
    } else {
      const p = pointOutside(f, rng, edges, 0.2, 3);
      if (!p) continue;
      [x, y] = p;
    }
    if (f.sdAt(x, y) > -0.1) continue;
    const r = rng.range(0.2, 0.65);
    f.dome(x, y, r * rng.range(1, 1.8), r, rng.range(0, Math.PI), rng.range(0.5, 1), 1, 0, 0.3, rng.int(0, 1e6));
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
    for (let k = 0; k < P.length; k++) {
      const sd = f.sd[k];
      if (sd < -3) continue;
      const [x, y] = cellXY(f, k);
      const margin = lerp(4, -0.8, M) * (0.4 + 1.2 * fbm2(x * 0.08, y * 0.08, seed, 3)) - 0.5 + (1 - A) * 3;
      const v = smoothstep(margin - 0.7, margin + 0.7, sd) * (0.75 + 0.25 * noise2(x * 0.3, y * 0.3, seed + 1));
      if (v > P[k]) P[k] = v;
    }
  }
  return P;
}

function paintDisc(f: GlueField, P: Float32Array, cx: number, cy: number, r: number, soft: number, irr: number, seed: number): void {
  const R = r * (1 + irr) + soft;
  f.box(cx - R, cy - R, cx + R, cy + R, (k, x, y) => {
    const dx = x - cx, dy = y - cy;
    const d = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const rr = r * (1 + irr * (noise2(Math.cos(ang) * 1.6 + 4, Math.sin(ang) * 1.6 + 4, seed) * 2 - 1));
    const v = smoothstep(rr + soft * 0.5, rr - soft * 0.5, d);
    if (v > P[k]) P[k] = v;
  });
}

function paintCapsule(f: GlueField, P: Float32Array, ax: number, ay: number, bx: number, by: number, r: number, soft: number): void {
  const R = r + soft;
  const vx = bx - ax, vy = by - ay;
  const L2 = vx * vx + vy * vy || 1e-9;
  f.box(Math.min(ax, bx) - R, Math.min(ay, by) - R, Math.max(ax, bx) + R, Math.max(ay, by) + R, (k, x, y) => {
    let t = ((x - ax) * vx + (y - ay) * vy) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - ax - vx * t, y - ay - vy * t);
    const v = smoothstep(r + soft * 0.5, r - soft * 0.5, d);
    if (v > P[k]) P[k] = v;
  });
}

/** Smudges: thin wiped films with drag streaks near the edge. */
function smudges(f: GlueField, rng: Rng, edges: number[], count: number, strength: number): void {
  for (let i = 0; i < count; i++) {
    const p = pointOutside(f, rng, edges, -1, 4);
    if (!p) continue;
    const [x, y, nx, ny] = p;
    // wiped along the edge tangent mostly
    const ang = Math.atan2(ny, nx) + Math.PI / 2 + rng.gauss() * 0.5;
    const rx = rng.range(4, 12), ry = rng.range(1.5, 4);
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

function drops(f: GlueField, rng: Rng, edges: number[], count: number, r0: number, r1: number, h: number, glit = 0): void {
  for (let i = 0; i < count; i++) {
    const p = pointOutside(f, rng, edges, r1 * 0.6, 9);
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
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let v = P[k];
    if (v < 1 && dist2[k] > 0) {
      const d = Math.sqrt(dist2[k]) * f.mm;
      const [x, y] = cellXY(f, k);
      const rad = radiusMm * (0.45 + 1.1 * fbm2(x * 0.09, y * 0.09, seed, 3));
      v = Math.max(v, 0.8 * smoothstep(rad, rad * 0.55, d));
    }
    out[k] = v;
  }
  return out;
}

export function paintPva(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const r = rng.float();
  const pattern: PvaPattern = r < 0.4 ? 'dots' : r < 0.65 ? 'zigzag' : r < 0.85 ? 'outline' : 'puddle';
  const P0 = wetPatches(f, rng, A, M, pattern);
  // more glue (and a heavier press) spreads further towards the edges
  const P = spreadPatches(f, P0, lerp(0.8, 4.5, A) * lerp(0.6, 1.5, M), rng.int(0, 1 << 30));
  writeUnder(f, P);
  const porous = a.paper.inkAbsorption;
  // squeeze-out bead: glue pushed out where the spread patch meets the edge
  const bw = lerp(0.18, 2.3, M) * lerp(0.7, 1.2, A) * (1 - 0.35 * porous);
  squeezeBead(f, P, bw, { seed: rng.int(0, 1 << 30), hNorm: lerp(0.35, 1, M), lumpy: 0.3, minW: 0.12 });
  edgeLine(f, P, 0.25 * (0.3 + M), 0.2);
  const edges = edgeCells(f);
  smudges(f, rng, edges, Math.round(M * rng.range(0.5, 3.5)), 0.45);
  if (M > 0.4) fingerprints(f, rng, edges, rng.int(0, Math.round(M * 2.4)), 0.5);
  drops(f, rng, edges, Math.round(M * rng.range(0, 4)), 0.5, 1.6, 0.7);
}

// ---------------------------------------------------------------------------
// Rubber cement
// ---------------------------------------------------------------------------

export function paintRubberCement(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const seed = rng.int(0, 1 << 30);
  // brushed-on even coat; low amounts leave brushy patches
  const bang = rng.range(0, Math.PI);
  const bc = Math.cos(bang), bs = Math.sin(bang);
  for (let k = 0; k < f.sd.length; k++) {
    if (!f.inside[k]) continue;
    const [x, y] = cellXY(f, k);
    const brush = noise2((-x * bs + y * bc) * 0.18, (x * bc + y * bs) * 0.03, seed);
    const v = fbm2(x * 0.06, y * 0.06, seed + 1, 3) * 0.5 + brush * 0.5 + A * 0.9 - 0.25;
    f.under[k] = smoothstep(0.15, 0.4, v);
  }
  // excess film around the edge (amber, rubbery), irregular outline
  const filmVis = smoothstep(0, 0.3, M);
  if (filmVis > 0) {
    const maxW = M * 6 + 1;
    for (let k = 0; k < f.sd.length; k++) {
      const sd = f.sd[k];
      if (sd >= 0 || sd < -maxW) continue;
      const ni = f.nearestInside[k];
      if (ni < 0) continue;
      const [nx, ny] = cellXY(f, ni);
      const bandW = M * (0.6 + 5 * fbm2(nx * 0.1, ny * 0.1, seed + 2, 3) ** 1.5);
      const d = -sd;
      if (d > bandW) continue;
      const [x, y] = cellXY(f, k);
      const streak = noise2((-x * bs + y * bc) * 1.4, (x * bc + y * bs) * 0.1, seed + 3);
      const v = filmVis * f.under[ni] * (0.45 + 0.35 * fbm2(x * 0.5, y * 0.5, seed + 4, 2) + 0.2 * streak) * smoothstep(bandW, bandW - 0.5, d);
      if (v > f.surf[k]) f.surf[k] = v;
    }
  }
  // rolled crumbs where excess was rubbed off
  const edges = edgeCells(f);
  const n = Math.round(M * rng.range(10, 28) + (M > 0.08 ? 2 : 0));
  for (let i = 0; i < n; i++) {
    const p = pointOutside(f, rng, edges, 0.2, lerp(2, 8, M));
    if (!p) continue;
    const len = rng.range(0.35, 1.4);
    const wid = rng.range(0.16, 0.36);
    f.dome(p[0], p[1], len, wid, rng.range(0, Math.PI), rng.range(0.55, 1), 1, 0, 0.25, rng.int(0, 1 << 30));
  }
}

// ---------------------------------------------------------------------------
// Spray adhesive
// ---------------------------------------------------------------------------

export function paintSpray(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const seed = rng.int(0, 1 << 30);
  for (let k = 0; k < f.sd.length; k++) {
    if (!f.inside[k]) continue;
    const [x, y] = cellXY(f, k);
    f.under[k] = smoothstep(0.05, 0.35, A + (fbm2(x * 0.04, y * 0.04, seed, 3) - 0.5) * 0.6);
  }
  const dens = smoothstep(0, 0.25, M) * lerp(0.55, 1, A);
  if (dens <= 0) return;
  const lambda = 2 + 9 * M;
  const phi = rng.range(0, Math.PI * 2);
  const bias = rng.range(0.4, 0.85);
  for (let k = 0; k < f.sd.length; k++) {
    const sd = f.sd[k];
    if (sd >= 0) continue;
    const [x, y] = cellXY(f, k);
    const ang = Math.atan2(y - f.cy, x - f.cx);
    const dir = 1 + bias * Math.cos(ang - phi);
    const d = -sd / (lambda * dir * 0.5 + lambda * 0.5);
    const v = dens * Math.exp(-d) * (0.7 + 0.6 * fbm2(x * 0.14, y * 0.14, seed + 1, 3)) * smoothstep(0, 0.25, -sd);
    if (v > f.surf[k]) f.surf[k] = clamp01(v);
  }
  // occasional spitting droplets
  const edges = edgeCells(f);
  const n = Math.round(M * rng.range(2, 9));
  for (let i = 0; i < n; i++) {
    const p = pointOutside(f, rng, edges, 0.5, lambda * 1.5);
    if (!p) continue;
    const r = rng.range(0.12, 0.4);
    f.dome(p[0], p[1], r, r, 0, rng.range(0.4, 0.8), 1, 0);
  }
}

// ---------------------------------------------------------------------------
// Glitter glue
// ---------------------------------------------------------------------------

export function paintGlitterGlue(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const pattern: PvaPattern = rng.chance(0.55) ? 'zigzag' : 'dots';
  const P0 = wetPatches(f, rng, A, M, pattern, 0.7);
  const P = spreadPatches(f, P0, lerp(0.5, 3, A) * lerp(0.6, 1.4, M), rng.int(0, 1 << 30));
  writeUnder(f, P);
  const bw = lerp(0.1, 2.6, M) * lerp(0.7, 1.15, A);
  squeezeBead(f, P, bw, { seed: rng.int(0, 1 << 30), hNorm: lerp(0.4, 1, M), glit: 1, lumpy: 0.8, minW: 0.25 });
  const edges = edgeCells(f);
  drops(f, rng, edges, Math.round(M * rng.range(1, 5)), 0.6, 1.8, 0.9, 1);
  // stray glitter flakes everywhere nearby (glitter gets everywhere)
  const stray = M * 0.22;
  if (stray > 0.01) {
    const seed = rng.int(0, 1 << 30);
    for (let k = 0; k < f.sd.length; k++) {
      const sd = f.sd[k];
      if (sd >= 0 || sd < -12) continue;
      const [x, y] = cellXY(f, k);
      const v = stray * Math.exp(sd / 5) * smoothstep(0.45, 0.8, fbm2(x * 0.12, y * 0.12, seed, 3));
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
  const P = new Float32Array(f.sd.length);
  const seed = rng.int(0, 1 << 30);
  const nBlobs = Math.max(1, Math.min(8, Math.round((f.area / 700) * lerp(0.6, 1.4, A) + rng.range(0.5, 1.5))));
  const placed: [number, number][] = [];
  for (let tries = 0; placed.length < nBlobs && tries < nBlobs * 30; tries++) {
    const x = lerp(f.minX, f.maxX, rng.float());
    const y = lerp(f.minY, f.maxY, rng.float());
    const r = rng.range(3.5, 7) * lerp(0.75, 1.2, A);
    const sd = f.sdAt(x, y);
    if (sd < r * lerp(0.9, -0.15, M)) continue;
    if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < r * 1.6)) continue;
    placed.push([x, y]);
    paintDisc(f, P, x, y, r, 0.5, 0.3, seed + tries);
  }
  if (!placed.length) {
    // tiny piece: one blob in the middle
    paintDisc(f, P, f.cx, f.cy, Math.max(1.5, Math.min(5, f.maxInsideSd)), 0.5, 0.25, seed);
  }
  writeUnder(f, P);
  const bw = lerp(0.3, 3, M) * lerp(0.75, 1.2, A);
  squeezeBead(f, P, bw, { seed: seed + 1, hNorm: 1, lumpy: 1, minW: 0.35 });
  const edges = edgeCells(f);
  drops(f, rng, edges, Math.round(M * rng.range(0.5, 3.5)), 0.8, 2.2, 1);
  // cobweb strings
  const nStr = Math.round(M * rng.range(1, 6)) + (M > 0.15 ? 1 : 0);
  for (let i = 0; i < nStr; i++) {
    const p = pointOutside(f, rng, edges, 0.1, 1.5);
    if (!p) continue;
    let [x, y, nx, ny] = p;
    let ang = Math.atan2(ny, nx) + rng.gauss() * 0.7;
    let curv = rng.gauss() * 0.06;
    const len = rng.range(8, 38);
    const pts: [number, number][] = [[x, y]];
    const step = 0.6;
    for (let t = 0; t < len; t += step) {
      curv += rng.gauss() * 0.02;
      curv *= 0.97;
      ang += curv;
      x += Math.cos(ang) * step;
      y += Math.sin(ang) * step;
      if (x < 1.5 || y < 1.5 || x > f.widthMm - 1.5 || y > f.heightMm - 1.5) break;
      pts.push([x, y]);
    }
    if (pts.length < 4) continue;
    f.stamps.push({ kind: 'string', pts, widthMm: rng.range(0.05, 0.2), surf: rng.range(0.6, 1), height: rng.range(0.05, 0.12) });
  }
}

// ---------------------------------------------------------------------------
// Foam pads
// ---------------------------------------------------------------------------

export function paintFoamPads(f: GlueField, a: PaintArgs): void {
  const rng = new Rng(a.seed);
  const A = a.amount, M = a.mess;
  const big = Math.max(f.maxX - f.minX, f.maxY - f.minY);
  // a careful crafter cuts the pads down to fit a thin strip (ribbon, trunk); a messy one doesn't bother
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
    const sz = size * rng.range(0.92, 1.08);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const R = sz;
    f.box(x - R, y - R, x + R, y + R, (k, X, Y) => {
      const dx = X - x, dy = Y - y;
      const u = Math.abs(dx * ca + dy * sa);
      const v = Math.abs(-dx * sa + dy * ca);
      // rounded square
      const qx = Math.max(u - sz / 2 + 0.6, 0), qy = Math.max(v - sz / 2 + 0.6, 0);
      const d = Math.hypot(qx, qy) + Math.min(Math.max(u - sz / 2 + 0.6, v - sz / 2 + 0.6), 0) - 0.6;
      const cov = smoothstep(0.12, -0.12, d);
      if (cov <= 0) return;
      if (f.inside[k]) {
        if (cov > f.under[k]) f.under[k] = cov;
      } else {
        // the part of a pad sticking out from under the piece
        if (cov > f.surf[k]) f.surf[k] = cov;
        const h = smoothstep(0.25, -0.35, d);
        if (h > f.height[k]) f.height[k] = h;
      }
    });
  }
}
