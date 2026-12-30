/**
 * CPU helpers for tape realism, wired into the tape pass (gluePass drawSeam / drawTape): overlap seam via SEAM_FS, long-edge fray
 * via the tape shader's existing long-edge texture (paperFrayEdges).
 *  - tapeOverlap: where two laid strips cross (convex clip of two rotated rectangles) and how much darker the doubled film is.
 *  - tapeLongFray: per-x fray length (mm) along a paper tape's long edge (masking, washi), scaled by the hand's tear.
 * Both are exactly empty / zero at God-like (hand.clean), so no output changes there. Deterministic from seeds.
 */
import type { TapeKind } from '../model/types';
import { Rng, hashSeed } from '../util/random';
import type { TapeHand } from './tapeSkill';
import { LONG_EDGE_N, type LongEdge, type TapeLongEdges } from './tapeLook';

type P = [number, number];

export interface StripFrame {
  /** Centre (mm, card frame), angle (rad), full length and width (mm). */
  cx: number;
  cy: number;
  angle: number;
  lengthMm: number;
  widthMm: number;
}

const corners = (s: StripFrame): P[] => {
  const c = Math.cos(s.angle), n = Math.sin(s.angle), hl = s.lengthMm / 2, hw = s.widthMm / 2;
  return ([[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]] as P[]).map(([x, y]) => [s.cx + x * c - y * n, s.cy + x * n + y * c] as P);
};

/** Sutherland-Hodgman clip of convex `subject` by convex counter-clockwise `clip`. */
function clipConvex(subject: P[], clip: P[]): P[] {
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const side = (p: P) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const inp = out;
    out = [];
    for (let j = 0; j < inp.length; j++) {
      const p = inp[j], q = inp[(j + 1) % inp.length];
      const sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return out;
}

const area = (poly: P[]): number => {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/** How much darker doubled film is, per kind (fraction of light lost in the overlap; 0 = invisible seam). */
export const SEAM_DARKEN: Record<TapeKind, number> = { clear: 0.07, masking: 0.1, washi: 0.08, duct: 0.03, electrical: 0.02, glitter: 0.02 };

export interface TapeOverlap {
  /** The overlap polygon (mm, card frame); empty when the strips do not cross. */
  polygon: P[];
  areaMm2: number;
  /** Fraction of light lost in it (0 when no overlap). */
  darken: number;
}

/** Where strip `top` lies over strip `under`. A clumsy hand leaves a slightly stronger seam (trapped air, double pressure). */
export function tapeOverlap(top: StripFrame, under: StripFrame, kind: TapeKind, hand: Pick<TapeHand, 'skill'>): TapeOverlap {
  const polygon = clipConvex(corners(top), corners(under));
  const a = polygon.length >= 3 ? area(polygon) : 0;
  if (a < 1e-6) return { polygon: [], areaMm2: 0, darken: 0 };
  return { polygon, areaMm2: a, darken: SEAM_DARKEN[kind] * (1 + 0.5 * (1 - hand.skill)) };
}

/**
 * Fray along one long edge of a paper tape: n samples over x in [-len/2, len/2], each the length (mm) of a fibre standing
 * out past the edge (0 = none). Only masking and washi fray; length follows hand.tear (0 at God-like); other kinds are all zero.
 */
export function tapeLongFray(kind: TapeKind, lengthMm: number, seed: number, hand: Pick<TapeHand, 'tear'>, n = 512): Float32Array {
  const out = new Float32Array(n);
  if (hand.tear <= 0 || (kind !== 'masking' && kind !== 'washi')) return out;
  const r = new Rng(hashSeed(seed, 'tape-long-fray', kind));
  const maxL = (kind === 'washi' ? 0.5 : 0.3) * Math.min(1, hand.tear / 2.4 + 0.25);
  const prob = (kind === 'washi' ? 0.1 : 0.14) * Math.min(1.5, hand.tear);
  void lengthMm; // samples span the whole edge; the length only matters to the reader mapping x to a sample
  for (let i = 0; i < n; i++) {
    const hit = r.chance(prob), len = Math.pow(r.float(), 2) * maxL;
    if (hit) out[i] = len;
  }
  return out;
}

/**
 * The under strip's rectangle in the TOP strip's own frame (centre origin, x along its length), for the seam shader:
 * (dx, dy) = its centre, (cos, sin) = its rotation relative to the top strip, half extents (mm).
 */
export function seamInTopFrame(top: StripFrame, under: StripFrame): { dx: number; dy: number; cos: number; sin: number; hl: number; hw: number } {
  const c = Math.cos(top.angle), s = Math.sin(top.angle);
  const rx = under.cx - top.cx, ry = under.cy - top.cy;
  const rel = under.angle - top.angle;
  return { dx: rx * c + ry * s, dy: -rx * s + ry * c, cos: Math.cos(rel), sin: Math.sin(rel), hl: under.lengthMm / 2, hw: under.widthMm / 2 };
}

/**
 * The frayed long edges of a masking or washi strip as the tape pass's long-edge samples (the duct rip's texture and uniforms,
 * tapeLook.TapeLongEdges): off = -fray (a NEGATIVE inward offset: the paper stands out past the edge by the fibre length), fib = 0.
 * Null for other kinds and when the hand tears nothing (God-like). Each edge has its own seed.
 */
export function paperFrayEdges(kind: TapeKind, lengthMm: number, seed: number, tear: number): TapeLongEdges | null {
  if (tear <= 0 || (kind !== 'masking' && kind !== 'washi')) return null;
  const mk = (side: number): LongEdge => {
    const f = tapeLongFray(kind, lengthMm, seed + 101 * (side + 1), { tear }, LONG_EDGE_N);
    const off = new Float32Array(f.length);
    for (let i = 0; i < f.length; i++) off[i] = -f[i];
    return { off, fib: new Float32Array(f.length) };
  };
  return { n: LONG_EDGE_N, lengthMm, edges: [mk(0), mk(1)] };
}

