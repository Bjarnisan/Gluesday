/**
 * Paper-built fonts on the single-stroke skeleton alphabet (fonts/skeleton.ts):
 *   snip-block    chunky block letters from straight scissor snips (curves become facets)
 *   pinked-block  extra fat block letters for pinking shears
 *   torn-strip    every stroke is a separate hand-torn strip, overlapping at the joints
 *   kinder-wobble thick, wobbly, uneven kid-cut letters (one piece each)
 *   folded-ribbon one paper strip per stroke, folded flat at every corner (front/back alternate)
 *   punch-dots    punched confetti dots along the strokes
 *   origami-facets folded strips with a centre crease: light and dark planes
 */
import type { FillSpec, PieceSource, Ring } from '../build/types';
import type { PieceLook, RGB, Vec2 } from '../model/types';
import { getPaperType } from '../model/papers';
import { Rng, hashSeed } from '../util/random';
import {
  type GlyphBox,
  type LetterEnv,
  type PlacedGlyph,
  mix,
  smallPieceGlue,
  paperThicknessMm,
  pieceFromRings,
  pieceFromMask,
  pieceLook,
  shade,
  unionMask,
} from './common';
import {
  applyMat,
  boundsOf,
  circleRing,
  clipHalfPlane,
  fbm1,
  lineIntersection,
  matMul,
  noise2,
  orientCW,
  signedArea,
  simplifyRing,
  traceMask,
  type Mat,
} from './geom';
import { profileFromPoints, type FontImpl } from './layout';
import { getSkeleton, pointAt, polylineLength, sampleStroke, type Polyline, type SkelGlyph, type SkelVariant } from './skeleton';

interface SkelData {
  skel: SkelGlyph;
  sw: number;
  k: number;
  sb: number;
}

interface SkelSpec {
  /** Stroke width in skeleton units. */
  sw: number;
  /** Side bearing in skeleton units. */
  sb: number;
  /** Smooth distortion of the letter shape (skeleton units) - hand-drawn proportions. */
  distort: number;
  distortFreq: number;
  /** Horizontal stretch of the skeleton (heavy fonts need wider letters for their counters). */
  xScale?: number;
  variant?: SkelVariant;
}

/** skeleton units -> glyph space (cap units, baseline-left origin, y down, cap top -1). */
function skelMat(d: SkelData): Mat {
  return [d.k, 0, 0, d.k, (d.sw / 2 + d.sb) * d.k, (-1 - d.sw / 2) * d.k];
}

function densify(pl: Polyline, step: number): Vec2[] {
  const out: Vec2[] = [];
  const pts = pl.closed ? [...pl.pts, pl.pts[0]] : pl.pts;
  for (let i = 0; i < pts.length; i++) {
    out.push(pts[i]);
    if (i + 1 < pts.length) {
      const a = pts[i];
      const b = pts[i + 1];
      const n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
      for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  return out;
}

/** Expands a fill shape (centre-line units) so it spans the painted extent like stroked letters. */
function fillToPainted(f: Vec2[], sw: number, width: number): Vec2[] {
  const sx = (width + sw) / Math.max(1e-6, width);
  return f.map(([x, y]) => [x * sx - sw / 2, -sw / 2 + y * (1 + sw)] as Vec2);
}

function skelGlyphFn(spec: SkelSpec) {
  const xs = spec.xScale ?? 1;
  return (ch: string): GlyphBox | null => {
    const skel = getSkeleton(ch, spec.sw, spec.variant);
    if (!skel) return null;
    const d: SkelData = { skel, sw: spec.sw, k: 1 / (1 + spec.sw), sb: spec.sb };
    const m = skelMat(d);
    const pts: Vec2[] = [];
    for (const st of skel.strokes) pts.push(...densify(sampleStroke(st, { arcStepDeg: 10 }), 0.05));
    pts.push(...skel.dots);
    for (const f of skel.fills) pts.push(...fillToPainted(f, spec.sw, skel.width));
    const g = pts.map((p) => applyMat(m, [p[0] * xs, p[1]]));
    const r = (spec.sw / 2) * d.k;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of g) {
      x0 = Math.min(x0, x - r);
      x1 = Math.max(x1, x + r);
      y0 = Math.min(y0, y - r);
      y1 = Math.max(y1, y + r);
    }
    if (!g.length) return null;
    return {
      advance: (skel.width * xs + spec.sw + 2 * spec.sb) * d.k,
      ink: { x0, y0, x1, y1 },
      data: d,
      profile: profileFromPoints(g, r),
    };
  };
}

/** Per-letter skeleton transform: horizontal stretch + smooth hand-drawn distortion field. */
function distorter(spec: SkelSpec, seed: number, ampMul = 1): (p: Vec2) => Vec2 {
  const a = spec.distort * ampMul;
  const xs = spec.xScale ?? 1;
  if (a <= 0) return ([x, y]) => [x * xs, y];
  const f = spec.distortFreq;
  return ([x, y]) => [x * xs + a * noise2(x * f, y * f, seed), y + a * noise2(x * f + 17.3, y * f - 4.1, seed + 911)];
}

/** Matrix skeleton -> layer px for a placed glyph. */
function placeMat(g: PlacedGlyph): Mat {
  return matMul(g.mat, skelMat(g.box.data as SkelData));
}

function mapRing(m: Mat, r: Ring): Ring {
  return r.map((p) => applyMat(m, p));
}

function scaleOf(m: Mat): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

/** Circle with a vertex count suited to its size in px. */
function circlePx(c: Vec2, r: number, pxScale: number): Ring {
  const rp = r * pxScale;
  return circleRing(c[0], c[1], r, Math.max(10, Math.min(96, Math.ceil(Math.sqrt(rp) * 7))));
}

function dir(a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1e-9;
  return [dx / l, dy / l];
}

/** Left normal in y-down screen space. */
function leftN(d: Vec2): Vec2 {
  return [d[1], -d[0]];
}

function add(a: Vec2, b: Vec2, s = 1): Vec2 {
  return [a[0] + b[0] * s, a[1] + b[1] * s];
}

// ---------------------------------------------------------------------------------------------
// Block letters (snip-block / pinked-block)
// ---------------------------------------------------------------------------------------------

function blockStroke(pts: Vec2[], closed: boolean, hw: number, miterLimit: number): Ring[] {
  const out: Ring[] = [];
  const n = pts.length;
  if (n < 2) return out;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const e0 = !closed && i === 0 ? hw : 0;
    const e1 = !closed && i === segs - 1 ? hw : 0;
    const d = dir(a, b);
    const nn = leftN(d);
    const A = add(a, d, -e0);
    const B = add(b, d, e1);
    out.push(orientCW([add(A, nn, hw), add(B, nn, hw), add(B, nn, -hw), add(A, nn, -hw)]));
  }
  const joints = closed ? n : n - 2;
  for (let j = 0; j < joints; j++) {
    const i = closed ? j : j + 1;
    const P = pts[i];
    const d1 = dir(pts[(i - 1 + n) % n], P);
    const d2 = dir(P, pts[(i + 1) % n]);
    for (const s of [1, -1]) {
      const A = add(P, leftN(d1), s * hw);
      const B = add(P, leftN(d2), s * hw);
      const M = lineIntersection(A, d1, B, d2);
      if (M && Math.hypot(M[0] - P[0], M[1] - P[1]) <= miterLimit * hw) out.push(orientCW([P, A, M, B]));
      else out.push(orientCW([P, A, B]));
    }
  }
  return out;
}

function clipBand(r: Ring, y0: number, y1: number): Ring {
  return clipHalfPlane(clipHalfPlane(r, 0, 1, -y0), 0, -1, y1);
}

/**
 * Pinking-shear edge along a ring: triangular teeth of period P and depth `depth` (layer px),
 * centred on the original outline. The blade restarts every 5-9 teeth, so the tooth phase jumps
 * a little there, like a real pinked edge cut in several bites.
 */
function pinkRing(r: Ring, P: number, depth: number, rng: Rng): Ring {
  const n = r.length;
  const cum: number[] = [0];
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(r[i % n][0] - r[i - 1][0], r[i % n][1] - r[i - 1][1]));
  const L = cum[n];
  if (L < P * 2) return r;
  const at = (s: number): Vec2 => {
    s = ((s % L) + L) % L;
    let lo = 0, hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const a = r[lo], b = r[(lo + 1) % n];
    const t = (s - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  // a whole number of teeth around the ring keeps the closing tooth regular
  const teeth = Math.max(3, Math.round(L / P));
  const step = L / (teeth * 2);
  const out: Ring = [];
  let s = rng.range(0, step * 2);
  let left = rng.int(5, 9);
  for (let k = 0; k < teeth * 2; k++) {
    const p = at(s);
    const a = at(s - step * 0.9);
    const b = at(s + step * 0.9);
    const tx = b[0] - a[0], ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl, ny = tx / tl;
    const off = (k % 2 ? -0.5 : 0.5) * depth * (1 + rng.range(-0.12, 0.12));
    out.push([p[0] + nx * off, p[1] + ny * off]);
    s += step * (1 + rng.range(-0.05, 0.05));
    if (k % 2 === 1 && --left <= 0) {
      left = rng.int(5, 9);
      s += step * rng.range(-0.35, 0.35);
    }
  }
  return out;
}

function makeBlockFont(id: string, spec: SkelSpec, pinked = false): FontImpl {
  const glyph = skelGlyphFn(spec);
  const polysFor = (g: PlacedGlyph): Ring[] => {
    const d = g.box.data as SkelData;
    const hw = d.sw / 2;
    const dist = distorter(spec, g.seed);
    const rng = new Rng(hashSeed(g.seed, 'blk'));
    const out: Ring[] = [];
    for (const st of d.skel.strokes) {
      const pl = sampleStroke(st, { arcStepDeg: 45, coarse: true, phaseDeg: 22.5 });
      const inBand = pl.pts.every(([, y]) => y >= -0.02 && y <= 1.02);
      const pts = pl.pts.map(dist);
      for (const r of blockStroke(pts, pl.closed, hw, 2.4)) {
        const c = inBand ? clipBand(r, -hw, 1 + hw) : r;
        if (c.length >= 3) out.push(orientCW(c));
      }
    }
    for (const p of d.skel.dots) {
      const s = hw * 1.15;
      const a = rng.range(-0.12, 0.12);
      const c = dist(p);
      const sq: Ring = [
        [-s, -s],
        [s, -s],
        [s, s],
        [-s, s],
      ].map(([x, y]) => [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)] as Vec2);
      out.push(orientCW(sq));
    }
    for (const f of d.skel.fills) {
      const painted = fillToPainted(f, d.sw, d.skel.width);
      out.push(orientCW(simplifyRing(painted, 0.045).map(dist)));
    }
    return out.map((r) => mapRing(placeMat(g), r));
  };
  return {
    id,
    spaceWidth: 0.42,
    opticalGap: 0.1,
    glyph,
    defaultBacking: 'none',
    letterPolys: polysFor,
    build(glyphs, env) {
      const out: PieceSource[] = [];
      for (const g of glyphs) {
        const look = pieceLook(env);
        const fill: FillSpec = { kind: 'color', color: g.color };
        if (pinked) {
          const u = unionMask(polysFor(g));
          if (!u) continue;
          const outline = traceMask(u.mask, 127.5, 0.3).map((r) => r.map(([x, y]) => [x + u.ox, y + u.oy] as Vec2));
          // real pinking shears have a fixed tooth size, so small letters get relatively big
          // teeth; below ~12 mm the crafter reaches for the mini (1 mm) pinking scissors
          const P = Math.min(4.5 * env.pxPerMm, Math.max(1.1 * env.pxPerMm, 0.13 * g.capPx));
          const rng = new Rng(hashSeed(g.cutSeed, 'pink'));
          const zig = outline.map((r) => pinkRing(r, P, P * 0.38, rng));
          const z = unionMask(zig);
          if (!z) continue;
          const p = pieceFromMask(`g${g.index}`, z.mask, z.ox, z.oy, fill, look, { seed: g.cutSeed, marginMm: 0 });
          if (p) out.push(p);
          continue;
        }
        const p = unionPiece(`g${g.index}`, polysFor(g), fill, look, g.cutSeed);
        if (p) out.push(p);
      }
      return out;
    },
  };
}

function unionPiece(key: string, polys: Ring[], fill: FillSpec, look: ReturnType<typeof pieceLook>, seed: number, elevationMm = 0): PieceSource | null {
  const u = unionMask(polys);
  if (!u) return null;
  return pieceFromMask(key, u.mask, u.ox, u.oy, fill, look, { seed, elevationMm, marginMm: 0 });
}

// ---------------------------------------------------------------------------------------------
// Kinder wobble
// ---------------------------------------------------------------------------------------------

function wobblyStroke(pl: Polyline, hw: number, seed: number, pxScale: number, wob: number): Ring[] {
  const L = polylineLength(pl);
  if (L <= 1e-6) return [];
  const step = Math.max(0.018, Math.min(0.04, 2 / pxScale));
  const n = Math.max(2, Math.ceil(L / step));
  const samples: { p: Vec2; r: number }[] = [];
  for (let i = 0; i <= (pl.closed ? n - 1 : n); i++) {
    const s = (i / n) * L;
    const { p, t } = pointAt(pl, s);
    const nn = leftN(t);
    const off = wob * fbm1(s * 2.6 + 3.1, seed, 2);
    const r = hw * (1 + 0.32 * fbm1(s * 1.9 + 11.7, seed + 77, 2));
    samples.push({ p: add(p, nn, off), r: Math.max(hw * 0.55, r) });
  }
  const out: Ring[] = [];
  const m = samples.length;
  const segs = pl.closed ? m : m - 1;
  let prevD: Vec2 | null = null;
  for (let i = 0; i < segs; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % m];
    const d = dir(a.p, b.p);
    const nn = leftN(d);
    out.push(orientCW([add(a.p, nn, a.r), add(b.p, nn, b.r), add(b.p, nn, -b.r), add(a.p, nn, -a.r)]));
    // round joins where the direction turns, round caps at the ends
    if (prevD) {
      const turn = Math.abs(prevD[0] * d[1] - prevD[1] * d[0]);
      if (turn > 0.04 || prevD[0] * d[0] + prevD[1] * d[1] < 0) out.push(circlePx(a.p, a.r, pxScale));
    }
    prevD = d;
  }
  if (!pl.closed) {
    out.push(circlePx(samples[0].p, samples[0].r, pxScale));
    out.push(circlePx(samples[m - 1].p, samples[m - 1].r, pxScale));
  } else out.push(circlePx(samples[0].p, samples[0].r, pxScale));
  return out;
}

function wobblyBlob(poly: Vec2[], seed: number, amp: number): Ring {
  // resample the outline and push it in/out with smooth noise
  const pl: Polyline = { pts: poly, closed: true };
  const L = polylineLength(pl);
  const n = Math.max(24, Math.ceil(L / 0.03));
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const s = (i / n) * L;
    const { p, t } = pointAt(pl, s);
    const nn = leftN(t);
    out.push(add(p, nn, amp * fbm1(s * 3 + 0.5, seed, 2)));
  }
  return orientCW(out);
}

function makeKinderFont(spec: SkelSpec): FontImpl {
  const glyph = skelGlyphFn(spec);
  const polysFor = (g: PlacedGlyph): Ring[] => {
    const d = g.box.data as SkelData;
    const hw = d.sw / 2;
    const dist = distorter(spec, g.seed);
    const M = placeMat(g);
    const px = scaleOf(M);
    const out: Ring[] = [];
    d.skel.strokes.forEach((st, si) => {
      const pl = sampleStroke(st, { arcStepDeg: 7 });
      const dpl: Polyline = { pts: pl.pts.map(dist), closed: pl.closed };
      out.push(...wobblyStroke(dpl, hw, hashSeed(g.seed, 'w', si), px, hw * 0.22));
    });
    d.skel.dots.forEach((p, i) => out.push(wobblyBlob(circleRing(...dist(p), hw * 1.25, 28), hashSeed(g.seed, 'dot', i), hw * 0.12)));
    d.skel.fills.forEach((f, i) => out.push(wobblyBlob(fillToPainted(f, d.sw, d.skel.width).map(dist), hashSeed(g.seed, 'fill', i), hw * 0.18)));
    return out.map((r) => mapRing(M, r));
  };
  return {
    id: 'kinder-wobble',
    spaceWidth: 0.45,
    opticalGap: 0.14,
    jitter: { rot: 1.4, baseline: 1.6, size: 1.6, min: 0.25 },
    glyph,
    defaultBacking: 'none',
    letterPolys: polysFor,
    build(glyphs, env) {
      const out: PieceSource[] = [];
      for (const g of glyphs) {
        const p = unionPiece(`g${g.index}`, polysFor(g), { kind: 'color', color: g.color }, pieceLook(env), g.cutSeed);
        if (p) out.push(p);
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Torn strips
// ---------------------------------------------------------------------------------------------

function rotateRingAbout(r: Ring, c: Vec2, a: number): Ring {
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  return r.map(([x, y]) => [c[0] + (x - c[0]) * cs - (y - c[1]) * sn, c[1] + (x - c[0]) * sn + (y - c[1]) * cs] as Vec2);
}

/** Turning angle (radians, 0 = straight) at vertex i of a polyline. */
function turnAt(pts: Vec2[], i: number, closed: boolean): number {
  const n = pts.length;
  if (!closed && (i <= 0 || i >= n - 1)) return 0;
  const d1 = dir(pts[(i - 1 + n) % n], pts[i]);
  const d2 = dir(pts[i], pts[(i + 1) % n]);
  return Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
}

/**
 * Splits a stroke into the strips a crafter would tear: a new strip at every sharp corner, and
 * curves torn as curved strips of at most `maxTurn` radians each (an O is three curved pieces).
 * Returns index runs into `pts` plus, per run end, whether it meets a sharp corner.
 */
function stripRuns(pts: Vec2[], closed: boolean, sharp: number, maxTurn: number, rng: Rng): { idx: number[]; corner0: boolean; corner1: boolean }[] {
  const n = pts.length;
  const turns = pts.map((_, i) => turnAt(pts, i, closed));
  const isCorner = turns.map((t) => t >= sharp);
  // closed strokes start at a corner if there is one, else at a seeded place on the curve
  let start = 0;
  if (closed) {
    const c = isCorner.indexOf(true);
    start = c >= 0 ? c : rng.int(0, n - 1);
  }
  const order: number[] = [];
  const total = closed ? n + 1 : n;
  for (let k = 0; k < total; k++) order.push((start + k) % n);
  // split points: corners, plus evenly spaced cuts along long curves
  const runs: { idx: number[]; corner0: boolean; corner1: boolean }[] = [];
  let cur: number[] = [order[0]];
  let turnAcc = 0;
  // turning budget per curved run, re-planned per run so pieces come out roughly equal
  const curveTurnBetween = (from: number): number => {
    let s = 0;
    for (let k = from + 1; k < order.length - 1; k++) {
      if (isCorner[order[k]]) break;
      s += turns[order[k]];
    }
    return s;
  };
  let budget = maxTurn;
  const plan = (k: number) => {
    const rest = curveTurnBetween(k);
    const pieces = Math.max(1, Math.ceil(rest / maxTurn - 0.15));
    budget = rest / pieces + 1e-6;
  };
  plan(0);
  for (let k = 1; k < order.length; k++) {
    const i = order[k];
    cur.push(i);
    const last = k === order.length - 1;
    if (last) break;
    turnAcc += isCorner[i] ? 0 : turns[i];
    if (isCorner[i] || turnAcc >= budget) {
      runs.push({ idx: cur, corner0: false, corner1: isCorner[i] });
      cur = [i];
      turnAcc = 0;
      plan(k);
    }
  }
  runs.push({ idx: cur, corner0: false, corner1: closed ? isCorner[order[0]] : false });
  for (let r = 0; r < runs.length; r++) {
    const prev = runs[(r - 1 + runs.length) % runs.length];
    runs[r].corner0 = r === 0 && !closed ? false : prev.corner1;
  }
  return runs.filter((r) => r.idx.length >= 2);
}

/** A torn strip along a (possibly curved) centre polyline: varying width, ends run past by e0 / e1. */
function stripRing(line: Vec2[], hw: number, e0: number, e1: number, rng: Rng): Ring | null {
  const m = line.length;
  if (m < 2) return null;
  const t0 = dir(line[0], line[1]);
  const t1 = dir(line[m - 2], line[m - 1]);
  const pts: Vec2[] = [add(line[0], t0, -e0), ...line.slice(1, -1), add(line[m - 1], t1, e1)];
  let L = 0;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push((L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])));
  if (L < 1e-6) return null;
  // a torn strip is never quite even: width drifts from end to end with a slow wave on top
  const wa = rng.range(0.84, 1.12);
  const wb = rng.range(0.84, 1.12);
  const ph = rng.range(0, 6.28);
  const width = (s: number) => hw * (wa + (wb - wa) * (s / L) + 0.06 * Math.sin(ph + (s / Math.max(hw * 6, 1e-6)) * 3.1));
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const nn = leftN(dir(a, b));
    const w = width(cum[i]);
    left.push(add(pts[i], nn, w));
    right.push(add(pts[i], nn, -w));
  }
  let ring: Ring = [...left, ...right.reverse()];
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p[0] / pts.length;
    cy += p[1] / pts.length;
  }
  ring = rotateRingAbout(ring, [cx, cy], rng.range(-0.035, 0.035));
  const sh = rng.range(-0.02, 0.02);
  const nn = leftN(dir(pts[0], pts[pts.length - 1]));
  return orientCW(ring.map((p) => add(p, nn, sh)));
}

function tornStrips(g: PlacedGlyph, spec: SkelSpec): { ring: Ring; kind: 'strip' | 'dot' | 'fill' }[] {
  const d = g.box.data as SkelData;
  const hw = d.sw / 2;
  const dist = distorter(spec, g.seed);
  const rng = new Rng(hashSeed(g.cutSeed, 'torn'));
  const out: { ring: Ring; kind: 'strip' | 'dot' | 'fill' }[] = [];
  for (const st of d.skel.strokes) {
    const pl = sampleStroke(st, { arcStepDeg: 9 });
    const pts = pl.pts.map(dist);
    if (pts.length < 2) continue;
    for (const run of stripRuns(pts, pl.closed, 0.55, 2.3, rng)) {
      const line = run.idx.map((i) => pts[i]);
      // strips run past the joints so neighbours overlap like real glued strips; at a sharp
      // corner far enough to cover the outside of the corner
      const cover = (i: number) => Math.min(1.6, Math.tan(Math.min(turnAt(pts, i, pl.closed), 2.2) / 2));
      const i0 = run.idx[0];
      const i1 = run.idx[run.idx.length - 1];
      const open0 = !pl.closed && i0 === 0;
      const open1 = !pl.closed && i1 === pts.length - 1;
      const e0 = open0 ? hw * rng.range(0.05, 0.3) : run.corner0 ? hw * (cover(i0) + rng.range(0.05, 0.3)) : hw * rng.range(0.35, 0.7);
      const e1 = open1 ? hw * rng.range(0.05, 0.3) : run.corner1 ? hw * (cover(i1) + rng.range(0.05, 0.3)) : hw * rng.range(0.35, 0.7);
      const ring = stripRing(line, hw, e0, e1, rng);
      if (ring) out.push({ ring, kind: 'strip' });
    }
  }
  for (const p of d.skel.dots) {
    const s = hw * rng.range(1.1, 1.35);
    const c = dist(p);
    const sq: Ring = [
      [c[0] - s, c[1] - s],
      [c[0] + s, c[1] - s],
      [c[0] + s, c[1] + s],
      [c[0] - s, c[1] + s],
    ];
    out.push({ ring: orientCW(rotateRingAbout(sq, c, rng.range(-0.5, 0.5))), kind: 'dot' });
  }
  for (const f of d.skel.fills) out.push({ ring: orientCW(fillToPainted(f, d.sw, d.skel.width).map(dist)), kind: 'fill' });
  const M = placeMat(g);
  return out.map((o) => ({ ring: mapRing(M, o.ring), kind: o.kind }));
}

/**
 * Paper for torn strips. The classic torn-strip look is colour printed on white paper: every
 * torn edge shows a crisp white core rim. Colour printed on dyed paper would come out dark, so
 * dyed papers stay unprinted (their tear shows a lighter, same-colour fuzz), and soft fuzzy
 * construction paper is swapped for matte printing paper unless the layer asks for it.
 */
function tornLook(env: LetterEnv): PieceLook {
  const look = pieceLook(env);
  const lo = env.layer.look.paper ?? {};
  const paper = { ...look.paper };
  if (lo.type === undefined && paper.type === 'construction') paper.type = 'matte-photo';
  if (lo.printMode === undefined) paper.printMode = getPaperType(paper.type).dyedThrough ? 'none' : 'photo';
  return { ...look, paper };
}

/**
 * Strips narrower than this (mm) are torn by the font itself: the torn cut tool works at a
 * fixed millimetre scale (rounding, wander, minimum island size) that turns narrower strips
 * into pills and blobs, or drops them. Wider strips (letters over ~24 mm) use the torn tool.
 */
const MINI_TEAR_STRIP_MM = 9;

/**
 * Small-scale hand tear of a strip (layer px): the outline resampled every ~0.25 mm and pushed
 * in/out by two octaves of noise along its length. Returns the paper outline and, inside it,
 * the edge of the printed colour: the gap between the two is the white core exposed where the
 * tear ran at a slant, wide in places and nearly nothing in others, like real torn print.
 */
function miniTear(ring: Ring, pxPerMm: number, skill: number, seed: number, stripMm: number): { outer: Ring; inner: Ring } | null {
  const step = Math.max(0.8, 0.25 * pxPerMm);
  const pts: Vec2[] = [];
  const n0 = ring.length;
  for (let i = 0; i < n0; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n0];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.round(l / step));
    for (let j = 0; j < k; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  const n = pts.length;
  if (n < 6) return null;
  const sgn = signedArea(pts) >= 0 ? 1 : -1;
  // wider strips wander more (a longer, freer tear)
  const amp = (1.5 - 0.8 * Math.max(0, Math.min(1, skill))) * Math.sqrt(Math.max(1, stripMm / 4)) * pxPerMm;
  const outer: Vec2[] = [];
  const inner: Vec2[] = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    // outward normal
    const nx = (sgn * ty) / tl;
    const ny = (-sgn * tx) / tl;
    if (i > 0) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const smm = s / pxPerMm;
    const wobble = amp * (0.2 * fbm1(smm / 2.6, seed, 2) + 0.07 * fbm1(smm / 0.5, seed + 7, 2));
    const o = 0.1 * pxPerMm + wobble;
    // white core: 0.03..0.5 mm, in runs (wide where the tear ran at a slant)
    const r = 0.5 + 0.5 * fbm1(smm / 3.2, seed + 13, 2);
    const rim = (0.03 + 0.47 * r * r * r) * pxPerMm + Math.abs(0.03 * amp * fbm1(smm / 0.3, seed + 21, 1));
    outer.push([p[0] + nx * o, p[1] + ny * o]);
    inner.push([p[0] + nx * (o - rim), p[1] + ny * (o - rim)]);
  }
  return { outer: orientCW(outer), inner: orientCW(inner) };
}

function makeTornFont(spec: SkelSpec): FontImpl {
  return {
    id: 'torn-strip',
    spaceWidth: 0.45,
    opticalGap: 0.12,
    jitter: { rot: 0.8, min: 0.1 },
    glyph: skelGlyphFn(spec),
    defaultBacking: 'none',
    letterPolys: (g) => tornStrips(g, spec).map((s) => s.ring),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const stripMm = (spec.sw * env.capPx) / env.pxPerMm;
      const look = smallPieceGlue(tornLook(env), stripMm);
      const th = paperThicknessMm(look);
      // small letters: the font tears the strips itself and a knife follows that edge exactly
      const mini = look.cut.tool === 'torn' && stripMm < MINI_TEAR_STRIP_MM;
      const miniLook: PieceLook = mini ? { ...look, cut: { ...look.cut, tool: 'knife', skill: 1, roughness: 0 } } : look;
      const rimColor = getPaperType(look.paper.type).dyedThrough ? null : '#f8f6f0';
      for (const g of glyphs) {
        tornStrips(g, spec).forEach((s, i) => {
          const seed = hashSeed(g.cutSeed, i);
          if (mini) {
            const t = miniTear(s.ring, env.pxPerMm, look.cut.skill, seed, stripMm);
            if (!t) return;
            const base = rimColor ?? mix(g.color, '#ffffff', 0.16);
            const p = pieceFromRings(`g${g.index}.${i}`, [t.outer], { kind: 'color', color: base }, miniLook, { seed, elevationMm: (i % 2) * th, marginMm: 0 });
            if (!p) return;
            const inner = t.inner.map((q) => [q[0] - p.originX, q[1] - p.originY] as Vec2);
            const outer = t.outer.map((q) => [q[0] - p.originX, q[1] - p.originY] as Vec2);
            const pxmm = env.pxPerMm;
            const color = g.color;
            const soft = Math.max(0.4, 0.06 * env.pxPerMm);
            p.fill = {
              kind: 'printed',
              paperColor: base,
              draw: (c) => {
                c.save();
                c.fillStyle = color;
                c.shadowColor = color;
                c.shadowBlur = soft;
                c.beginPath();
                inner.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
                c.closePath();
                c.fill();
                c.restore();
                // fibrous fuzz where the colour layer tore: short white fibres at random angles
                c.save();
                c.strokeStyle = 'rgba(250,249,244,0.4)';
                c.lineWidth = Math.max(0.5, 0.04 * pxmm);
                c.lineCap = 'round';
                c.beginPath();
                const fr = new Rng(hashSeed(seed, 'fib'));
                for (let k = 0; k < inner.length; k++) {
                  if (fr.chance(0.45)) continue;
                  const q = inner[k];
                  const o = outer[k];
                  const dx = q[0] - o[0];
                  const dy = q[1] - o[1];
                  const dl = Math.hypot(dx, dy) || 1;
                  const len = (0.05 + fr.float() * fr.float() * 0.3) * pxmm;
                  const a = fr.range(-1.1, 1.1);
                  const ux = (dx / dl) * Math.cos(a) - (dy / dl) * Math.sin(a);
                  const uy = (dx / dl) * Math.sin(a) + (dy / dl) * Math.cos(a);
                  c.moveTo(q[0] - ux * 0.1 * pxmm, q[1] - uy * 0.1 * pxmm);
                  c.lineTo(q[0] + ux * len, q[1] + uy * len);
                }
                c.stroke();
                c.restore();
              },
            };
            out.push(p);
            return;
          }
          const p = pieceFromRings(`g${g.index}.${i}`, [s.ring], { kind: 'color', color: g.color }, look, {
            seed,
            elevationMm: (i % 2) * th,
            marginMm: 0,
          });
          if (p) out.push(p);
        });
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Folded ribbon
// ---------------------------------------------------------------------------------------------

/** Removes vertices where the strip turns by less than minTurn radians (no fold there). */
function dropShallowTurns(pts: Vec2[], closed: boolean, minTurn: number): Vec2[] {
  let cur = pts;
  for (let pass = 0; pass < 3; pass++) {
    const n = cur.length;
    if (n < 3) return cur;
    const out: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        out.push(cur[i]);
        continue;
      }
      const d1 = dir(cur[(i - 1 + n) % n], cur[i]);
      const d2 = dir(cur[i], cur[(i + 1) % n]);
      const ang = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
      if (ang >= minTurn) out.push(cur[i]);
    }
    if (out.length === cur.length) return out;
    cur = out;
  }
  return cur;
}

/**
 * Merges folds that sit too close together: a strip can't be folded twice within about its own
 * width, so the vertex next to the shortest segment (the one with the gentler turn) is dropped
 * until every inner segment is at least `minLen` long. Open ends are kept.
 */
function enforceMinSegments(pts: Vec2[], closed: boolean, minLen: number): Vec2[] {
  const cur = [...pts];
  for (let guard = 0; guard < 64; guard++) {
    const n = cur.length;
    if (n <= (closed ? 3 : 2)) break;
    const segs = closed ? n : n - 1;
    let worst = -1;
    let wl = minLen;
    for (let i = 0; i < segs; i++) {
      const a = cur[i];
      const b = cur[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < wl) {
        wl = l;
        worst = i;
      }
    }
    if (worst < 0) break;
    const ia = worst;
    const ib = (worst + 1) % n;
    const canA = closed || ia > 0;
    const canB = closed || ib < n - 1;
    if (!canA && !canB) break;
    let drop = canA ? ia : ib;
    if (canA && canB) drop = turnAt(cur, ia, closed) < turnAt(cur, ib, closed) ? ia : ib;
    cur.splice(drop, 1);
  }
  return cur;
}

/**
 * Segments of a strip folded flat at every vertex. Each fold line runs through the vertex in the
 * direction (d_in + d_out); both neighbours end on it. Returns quads in path order, each with the
 * fold edges it ends on (for crease shading).
 */
function ribbonSegments(pts: Vec2[], closed: boolean, hw: number, endExt: number): { ring: Ring; folds: [Vec2, Vec2][] }[] {
  const n = pts.length;
  const segs = closed ? n : n - 1;
  const out: { ring: Ring; folds: [Vec2, Vec2][] }[] = [];
  const foldDir = (i: number): Vec2 => {
    const d1 = dir(pts[(i - 1 + n) % n], pts[i]);
    const d2 = dir(pts[i], pts[(i + 1) % n]);
    const s: Vec2 = [d1[0] + d2[0], d1[1] + d2[1]];
    const l = Math.hypot(s[0], s[1]);
    if (l < 1e-3) return leftN(d1);
    return [s[0] / l, s[1] / l];
  };
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const d = dir(a, b);
    const nn = leftN(d);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const edgeL: [Vec2, Vec2] = [add(a, nn, hw), d];
    const edgeR: [Vec2, Vec2] = [add(a, nn, -hw), d];
    const startFold = closed || i > 0;
    const endFold = closed || i < segs - 1;
    const cut = (P: Vec2, line: Vec2, edge: [Vec2, Vec2], fallback: Vec2): Vec2 => {
      const X = lineIntersection(edge[0], edge[1], P, line);
      if (!X) return fallback;
      // very sharp folds make long pointed flaps: a crafter would trim those square
      const t = (X[0] - P[0]) * d[0] + (X[1] - P[1]) * d[1];
      if (Math.abs(t) > Math.min(hw * 1.9, len * 0.7)) return fallback;
      return X;
    };
    // fallback for trimmed folds: square end running past the vertex so the corner stays covered
    const sP = add(a, d, -(startFold ? hw : endExt));
    const eP = add(b, d, endFold ? hw : endExt);
    let sL = add(sP, nn, hw);
    let sR = add(sP, nn, -hw);
    let eL = add(eP, nn, hw);
    let eR = add(eP, nn, -hw);
    const folds: [Vec2, Vec2][] = [];
    if (startFold) {
      const fl = cut(a, foldDir(i), edgeL, sL);
      const fr = cut(a, foldDir(i), edgeR, sR);
      if (fl !== sL && fr !== sR) {
        sL = fl;
        sR = fr;
      }
      folds.push([sL, sR]);
    }
    if (endFold) {
      const fl = cut(b, foldDir((i + 1) % n), edgeL, eL);
      const fr = cut(b, foldDir((i + 1) % n), edgeR, eR);
      if (fl !== eL && fr !== eR) {
        eL = fl;
        eR = fr;
      }
      folds.push([eL, eR]);
    }
    out.push({ ring: orientCW([sL, eL, eR, sR]), folds });
  }
  return out;
}

interface RibbonPart {
  ring: Ring;
  back: boolean;
  z: number;
  /** Fold edges of this segment (layer px after placement). */
  folds: [Vec2, Vec2][];
}

function ribbonParts(g: PlacedGlyph, spec: SkelSpec): RibbonPart[] {
  const d = g.box.data as SkelData;
  const hw = d.sw / 2;
  const dist = distorter(spec, g.seed);
  const out: RibbonPart[] = [];
  for (const st of d.skel.strokes) {
    const pl = sampleStroke(st, { arcStepDeg: 60, even: true });
    const pts = enforceMinSegments(dropShallowTurns(pl.pts.map(dist), pl.closed, 0.22), pl.closed, hw * 2.3);
    if (pts.length < 2) continue;
    ribbonSegments(pts, pl.closed, hw, hw * 0.15).forEach((s, i) => out.push({ ring: s.ring, folds: s.folds, back: i % 2 === 1, z: i }));
  }
  for (const p of d.skel.dots) {
    const s = hw * 1.1;
    const c = dist(p);
    out.push({
      ring: orientCW([
        [c[0] - s, c[1] - s],
        [c[0] + s, c[1] - s],
        [c[0] + s, c[1] + s],
        [c[0] - s, c[1] + s],
      ]),
      back: false,
      z: 0,
      folds: [],
    });
  }
  for (const f of d.skel.fills) out.push({ ring: orientCW(fillToPainted(f, d.sw, d.skel.width).map(dist)), back: false, z: 0, folds: [] });
  const M = placeMat(g);
  return out.map((o) => ({ ...o, ring: mapRing(M, o.ring), folds: o.folds.map(([a, b]) => [applyMat(M, a), applyMat(M, b)] as [Vec2, Vec2]) }));
}

/**
 * Back of the strip: like origami paper, coloured on one side and near-white on the other (a
 * hint of the dye bleeds through). backingColor overrides it.
 */
function ribbonBackColor(front: RGB, env: LetterEnv): RGB {
  return env.layer.backingColor ?? mix(front, '#f6f1e5', 0.84);
}

/**
 * Crease shading along the fold edges of one segment (piece-local px). The segment on top shows
 * the rounded crease catching the light; the one underneath darkens where it bends away.
 */
function drawCreases(c: OffscreenCanvasRenderingContext2D, ring: Ring, folds: [Vec2, Vec2][], onTop: boolean, bandPx: number) {
  if (!folds.length) return;
  let cx = 0;
  let cy = 0;
  for (const p of ring) {
    cx += p[0];
    cy += p[1];
  }
  cx /= ring.length;
  cy /= ring.length;
  c.save();
  c.beginPath();
  ring.forEach((p, k) => (k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  c.closePath();
  c.clip();
  for (const [a, b] of folds) {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const el = Math.hypot(ex, ey) || 1;
    // inward normal (towards the segment's centre)
    let nx = -ey / el;
    let ny = ex / el;
    if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const gr = c.createLinearGradient(mx, my, mx + nx * bandPx, my + ny * bandPx);
    if (onTop) {
      gr.addColorStop(0, 'rgba(0,0,0,0.10)');
      gr.addColorStop(0.12, 'rgba(255,255,255,0.30)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0.08)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      gr.addColorStop(0, 'rgba(40,25,10,0.22)');
      gr.addColorStop(0.5, 'rgba(40,25,10,0.06)');
      gr.addColorStop(1, 'rgba(40,25,10,0)');
    }
    c.fillStyle = gr;
    const ext = el * 0.6;
    c.beginPath();
    c.moveTo(a[0] - (ex / el) * ext, a[1] - (ey / el) * ext);
    c.lineTo(b[0] + (ex / el) * ext, b[1] + (ey / el) * ext);
    c.lineTo(b[0] + (ex / el) * ext + nx * bandPx, b[1] + (ey / el) * ext + ny * bandPx);
    c.lineTo(a[0] - (ex / el) * ext + nx * bandPx, a[1] - (ey / el) * ext + ny * bandPx);
    c.closePath();
    c.fill();
  }
  c.restore();
}

function makeRibbonFont(spec: SkelSpec): FontImpl {
  return {
    id: 'folded-ribbon',
    spaceWidth: 0.45,
    opticalGap: 0.12,
    glyph: skelGlyphFn(spec),
    defaultBacking: 'none',
    letterPolys: (g) => ribbonParts(g, spec).map((p) => p.ring),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const look = smallPieceGlue(pieceLook(env), (spec.sw * env.capPx) / env.pxPerMm);
      const th = paperThicknessMm(look);
      for (const g of glyphs) {
        const back = ribbonBackColor(g.color, env);
        const band = g.capPx * 0.17;
        ribbonParts(g, spec).forEach((part, i) => {
          const color = part.back ? back : g.color;
          const p = pieceFromRings(`g${g.index}.${i}`, [part.ring], { kind: 'color', color }, look, {
            seed: hashSeed(g.cutSeed, i),
            elevationMm: (part.z % 2) * th,
            marginMm: 0,
          });
          if (!p) return;
          if (part.folds.length) {
            const ox = p.originX;
            const oy = p.originY;
            const ring = part.ring.map((q) => [q[0] - ox, q[1] - oy] as Vec2);
            const folds = part.folds.map(([a, b]) => [[a[0] - ox, a[1] - oy], [b[0] - ox, b[1] - oy]] as [Vec2, Vec2]);
            const onTop = part.z % 2 === 1;
            p.fill = { kind: 'printed', paperColor: color, draw: (c) => drawCreases(c, ring, folds, onTop, band) };
          }
          out.push(p);
        });
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Hole-punch dots
// ---------------------------------------------------------------------------------------------

function punchDots(g: PlacedGlyph, spec: SkelSpec): { centers: Vec2[]; r: number; M: Mat } {
  const d = g.box.data as SkelData;
  const dia = d.sw;
  // a little air between the dots, like confetti dots placed one by one with tweezers
  const spacing = dia * 1.25;
  const dist = distorter(spec, g.seed);
  const rng = new Rng(hashSeed(g.cutSeed, 'punch'));
  const centers: Vec2[] = [];
  const tryAdd = (p: Vec2, minD = dia * 0.9) => {
    for (const c of centers) if (Math.hypot(c[0] - p[0], c[1] - p[1]) < minD) return;
    centers.push(p);
  };
  // dots: '.', '!' etc first so strokes avoid them
  for (const p of d.skel.dots) tryAdd(dist(p));
  for (const st of d.skel.strokes) {
    const pl0 = sampleStroke(st, { arcStepDeg: 5 });
    const pl: Polyline = { pts: pl0.pts.map(dist), closed: pl0.closed };
    const L = polylineLength(pl);
    if (L < dia * 0.3) {
      tryAdd(pl.pts[0]);
      continue;
    }
    const nSeg = Math.max(1, Math.round(L / spacing));
    const count = pl.closed ? nSeg : nSeg + 1;
    for (let i = 0; i < count; i++) {
      const { p } = pointAt(pl, (i / nSeg) * L);
      tryAdd([p[0] + rng.range(-0.09, 0.09) * dia, p[1] + rng.range(-0.09, 0.09) * dia]);
    }
  }
  for (const f of d.skel.fills) {
    // outline ring of dots, then fill the inside on a hex grid
    const poly = fillToPainted(f, d.sw, d.skel.width);
    const b = boundsOf([poly]);
    const inset = (p: Vec2) => p;
    const pl: Polyline = { pts: poly.map(inset), closed: true };
    // shrink outline towards the centroid by half a dot
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const sx = 1 - dia / Math.max(1e-6, b.x1 - b.x0);
    const sy = 1 - dia / Math.max(1e-6, b.y1 - b.y0);
    const shrunk: Polyline = { pts: pl.pts.map(([x, y]) => [cx + (x - cx) * sx, cy + (y - cy) * sy] as Vec2), closed: true };
    const L = polylineLength(shrunk);
    const n = Math.max(3, Math.round(L / spacing));
    for (let i = 0; i < n; i++) tryAdd(pointAt(shrunk, (i / n) * L).p);
    const hx = spacing;
    const hy = spacing * 0.866;
    for (let row = 0, y = b.y0; y <= b.y1; y += hy, row++) {
      for (let x = b.x0 + (row % 2 ? hx / 2 : 0); x <= b.x1; x += hx) {
        const p: Vec2 = [x, y];
        if (inside(p, shrunk.pts)) tryAdd(p, dia * 1.02);
      }
    }
  }
  return { centers, r: dia / 2, M: placeMat(g) };
}

function inside(p: Vec2, poly: Vec2[]): boolean {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

/** Groups dots so dots inside one piece never touch (touching dots go to a raised group). */
function groupDots(centers: Vec2[], r: number): Vec2[][] {
  const groups: Vec2[][] = [];
  for (const c of centers) {
    let placed = false;
    for (const gr of groups) {
      if (gr.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) > 2 * r * 1.04)) {
        gr.push(c);
        placed = true;
        break;
      }
    }
    if (!placed) groups.push([c]);
  }
  return groups;
}

function makePunchFont(spec: SkelSpec): FontImpl {
  return {
    id: 'punch-dots',
    spaceWidth: 0.42,
    opticalGap: 0.1,
    glyph: skelGlyphFn(spec),
    defaultBacking: 'none',
    letterPolys: (g) => {
      const { centers, r, M } = punchDots(g, spec);
      const px = scaleOf(M);
      return centers.map((c) => mapRing(M, circlePx(c, r, px)));
    },
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const layer = env.layer;
      // multi-colour modes: a few stray dots from the confetti bag in another colour
      const mixed = (layer.colorMode === 'alternate' || layer.colorMode === 'palette-random') && layer.palette.length > 1;
      for (const g of glyphs) {
        const { centers, r, M } = punchDots(g, spec);
        const px = scaleOf(M);
        const look = smallPieceGlue(pieceLook(env), (2 * r * px) / env.pxPerMm);
        const th = paperThicknessMm(look);
        const rng = new Rng(hashSeed(g.seed, 'stray'));
        const byColor = new Map<string, Vec2[]>();
        for (const c of centers) {
          let col = g.color;
          if (mixed && rng.chance(0.08)) {
            const others = layer.palette.filter((x) => x !== g.color);
            if (others.length) col = rng.pick(others);
          }
          if (!byColor.has(col)) byColor.set(col, []);
          byColor.get(col)!.push(c);
        }
        let ci = 0;
        for (const [col, cs] of byColor) {
          const tag = col === g.color ? '' : `s${ci++}.`;
          groupDots(cs, r).forEach((gr, gi) => {
            const rings = gr.map((c) => mapRing(M, circlePx(c, r, px)));
            const p = pieceFromRings(`g${g.index}.${tag}${gi}`, rings, { kind: 'color', color: col }, look, {
              seed: hashSeed(g.cutSeed, tag, gi),
              elevationMm: gi * th,
              marginMm: 0,
            });
            if (p) out.push(p);
          });
        }
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Origami facets
// ---------------------------------------------------------------------------------------------

interface Facet {
  ring: Ring;
  /** Outward facing direction of the plane (screen space unit vector) or null = flat. */
  normal: Vec2 | null;
  /** Fold lines to draw (pairs of points). */
  creases: [Vec2, Vec2][];
}

function facetsForPolyline(pts: Vec2[], closed: boolean, hw: number, miterLimit: number): Facet[] {
  const n = pts.length;
  if (n < 2) return [];
  const segs = closed ? n : n - 1;
  // miter offset points per vertex
  const offs: { L: Vec2; R: Vec2 }[] = [];
  for (let i = 0; i < n; i++) {
    const hasPrev = closed || i > 0;
    const hasNext = closed || i < n - 1;
    const dPrev = hasPrev ? dir(pts[(i - 1 + n) % n], pts[i]) : null;
    const dNext = hasNext ? dir(pts[i], pts[(i + 1) % n]) : null;
    if (dPrev && dNext) {
      const n1 = leftN(dPrev);
      const n2 = leftN(dNext);
      let m: Vec2 = [n1[0] + n2[0], n1[1] + n2[1]];
      const dotn = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      if (dotn < 1e-3) m = n1;
      else m = [(m[0] / dotn) * hw, (m[1] / dotn) * hw];
      const ml = Math.hypot(m[0], m[1]);
      if (ml > miterLimit * hw) m = [(m[0] / ml) * miterLimit * hw, (m[1] / ml) * miterLimit * hw];
      offs.push({ L: add(pts[i], m), R: add(pts[i], m, -1) });
    } else {
      const d = (dPrev ?? dNext)!;
      const nn = leftN(d);
      // butt ends pushed out a little so the facet ends look like a cut strip end
      const P = add(pts[i], d, dPrev ? hw * 0.15 : -hw * 0.15);
      offs.push({ L: add(P, nn, hw), R: add(P, nn, -hw) });
    }
  }
  const out: Facet[] = [];
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    const d = dir(pts[i], pts[j]);
    const nl = leftN(d);
    const a = pts[i];
    const b = pts[j];
    // centre points (ends shifted like the offsets for open ends)
    const ca = !closed && i === 0 ? add(a, d, -hw * 0.15) : a;
    const cb = !closed && j === n - 1 ? add(b, d, hw * 0.15) : b;
    out.push({ ring: orientCW([ca, cb, offs[j].L, offs[i].L]), normal: nl, creases: [[ca, cb]] });
    out.push({ ring: orientCW([ca, offs[i].R, offs[j].R, cb]), normal: [-nl[0], -nl[1]], creases: [] });
    // fold lines at the joints
    if (closed || j < n - 1) out[out.length - 1].creases.push([offs[j].L, offs[j].R]);
  }
  return out;
}

function origamiFacets(g: PlacedGlyph, spec: SkelSpec): Facet[] {
  const d = g.box.data as SkelData;
  const hw = d.sw / 2;
  const dist = distorter(spec, g.seed);
  const out: Facet[] = [];
  for (const st of d.skel.strokes) {
    const pl = sampleStroke(st, { arcStepDeg: 45, coarse: true, phaseDeg: 22.5 });
    const inBand = pl.pts.every(([, y]) => y >= -0.02 && y <= 1.02);
    const pts = dropShallowTurns(pl.pts.map(dist), pl.closed, 0.1);
    for (const f of facetsForPolyline(pts, pl.closed, hw, 2.6)) {
      // pointed miters (A, M, V...) are folded under at the cap / base line like real strips
      const ring = inBand ? clipBand(f.ring, -hw * 1.05, 1 + hw * 1.05) : f.ring;
      if (ring.length >= 3) out.push({ ...f, ring });
    }
  }
  for (const p of d.skel.dots) {
    const c = dist(p);
    const s = hw * 1.25;
    const q: Vec2[] = [
      [c[0], c[1] - s],
      [c[0] + s, c[1]],
      [c[0], c[1] + s],
      [c[0] - s, c[1]],
    ];
    for (let i = 0; i < 4; i++) {
      const a = q[i];
      const b = q[(i + 1) % 4];
      const mid: Vec2 = [(a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1]];
      const l = Math.hypot(mid[0], mid[1]) || 1;
      out.push({ ring: orientCW([c, a, b]), normal: [mid[0] / l, mid[1] / l], creases: [[c, a]] });
    }
  }
  for (const f of d.skel.fills) {
    const poly = fillToPainted(f, d.sw, d.skel.width).map(dist);
    const b = boundsOf([poly]);
    const cx = (b.x0 + b.x1) / 2;
    const left = clipHalfPlane(poly, -1, 0, cx);
    const right = clipHalfPlane(poly, 1, 0, -cx);
    if (left.length >= 3) out.push({ ring: orientCW(left), normal: [-0.8, -0.6], creases: [] });
    if (right.length >= 3) out.push({ ring: orientCW(right), normal: [0.8, -0.6], creases: [[[cx, b.y0], [cx, b.y1]]] });
  }
  const M = placeMat(g);
  return out.map((f) => ({
    ring: mapRing(M, f.ring),
    normal: f.normal ? rotateVec(f.normal, g.rotation) : null,
    creases: f.creases.map(([a, b]) => [applyMat(M, a), applyMat(M, b)] as [Vec2, Vec2]),
  }));
}

function rotateVec(v: Vec2, a: number): Vec2 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
}

function makeOrigamiFont(spec: SkelSpec): FontImpl {
  return {
    id: 'origami-facet',
    spaceWidth: 0.45,
    opticalGap: 0.1,
    glyph: skelGlyphFn(spec),
    defaultBacking: 'none',
    letterPolys: (g) => origamiFacets(g, spec).map((f) => f.ring),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      for (const g of glyphs) {
        const facets = origamiFacets(g, spec);
        const u = unionMask(facets.map((f) => f.ring));
        if (!u) continue;
        const L = env.lightDir;
        const base = g.color;
        const { ox, oy } = u;
        const lw = Math.max(0.6, g.capPx * 0.006);
        const fill: FillSpec = {
          kind: 'printed',
          paperColor: base,
          draw: (c) => {
            c.save();
            c.translate(-ox, -oy);
            c.lineJoin = 'round';
            for (const f of facets) {
              const k = f.normal ? 1 + 0.3 * (f.normal[0] * L[0] + f.normal[1] * L[1]) : 1;
              c.beginPath();
              f.ring.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
              c.closePath();
              c.fillStyle = shade(base, k);
              c.fill();
              // hairline seam so adjacent planes don't bleed
              c.strokeStyle = shade(base, k);
              c.lineWidth = 0.75;
              c.stroke();
            }
            for (const f of facets) {
              for (const [a, b] of f.creases) {
                c.beginPath();
                c.moveTo(a[0], a[1]);
                c.lineTo(b[0], b[1]);
                c.strokeStyle = 'rgba(40,20,10,0.22)';
                c.lineWidth = lw;
                c.stroke();
                c.beginPath();
                c.moveTo(a[0] + lw * 0.8 * L[0], a[1] + lw * 0.8 * L[1]);
                c.lineTo(b[0] + lw * 0.8 * L[0], b[1] + lw * 0.8 * L[1]);
                c.strokeStyle = 'rgba(255,255,250,0.22)';
                c.lineWidth = lw * 0.7;
                c.stroke();
              }
            }
            c.restore();
          },
        };
        const p = pieceFromMask(`g${g.index}`, u.mask, ox, oy, fill, pieceLook(env), { seed: g.cutSeed, marginMm: 0 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------

export const SNIP_SPEC: SkelSpec = { sw: 0.34, sb: 0.07, distort: 0.018, distortFreq: 2.2, xScale: 1.1, variant: 'block' };
export const PINKED_SPEC: SkelSpec = { sw: 0.36, sb: 0.1, distort: 0.012, distortFreq: 2.2, xScale: 1.2, variant: 'block' };
export const TORN_SPEC: SkelSpec = { sw: 0.38, sb: 0.09, distort: 0.012, distortFreq: 2, xScale: 1.1, variant: 'block' };
export const KINDER_SPEC: SkelSpec = { sw: 0.28, sb: 0.07, distort: 0.075, distortFreq: 1.5 };
export const RIBBON_SPEC: SkelSpec = { sw: 0.22, sb: 0.08, distort: 0.008, distortFreq: 2 };
export const PUNCH_SPEC: SkelSpec = { sw: 0.2, sb: 0.08, distort: 0.0, distortFreq: 2 };
export const ORIGAMI_SPEC: SkelSpec = { sw: 0.3, sb: 0.07, distort: 0.006, distortFreq: 2 };

export const PAPER_FONTS: FontImpl[] = [
  makeBlockFont('snip-block', SNIP_SPEC),
  makeBlockFont('pinked-block', PINKED_SPEC, true),
  makeTornFont(TORN_SPEC),
  makeKinderFont(KINDER_SPEC),
  makeRibbonFont(RIBBON_SPEC),
  makePunchFont(PUNCH_SPEC),
  makeOrigamiFont(ORIGAMI_SPEC),
];
