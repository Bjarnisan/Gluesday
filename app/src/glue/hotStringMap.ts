/**
 * Long hot-glue strings ("angel hair"), owner decision hot-glue-strings (GLU-123): "Longer strings", and "hot glue is also
 * skill level dependent and it's very easy to end up with very long strings that are annoying to deal with if not very good".
 *
 * A string is the thin thread a glue gun pulls out when it is lifted away: 20 to 150 mm in real life, so it lies far beyond the
 * piece's own glue field (which is only a few mm to ~22 mm past the cut). The strings of a piece are therefore NOT stamped into
 * the piece field: they are their own small map, sized to the strings, drawn by glue/gluePass.ts right after the piece (the
 * overlay slot), unclipped by the piece rectangle (only the card scissor cuts them).
 *
 * Everything is derived, nothing is stored: the paths are a pure function of (piece seed, glue mess, piece outline, the piece's
 * cut skill `look.cut.skill`, which already follows the card default skill). So undo, redo, save and reopen reproduce them, the
 * strings move, turn and scale with the piece, and export draws the same. HOT_STRING_VERSION is the seam: a changed generator
 * bumps it and gets a new hash.
 *
 * The hand (the skill table): a Daycare or Kindergarten hand leaves many very long, tangled threads (the strings loop and cross);
 * a Weekend crafter some of middling length; a Master paper artist a few short ones, pulled off cleanly; God-like none at all
 * (the count carries beyondHumanScale, exactly 0 there). Table values are design values, NOT calibrated from photos: no real
 * photo of hot-glue strings was available to measure from.
 *
 * Pure and DOM-free (safe in a worker).
 */
import type { BuiltPiece } from '../build/types';
import { beyondHumanScale } from '../model/skill';
import { Rng, hashSeed } from '../util/random';
import { GlueField } from './field';
import { countOf, messCountScale } from './painters';
import { pointInRings } from './overlay';
import type { OverlayMap } from './overlay';
import { HOT_HEIGHT_MM, hotEncodeD } from './hotGlueCodec';
import { piecesThreads } from './strings/pieces';
import { dropHigh } from './strings/roots';
import type { Thread } from './strings/thread';

/** Version seam of the string generator (part of the seed). */
export const HOT_STRING_VERSION = 2;

/** Ladder values of the table knots (Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like). */
export const STRING_KNOTS = [0, 0.25, 0.5, 0.75, 1] as const;
/** Expected strings on a reference piece (~35 x 35 mm) at full mess (before beyondHumanScale; God-like repeats Master). */
export const STRINGS_PER_PIECE = [7, 5, 2.5, 0.7, 0.7] as const;
/** Shortest string (mm) at each level. */
export const STRING_LEN_LO_MM = [4, 3, 2.5, 2, 2] as const;
/** Longest string (mm) at each level (never above STRING_LEN_MAX_MM). */
export const STRING_LEN_HI_MM = [18, 14, 9, 5, 5] as const;
/** Curl: curvature (rad per mm) of the thread: high = it loops and tangles. */
export const STRING_CURL = [0.16, 0.11, 0.07, 0.035, 0.035] as const;
/** Chance that a string starts on an earlier string instead of at the piece edge (crossing, tangling). */
export const STRING_CROSS = [0.5, 0.4, 0.2, 0.05, 0.05] as const;
/** Strings top out at 40 mm (owner look check 21 Dec: the earlier 20-150 mm read over-long; typical now 6-10 mm at Daycare/Kindergarten). */
export const STRING_LEN_MAX_MM = 40;
/** Most strings one piece gets. */
export const STRING_MAX_COUNT = 14;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function lerpKnots(vals: readonly number[], s: number): number {
  const t = clamp01(s) * 4;
  const i = Math.min(3, Math.floor(t));
  return vals[i] + (vals[i + 1] - vals[i]) * (t - i);
}

export interface StringHand {
  /** The ladder value (0..1) this was made from. */
  skill: number;
  /** True at God-like: no strings at all. */
  none: boolean;
  /** Expected strings on a reference piece at full mess (exactly 0 at God-like). */
  count: number;
  lenLo: number;
  lenHi: number;
  curl: number;
  cross: number;
}

/** The hand at a ladder value: count is monotone (worse hands, more strings), lengths too, and the count is exactly 0 at God-like. */
export function stringHand(skill: number): StringHand {
  const s = clamp01(Number.isFinite(skill) ? skill : 0.5);
  const h = beyondHumanScale(s);
  return {
    skill: s,
    none: h === 0,
    count: lerpKnots(STRINGS_PER_PIECE, s) * h,
    lenLo: lerpKnots(STRING_LEN_LO_MM, s),
    lenHi: Math.min(STRING_LEN_MAX_MM, lerpKnots(STRING_LEN_HI_MM, s)),
    curl: lerpKnots(STRING_CURL, s),
    cross: lerpKnots(STRING_CROSS, s),
  };
}

export interface HotStringPath {
  /** Polyline, mm, in the piece rect's coordinates (origin = its top-left corner; may leave the rect). */
  pts: [number, number][];
  widthMm: number;
  /** Drawn out of the melt (strings/thread.ts): half as thick at each point, how it is bent by itself, mm, and how steeply it leaves the glue. */
  thread?: Omit<Thread, 'pts'>;
  /** It leaves a small drop on the card, half so wide, mm (strings/roots.ts); it is round its first point. */
  drop?: number;
}

/** How much of the mess slider the strings follow: none at 0, a share of the hand's count above. */
export const messShare = (mess: number): number => (mess > 0 ? 0.35 + 0.65 * clamp01(mess) : 0);

/**
 * The strings of one piece. `rings` are the cut outlines in mm (piece rect coordinates), `areaMm2` the piece area (small
 * pieces get fewer strings, as for the other discrete mess features).
 */
export function hotStringPaths(o: { seed: number; skill: number; mess: number; rings: [number, number][][]; areaMm2: number }): HotStringPath[] {
  const hand = stringHand(o.skill);
  if (hand.none) return [];
  const verts: { x: number; y: number; nx: number; ny: number }[] = [];
  for (const ring of o.rings) {
    const n = ring.length;
    if (n < 4) continue;
    for (let i = 0; i < n; i++) {
      const [x, y] = ring[i];
      const p0 = ring[(i - 2 + n) % n], p1 = ring[(i + 2) % n];
      const tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      let nx = -(p1[1] - p0[1]) / tl, ny = (p1[0] - p0[0]) / tl;
      if (pointInRings(o.rings, x + nx * 0.4, y + ny * 0.4)) {
        nx = -nx;
        ny = -ny;
      }
      verts.push({ x, y, nx, ny });
    }
  }
  if (!verts.length) return [];
  const rng = new Rng(hashSeed(o.seed, 'hot-strings', HOT_STRING_VERSION));
  const count = Math.min(STRING_MAX_COUNT, countOf(rng, hand.count * messShare(o.mess) * messCountScale(o.areaMm2)));
  const out: HotStringPath[] = [];
  const sigma = hand.curl * Math.sqrt(1 - 0.97 * 0.97);
  for (let i = 0; i < count; i++) {
    let x: number, y: number, ang: number;
    if (out.length && rng.chance(hand.cross)) {
      const p = out[rng.int(0, out.length - 1)].pts;
      const j = rng.int(Math.floor(p.length * 0.15), Math.max(Math.floor(p.length * 0.15), p.length - 2));
      const q = p[j], q2 = p[Math.min(p.length - 1, j + 1)];
      x = q[0];
      y = q[1];
      ang = Math.atan2(q2[1] - q[1], q2[0] - q[0]) + (rng.chance(0.5) ? 1 : -1) * rng.range(0.7, 1.4);
    } else {
      const v = verts[rng.int(0, verts.length - 1)];
      x = v.x;
      y = v.y;
      ang = Math.atan2(v.ny, v.nx) + rng.gauss() * 0.6;
    }
    // length: skewed short, a bad hand's tail is longer (see STRING_LEN_HI_MM)
    const len = hand.lenLo + (hand.lenHi - hand.lenLo) * Math.pow(rng.float(), 1.5);
    let curv = rng.gauss() * hand.curl * 0.5;
    const pts: [number, number][] = [[x, y]];
    for (let t = 0; t < len; t += 1) {
      curv = curv * 0.97 + rng.gauss() * sigma;
      ang += curv;
      x += Math.cos(ang);
      y += Math.sin(ang);
      pts.push([x, y]);
    }
    out.push({ pts, widthMm: rng.range(0.045, 0.09) });
  }
  return out;
}

/** Arc length (mm) of a polyline. */
export function pathLengthMm(pts: [number, number][]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
}

/** A string map: an overlay map plus where its top-left texel sits in the piece rect (piece texels). */
export interface StringMap extends OverlayMap {
  x0: number;
  y0: number;
}

/**
 * The strings of a piece as a small low-res glue map (A = the string distance code, hotGlueCodec.ts), sized to the strings and
 * placed by (x0, y0) in the piece rect's texels. Null when there are none (God-like, mess 0, tiny piece).
 */
export function buildStringMap(piece: BuiltPiece, pxPerMm: number): StringMap | null {
  const g = piece.look.glue;
  if (g.type !== 'hot-glue') return null;
  const rings = piece.rings.map((r) => r.map(([x, y]) => [(x - piece.x) / pxPerMm, (y - piece.y) / pxPerMm] as [number, number]));
  let area2 = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const { skill } = piece.look.cut; // a LADDER value, passed on: stringHand takes the ladder (beyondHumanScale)
  const { paths } = piecesThreads(piece, pxPerMm, () => hotStringPaths({ seed: piece.seed, skill, mess: g.mess, rings, areaMm2: Math.abs(area2) / 2 }));
  if (!paths.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) for (const [x, y] of p.pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const pad = 2;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const f = new GlueField({ width: Math.max(2, Math.ceil((x1 - x0) * pxPerMm)), height: Math.max(2, Math.ceil((y1 - y0) * pxPerMm)), pxPerMm, maxCells: 500_000 });
  f.setNoShape();
  // (a drop a drawn thread leaves on the card)
  for (const p of paths) {
    if (!p.drop) continue;
    const [cx, cy] = [p.pts[0][0] - x0, p.pts[0][1] - y0];
    for (let j = 0, k = 0; j < f.h; j++) for (let i = 0; i < f.w; i++, k++) {
      const far = Math.hypot((i + 0.5) * f.mm - cx, (j + 0.5) * f.mm - cy);
      if (far > p.drop + 1) continue;
      f.surf[k] = Math.max(f.surf[k], hotEncodeD(p.drop - far));
      f.height[k] = Math.max(f.height[k], dropHigh(p.drop, far) / HOT_HEIGHT_MM, 0);
    }
  }
  for (const p of paths) f.stamps.push({ kind: 'hotstring', pts: p.pts.map(([x, y]) => [x - x0, y - y0] as [number, number]), widthMm: p.widthMm, ...(p.thread ? { thread: p.thread } : {}) });
  return { data: f.toRGBALow(), w: f.w, h: f.h, cell: f.cell, x0: x0 * pxPerMm, y0: y0 * pxPerMm };
}
