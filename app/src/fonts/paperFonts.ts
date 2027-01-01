/**
 * Paper-built fonts on the single-stroke skeleton alphabet (fonts/skeleton.ts):
 *   snip-block    chunky block letters; from Weekend crafter up with round curves, below that in straight cuts (a curve becomes facets)
 *   pinked-block  extra fat block letters for pinking shears
 *   torn-strip    every stroke is a separate hand-torn strip, overlapping at the joints
 *   kinder-wobble thick, wobbly, uneven kid-cut letters (one piece each)
 *   folded-ribbon one paper strip per stroke, folded flat at every corner (front/back alternate)
 *   punch-dots    punched confetti dots on a 5 x 5 grid (fonts/punch.ts)
 *   origami-facets folded strips with a centre crease: light and dark planes
 */
import type { Research } from '../model/skill';
import type { FillSpec, PieceSource, Ring } from '../build/types';
import type { PieceLook, RGB, Vec2 } from '../model/types';
import { getPaperType } from '../model/papers';
import { colouredThrough } from '../model/paperSides';
import { MASTER_LEVEL, childScale, ladderToResearch, nearestStop } from '../model/skill';
import { Rng, hashSeed } from '../util/random';
import {
  type GlyphBox,
  type LetterEnv,
  type PlacedGlyph,
  contrastRatio,
  copyShape,
  copyWarp,
  drawnByHand,
  ownCopy,
  luminance,
  mix,
  smallPieceGlue,
  paperThicknessMm,
  pieceFromRings,
  pieceFromMask,
  pieceLook,
  shade,
  silhouetteLook,
  silhouettePrint,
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
import { getSkeleton, pointAt, polylineLength, sampleStroke, smallCapsScale, CHILD_VARIANT, type Polyline, type SampleOpts, type SkelGlyph, type SkelVariant } from './skeleton';
import { makePunchFont } from './punch';

export interface SkelData {
  skel: SkelGlyph;
  sw: number;
  k: number;
  sb: number;
}

export interface SkelSpec {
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
  /** The ring over an Å is a ring, but for a small child (a torn or pinked one that small falls to bits). */
  ring?: true;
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
export function fillToPainted(f: Vec2[], sw: number, width: number): Vec2[] {
  const sx = (width + sw) / Math.max(1e-6, width);
  return f.map(([x, y]) => [x * sx - sw / 2, -sw / 2 + y * (1 + sw)] as Vec2);
}

/** How far a slanting stroke's flat foot (blockStroke `flat`) reaches past the round end of the same stroke, to its left and right. */
function footReach(pts: readonly Vec2[], end: 0 | 1, hw: number): { p: Vec2; left: number; right: number } | null {
  const p = end ? pts[pts.length - 1] : pts[0];
  const q = end ? pts[pts.length - 2] : pts[1];
  const d = dir(q, p);
  if (Math.abs(d[1]) < 0.5 || Math.abs(d[0]) < 0.02 || Math.abs(p[1] - (d[1] < 0 ? 0 : 1)) > 0.05) return null;
  const shift = (hw * d[0]) / Math.abs(d[1]), half = hw / Math.abs(d[1]);
  return { p, left: Math.max(0, half - shift - hw), right: Math.max(0, half + shift - hw) };
}

export function skelGlyphFn(spec: SkelSpec) {
  const xs = spec.xScale ?? 1;
  return (ch: string, flat = 0): GlyphBox | null => {
    const skel = getSkeleton(ch, spec.sw, spec.variant, spec.ring);
    if (!skel) return null;
    const pts: Vec2[] = [];
    // how far flat feet stand out on both sides: the letter needs that much more room
    let left = 0, right = 0;
    for (const st of skel.strokes) {
      const pl = sampleStroke(st, { arcStepDeg: 10 });
      pts.push(...densify(pl, 0.05));
      if (!(flat > 0) || pl.closed || pl.pts.length < 2) continue;
      const wide = pl.pts.map(([x, y]): Vec2 => [x * xs, y]);
      for (const end of [0, 1] as const) {
        const f = footReach(wide, end, spec.sw / 2);
        if (!f) continue;
        const a = f.p[0] - flat * f.left, b = f.p[0] + flat * f.right;
        pts.push([a / xs, f.p[1]], [b / xs, f.p[1]]);
        left = Math.max(left, -a);
        right = Math.max(right, b - skel.width * xs);
      }
    }
    const d: SkelData = { skel, sw: spec.sw, k: 1 / (1 + spec.sw), sb: spec.sb + left };
    const m = skelMat(d);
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
      advance: (skel.width * xs + spec.sw + 2 * spec.sb + left + right) * d.k,
      ink: { x0, y0, x1, y1 },
      data: d,
      profile: profileFromPoints(g, r),
    };
  };
}

/** How far letters are drawn the way a small child does it: 1 at Daycare, 0 from Kindergarten up. */
const childDrawn = (env: LetterEnv): number => (env.ctx ? childScale(pieceLook(env).cut.skill) : 0);

/** Whether this hand draws the letter as a small child does: between Daycare and Kindergarten one after the other gets its way in. */
export const drawnShut = (ch: string, env: LetterEnv): boolean => hashSeed(1, 'way-in', ch) / 2 ** 32 < childDrawn(env);

/** The font as this hand draws it (CHILD_VARIANT). */
export function drawnSpec(spec: SkelSpec, ch: string, env: LetterEnv): SkelSpec {
  const child = spec.variant && CHILD_VARIANT[spec.variant];
  return child && drawnShut(ch, env) ? { ...spec, variant: child, ring: undefined } : spec;
}

/** The glyph function of a font whose strokes end square at every level. */
const plainGlyph = (spec: SkelSpec) => (ch: string, env: LetterEnv): GlyphBox | null => skelGlyphFn(drawnSpec(spec, ch, env))(ch);

/** Caps as tall as this are drawn with the font's full stroke; the smallest ones, SMALL_CAP_MM, with this share of it. */
const FULL_CAP_MM = 9, SMALL_CAP_MM = 5, SMALL_STROKE = 0.76;
/** Lower case is drawn as small caps: with the stroke of the big ones a hole in them is a dot. */
const LOWER_STROKE = 0.8;

/** The stroke of a letter next to the font's own: small letters are drawn lighter, or nobody gets the scissors into their holes. */
export function strokeShare(ch: string, capMm: number): number {
  const t = Math.max(0, Math.min(1, (capMm - SMALL_CAP_MM) / (FULL_CAP_MM - SMALL_CAP_MM)));
  return (smallCapsScale(ch) < 1 ? LOWER_STROKE : 1) * (SMALL_STROKE + (1 - SMALL_STROKE) * t);
}

/** The glyph function of a font that is cut out: skelGlyphFn with the stroke of strokeShare. */
const cutGlyph = (spec: SkelSpec) => (ch: string, env: LetterEnv, flat = 0): GlyphBox | null => {
  const share = strokeShare(ch, env.capPx / env.pxPerMm);
  // (a small child draws them all as fat as it likes)
  return skelGlyphFn({ ...drawnSpec(spec, ch, env), sw: spec.sw * (1 - (1 - share) * (1 - childDrawn(env))) })(ch, flat);
};

/** Per-letter skeleton transform: horizontal stretch + smooth hand-drawn distortion field, then the copy's own differences (g.own). */
export function distorter(spec: SkelSpec, g: PlacedGlyph, ampMul = 1): (p: Vec2) => Vec2 {
  const a = spec.distort * ampMul;
  const xs = spec.xScale ?? 1;
  const f = spec.distortFreq, seed = g.seed;
  const drawn = (p: Vec2): Vec2 => (a <= 0 ? [p[0] * xs, p[1]] : [p[0] * xs + a * noise2(p[0] * f, p[1] * f, seed), p[1] + a * noise2(p[0] * f + 17.3, p[1] * f - 4.1, seed + 911)]);
  const own = copyWarp(g.own, [((g.box.data as SkelData).skel.width * xs) / 2, 0.5]);
  return (p) => own(drawn(p));
}

/** The font with each copy of a skeleton letter cut in its own stroke weight (CopyShape.stroke). */
export function withOwnStroke(f: FontImpl): FontImpl {
  return {
    ...f,
    glyph(ch, env, seed, info) {
      const b = f.glyph(ch, env, seed, info);
      const own = b && isSkelBox(b) ? ownCopy(env) : 0;
      return b && own > 0 ? { ...b, data: { ...(b.data as SkelData), sw: (b.data as SkelData).sw * copyShape(seed, own).stroke } } : b;
    },
  };
}

const isSkelBox = (b: GlyphBox): boolean => !!b.data && typeof b.data === 'object' && 'skel' in (b.data as object);

/** Matrix skeleton -> layer px for a placed glyph. */
export function placeMat(g: PlacedGlyph): Mat {
  return matMul(g.mat, skelMat(g.box.data as SkelData));
}

export function mapRing(m: Mat, r: Ring): Ring {
  return r.map((p) => applyMat(m, p));
}

export function scaleOf(m: Mat): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

/** Circle with a vertex count suited to its size in px. */
export function circlePx(c: Vec2, r: number, pxScale: number): Ring {
  const rp = r * pxScale;
  return circleRing(c[0], c[1], r, Math.max(10, Math.min(96, Math.ceil(Math.sqrt(rp) * 7))));
}

export function dir(a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1e-9;
  return [dx / l, dy / l];
}

/** Left normal in y-down screen space. */
export function leftN(d: Vec2): Vec2 {
  return [d[1], -d[0]];
}

export function add(a: Vec2, b: Vec2, s = 1): Vec2 {
  return [a[0] + b[0] * s, a[1] + b[1] * s];
}

// ---------------------------------------------------------------------------------------------
// Block letters (snip-block / pinked-block)
// ---------------------------------------------------------------------------------------------

/**
 * Whether `p` (the end of stroke `own`) lies on another stroke of the letter: the leg of an R, the arms of a K.
 */
export function onOtherStroke(strokes: readonly Polyline[], own: number, p: Vec2): boolean {
  return strokes.some((s, k) => {
    if (k === own) return false;
    const n = s.pts.length;
    for (let i = 0; i < (s.closed ? n : n - 1); i++) {
      const a = s.pts[i], b = s.pts[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 0.06) return true;
    }
    return false;
  });
}

/**
 * `flat` 0..1, for slanting strokes: at 1 one that ends on the cap line or the base line runs on until the line itself cuts it
 * off (clipBand), so its foot is one straight edge, and one that starts on another stroke (`joined`) does not stick out on that
 * stroke's far side. At 0 every end is trimmed square across the stroke, half a stroke past its point.
 */
export function blockStroke(pts: Vec2[], closed: boolean, hw: number, miterLimit: number, flat = 0, joined?: (p: Vec2) => boolean): Ring[] {
  const out: Ring[] = [];
  const n = pts.length;
  if (n < 2) return out;
  const end = (p: Vec2, d: Vec2): number => {
    if (!(flat > 0) || Math.abs(d[1]) < 0.5) return hw;
    const onLine = d[1] < 0 ? Math.abs(p[1]) < 0.05 : Math.abs(p[1] - 1) < 0.05;
    if (onLine) return hw + flat * ((hw * (1 + Math.abs(d[0]))) / Math.abs(d[1]) - hw);
    return Math.abs(d[0]) > 0.2 && joined?.(p) ? hw * (1 - flat) : hw;
  };
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const d = dir(a, b);
    const e0 = !closed && i === 0 ? end(a, [-d[0], -d[1]]) : 0;
    const e1 = !closed && i === segs - 1 ? end(b, d) : 0;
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

export function clipBand(r: Ring, y0: number, y1: number): Ring {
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

/** Below this cap height (mm) pinked letters use thinner strokes so their counters stay open. */
const PINKED_SMALL_CAP_MM = 8.5;

function ringPerimeter(r: Ring): number {
  let L = 0;
  for (let i = 0; i < r.length; i++) L += Math.hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]);
  return L;
}

/** Whether this hand draws the curves of a block letter round. Children cut them in straight lines: at Daycare and Kindergarten an O has eight sides. */
const drawnRound = (env: LetterEnv): boolean => {
  const level = env.ctx ? nearestStop(pieceLook(env).cut.skill).id : 'weekend';
  return level !== 'daycare' && level !== 'kindergarten';
};

function makeBlockFont(id: string, spec: SkelSpec, pinked = false): FontImpl {
  const bigGlyph = cutGlyph(spec);
  // fat strokes plus the teeth eating in from both sides close the counters of small pinked
  // letters (R, A, B at 6-8 mm): a crafter cutting that small draws the letters lighter
  const smallGlyph = (ch: string, env: LetterEnv, flat: number) => skelGlyphFn({ ...drawnSpec(spec, ch, env), sw: spec.sw * 0.72 })(ch, flat);
  const glyph = (ch: string, env: LetterEnv) => (pinked && ((smallCapsScale(ch) < 1 && childDrawn(env) < 0.5) || env.capPx / env.pxPerMm < PINKED_SMALL_CAP_MM) ? smallGlyph : bigGlyph)(ch, env, 1 - drawnByHand(env));
  const polysFor = (g: PlacedGlyph, env: LetterEnv): Ring[] => {
    const d = g.box.data as SkelData;
    const hw = d.sw / 2;
    const hand = drawnByHand(env);
    const dist = distorter(spec, g, hand);
    const rng = new Rng(hashSeed(g.seed, 'blk'));
    const out: Ring[] = [];
    const curve: SampleOpts = !pinked && drawnRound(env) ? { arcStepDeg: 5, even: true } : { arcStepDeg: 45, coarse: true, phaseDeg: 22.5, tangent: 1 - hand };
    const drawn = d.skel.strokes.map((st) => sampleStroke(st, curve));
    for (const [k, pl] of drawn.entries()) {
      const inBand = pl.pts.every(([, y]) => y >= -0.02 && y <= 1.02);
      const pts = pl.pts.map(dist);
      for (const r of blockStroke(pts, pl.closed, (d.skel.strokes[k].sw ?? d.sw) / 2, 2.4, inBand ? 1 - hand : 0, (p) => onOtherStroke(drawn, k, p))) {
        const c = inBand ? clipBand(r, -hw, 1 + hw) : r;
        if (c.length >= 3) out.push(orientCW(c));
      }
    }
    for (const p of d.skel.dots) {
      const s = hw * 1.15;
      const a = rng.range(-0.12, 0.12) * hand;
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
    apart: true,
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
          const u = unionMask(polysFor(g, env));
          if (!u) continue;
          const outline = traceMask(u.mask, 127.5, 0.3).map((r) => r.map(([x, y]) => [x + u.ox, y + u.oy] as Vec2));
          // (sub-pixel strokes of tiny letters in a quick low-res build trace to nothing)
          if (!outline.length) continue;
          // real pinking shears have a fixed tooth size, so small letters get relatively big
          // teeth; below ~12 mm the crafter reaches for the mini (1 mm) pinking scissors
          const P = Math.min(4.5 * env.pxPerMm, Math.max(1.1 * env.pxPerMm, 0.13 * g.capPx));
          const rng = new Rng(hashSeed(g.cutSeed, 'pink'));
          const outerSign = Math.sign(signedArea(outline.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a))));
          const zig = outline.map((r) => {
            if (Math.sign(signedArea(r)) === outerSign) return pinkRing(r, P, P * 0.38, rng);
            // counters: the teeth must not close them - smaller, shallower teeth in small
            // counters, a plain cut in tiny ones
            const inr = (2 * Math.abs(signedArea(r))) / Math.max(1e-6, ringPerimeter(r));
            if (inr < 0.35 * env.pxPerMm) return r;
            const Ph = Math.min(P, Math.max(0.6 * env.pxPerMm, inr * 1.6));
            return pinkRing(r, Ph, Math.min(Ph * 0.38, inr * 0.32), rng);
          });
          const z = unionMask(zig);
          if (!z) continue;
          const p = pieceFromMask(`g${g.index}`, z.mask, z.ox, z.oy, fill, look, { seed: g.cutSeed, marginMm: 0 });
          if (p) out.push(p);
          continue;
        }
        const p = unionPiece(`g${g.index}`, polysFor(g, env), fill, look, g.cutSeed);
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
  const glyph = (ch: string, env: LetterEnv) => cutGlyph(spec)(ch, env);
  const polysFor = (g: PlacedGlyph): Ring[] => {
    const d = g.box.data as SkelData;
    const hw = d.sw / 2;
    const dist = distorter(spec, g);
    const M = placeMat(g);
    const px = scaleOf(M);
    const out: Ring[] = [];
    d.skel.strokes.forEach((st, si) => {
      const pl = sampleStroke(st, { arcStepDeg: 7 });
      const dpl: Polyline = { pts: pl.pts.map(dist), closed: pl.closed };
      out.push(...wobblyStroke(dpl, (st.sw ?? d.sw) / 2, hashSeed(g.seed, 'w', si), px, (st.sw ?? d.sw) * 0.11));
    });
    d.skel.dots.forEach((p, i) => out.push(wobblyBlob(circleRing(...dist(p), hw * 1.25, 28), hashSeed(g.seed, 'dot', i), hw * 0.12)));
    d.skel.fills.forEach((f, i) => out.push(wobblyBlob(fillToPainted(f, d.sw, d.skel.width).map(dist), hashSeed(g.seed, 'fill', i), hw * 0.18)));
    return out.map((r) => mapRing(M, r));
  };
  return {
    id: 'kinder-wobble',
    apart: true,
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
  const dist = distorter(spec, g);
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
  // silhouette print: strips torn from plain paper of the letter colour (a photo print on the
  // style's black paper turned every strip black)
  if (silhouettePrint(env)) return silhouetteLook(env, look);
  const lo = env.layer.look.paper ?? {};
  const paper = { ...look.paper };
  if (lo.type === undefined && paper.type === 'construction') paper.type = 'matte-photo';
  if (lo.printMode === undefined) paper.printMode = getPaperType(paper.type).dyedThrough ? 'none' : 'photo';
  return { ...look, paper };
}

/**
 * Strips narrower than this (mm) are torn by the font itself: the torn cut tool works at a
 * fixed millimetre scale (rounding, pulls, wander) that rounds the square ends of narrower
 * strips into pills. Wider strips (letters over ~27 mm) use the torn tool.
 */
const MINI_TEAR_STRIP_MM = 6.5;

/** Real width (mm) of a strip of a skeleton font: stroke width sw in skeleton units scaled by k. */
function skelStrokeMm(spec: SkelSpec, env: LetterEnv): number {
  return (spec.sw / (1 + spec.sw)) * (env.capPx / env.pxPerMm);
}

/**
 * Small-scale hand tear of a strip (layer px): the outline resampled every ~0.25 mm and pushed
 * in/out by two octaves of noise along its length. Returns the paper outline and, inside it,
 * the edge of the printed colour: the gap between the two is the white core exposed where the
 * tear ran at a slant, wide in places and nearly nothing in others, like real torn print.
 * `skill` is the RESEARCH index (ladderToResearch of look.cut.skill).
 */
function miniTear(ring: Ring, pxPerMm: number, skill: Research, seed: number, stripMm: number): { outer: Ring; inner: Ring } | null {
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
    apart: true,
    spaceWidth: 0.45,
    opticalGap: 0.12,
    jitter: { rot: 0.8, min: 0.1 },
    glyph: plainGlyph(spec),
    defaultBacking: 'none',
    letterPolys: (g) => tornStrips(g, spec).map((s) => s.ring),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const stripMm = skelStrokeMm(spec, env);
      const look = smallPieceGlue(tornLook(env), stripMm);
      const th = paperThicknessMm(look);
      // small letters: the font tears the strips itself and a knife follows that edge exactly (the best real hand,
      // Master paper artist on the ladder = research 1)
      const mini = look.cut.tool === 'torn' && stripMm < MINI_TEAR_STRIP_MM;
      const miniLook: PieceLook = mini ? { ...look, cut: { ...look.cut, tool: 'knife', skill: MASTER_LEVEL, roughness: 0 } } : look;
      // look.cut.skill is a LADDER value; miniTear's wobble is calibrated on the research index
      const tearSkill = ladderToResearch(look.cut.skill);
      const rimColor = getPaperType(look.paper.type).dyedThrough ? null : '#f8f6f0';
      for (const g of glyphs) {
        tornStrips(g, spec).forEach((s, i) => {
          const seed = hashSeed(g.cutSeed, i);
          if (mini) {
            const t = miniTear(s.ring, env.pxPerMm, tearSkill, seed, stripMm);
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

/** Turns of at least this much (radians, ~49 degrees) are folded; gentler bends are cut. */
const RIBBON_FOLD_MIN = 0.85;

/**
 * The pieces of one paper strip laid along a centre polyline. At a turn of RIBBON_FOLD_MIN or
 * more the strip is folded flat: the fold line runs through the vertex in direction
 * (d_in + d_out), both neighbours end on it, and the strip shows its other side from there on.
 * Gentler bends can't be folded (the flap would be a long sliver): the crafter cuts the strip
 * to that bend instead, so the run between two folds is ONE piece with mitred bends. Returns
 * the runs in path order, each with the fold edges it ends on (for crease shading).
 */
function ribbonSegments(pts: Vec2[], closed: boolean, hw: number, endExt: number): { ring: Ring; folds: [Vec2, Vec2][] }[] {
  const n = pts.length;
  if (n < 2) return [];
  const turns = pts.map((_, i) => turnAt(pts, i, closed));
  const isFold = turns.map((t, i) => (closed || (i > 0 && i < n - 1)) && t >= RIBBON_FOLD_MIN);
  // a closed strip needs at least one join: fold where it turns most
  if (closed && !isFold.some(Boolean)) isFold[turns.indexOf(Math.max(...turns))] = true;
  const foldDir = (i: number): Vec2 => {
    const d1 = dir(pts[(i - 1 + n) % n], pts[i]);
    const d2 = dir(pts[i], pts[(i + 1) % n]);
    const s: Vec2 = [d1[0] + d2[0], d1[1] + d2[1]];
    const l = Math.hypot(s[0], s[1]);
    if (l < 1e-3) return leftN(d1);
    return [s[0] / l, s[1] / l];
  };
  // runs of vertex indices from fold to fold (or open end)
  const runs: number[][] = [];
  if (closed) {
    const f0 = isFold.indexOf(true);
    let cur = [f0];
    for (let k = 1; k <= n; k++) {
      const i = (f0 + k) % n;
      cur.push(i);
      if (isFold[i]) {
        runs.push(cur);
        cur = [i];
      }
    }
  } else {
    let cur = [0];
    for (let i = 1; i < n; i++) {
      cur.push(i);
      if (isFold[i] || i === n - 1) {
        runs.push(cur);
        cur = [i];
      }
    }
  }
  const out: { ring: Ring; folds: [Vec2, Vec2][] }[] = [];
  for (const run of runs) {
    const m = run.length;
    const P = run.map((i) => pts[i]);
    const left: Vec2[] = [];
    const right: Vec2[] = [];
    const folds: [Vec2, Vec2][] = [];
    // end of the run at vertex index k (0 = start, m - 1 = end) on a fold line or a square end
    const endAt = (k: number): [Vec2, Vec2] => {
      const atStart = k === 0;
      const a = atStart ? P[0] : P[m - 2];
      const b = atStart ? P[1] : P[m - 1];
      const d = dir(a, b);
      const nn = leftN(d);
      const V = atStart ? a : b;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const vi = run[k];
      const folded = isFold[vi];
      // square end (open end, or a fold too sharp to fold neatly: trimmed square past the corner)
      const sq = add(V, d, (atStart ? -1 : 1) * (folded ? hw : endExt));
      const square: [Vec2, Vec2] = [add(sq, nn, hw), add(sq, nn, -hw)];
      if (!folded) return square;
      const fd = foldDir(vi);
      const XL = lineIntersection(add(a, nn, hw), d, V, fd);
      const XR = lineIntersection(add(a, nn, -hw), d, V, fd);
      const lim = Math.min(hw * 1.9, len * 0.7);
      const ok = (X: Vec2 | null) => X && Math.abs((X[0] - V[0]) * d[0] + (X[1] - V[1]) * d[1]) <= lim;
      const e: [Vec2, Vec2] = ok(XL) && ok(XR) ? [XL!, XR!] : square;
      folds.push(e);
      return e;
    };
    const [sL, sR] = endAt(0);
    left.push(sL);
    right.push(sR);
    // mitred bends inside the run
    for (let k = 1; k < m - 1; k++) {
      const d1 = dir(P[k - 1], P[k]);
      const d2 = dir(P[k], P[k + 1]);
      const n1 = leftN(d1);
      const n2 = leftN(d2);
      const dn = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      const mv: Vec2 = dn < 1e-3 ? n1 : [((n1[0] + n2[0]) / dn) * hw, ((n1[1] + n2[1]) / dn) * hw];
      left.push(add(P[k], mv));
      right.push(add(P[k], mv, -1));
    }
    const [eL, eR] = endAt(m - 1);
    left.push(eL);
    right.push(eR);
    out.push({ ring: orientCW([...left, ...right.reverse()]), folds });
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

function ribbonParts(g: PlacedGlyph, spec: SkelSpec, env: LetterEnv): RibbonPart[] {
  const d = g.box.data as SkelData;
  const hw = d.sw / 2;
  const dist = distorter(spec, g, drawnByHand(env));
  const out: RibbonPart[] = [];
  for (const st of d.skel.strokes) {
    const pl = sampleStroke(st, { arcStepDeg: 60, even: true });
    const pts = enforceMinSegments(dropShallowTurns(pl.pts.map(dist), pl.closed, 0.22), pl.closed, hw * 2.05);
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
 * Back of the strip: that of its paper (model/paperSides.ts). One colour all through: the same again. Foil and the like are coloured on one
 * side and near-white on the other (a hint of the dye bleeds through). backingColor overrides it.
 */
const RIBBON_PALE_CARD = 0.45, RIBBON_BACK_CONTRAST = 1.6;

function ribbonBackColor(front: RGB, env: LetterEnv): RGB {
  if (env.layer.backingColor) return env.layer.backingColor;
  if (colouredThrough(getPaperType(pieceLook(env).paper.type), false)) return front;
  // on a pale card a nearly white back cannot be seen, and with half its strips gone the word cannot be read:
  // there the dye has gone further through, until the strip stands out from the card
  const card = env.ctx?.project?.background?.color;
  let pale = 0.84;
  while (card && luminance(card) > RIBBON_PALE_CARD && pale > 0.3 && contrastRatio(mix(front, '#f6f1e5', pale), card) < RIBBON_BACK_CONTRAST) pale -= 0.04;
  return mix(front, '#f6f1e5', pale);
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
    apart: true,
    spaceWidth: 0.45,
    opticalGap: 0.12,
    glyph: plainGlyph(spec),
    defaultBacking: 'none',
    letterPolys: (g, env) => ribbonParts(g, spec, env).map((p) => p.ring),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const look = smallPieceGlue(pieceLook(env), skelStrokeMm(spec, env));
      const th = paperThicknessMm(look);
      for (const g of glyphs) {
        const back = ribbonBackColor(g.color, env);
        const band = g.capPx * 0.17;
        ribbonParts(g, spec, env).forEach((part, i) => {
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

function origamiFacets(g: PlacedGlyph, spec: SkelSpec, env: LetterEnv): Facet[] {
  const d = g.box.data as SkelData;
  const hw = d.sw / 2;
  const dist = distorter(spec, g, drawnByHand(env));
  const out: Facet[] = [];
  for (const st of d.skel.strokes) {
    const pl = sampleStroke(st, { arcStepDeg: 45, coarse: true, phaseDeg: 22.5 });
    const inBand = pl.pts.every(([, y]) => y >= -0.02 && y <= 1.02);
    const pts = dropShallowTurns(pl.pts.map(dist), pl.closed, 0.1);
    for (const f of facetsForPolyline(pts, pl.closed, (st.sw ?? d.sw) / 2, 2.6)) {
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
    apart: true,
    spaceWidth: 0.45,
    opticalGap: 0.1,
    glyph: (ch, env) => cutGlyph(spec)(ch, env),
    defaultBacking: 'none',
    letterPolys: (g, env) => origamiFacets(g, spec, env).map((f) => f.ring),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      // folded strips are narrow: foam pads would stick out from under them
      const look = smallPieceGlue(pieceLook(env), (spec.sw / (1 + spec.sw)) * (env.capPx / env.pxPerMm));
      for (const g of glyphs) {
        const facets = origamiFacets(g, spec, env);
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
        const p = pieceFromMask(`g${g.index}`, u.mask, ox, oy, fill, look, { seed: g.cutSeed, marginMm: 0 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------

export const SNIP_SPEC: SkelSpec = { sw: 0.34, sb: 0.07, distort: 0.018, distortFreq: 2.2, xScale: 1.1, variant: 'block', ring: true };
export const PINKED_SPEC: SkelSpec = { sw: 0.36, sb: 0.1, distort: 0.012, distortFreq: 2.2, xScale: 1.2, variant: 'block' };
export const TORN_SPEC: SkelSpec = { sw: 0.31, sb: 0.09, distort: 0.012, distortFreq: 2, xScale: 1.14, variant: 'block' };
export const KINDER_SPEC: SkelSpec = { sw: 0.28, sb: 0.07, distort: 0.075, distortFreq: 1.5, variant: 'round', ring: true };
export const RIBBON_SPEC: SkelSpec = { sw: 0.24, sb: 0.08, distort: 0.008, distortFreq: 2, variant: 'ribbon' };
export const ORIGAMI_SPEC: SkelSpec = { sw: 0.3, sb: 0.07, distort: 0.006, distortFreq: 2, variant: 'round', ring: true };

export const PAPER_FONTS: FontImpl[] = [
  withOwnStroke(makeBlockFont('snip-block', SNIP_SPEC)),
  withOwnStroke(makeBlockFont('pinked-block', PINKED_SPEC, true)),
  withOwnStroke(makeTornFont(TORN_SPEC)),
  withOwnStroke(makeKinderFont(KINDER_SPEC)),
  withOwnStroke(makeRibbonFont(RIBBON_SPEC)),
  makePunchFont(),
  withOwnStroke(makeOrigamiFont(ORIGAMI_SPEC)),
];
