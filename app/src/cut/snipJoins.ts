/**
 * What shows a hand in an edge cut with patterned scissors (CUT-238; pieces from drawV 10 on). The pattern is stamped on the blade,
 * so within one closure it is exact, and the blade is straight: a snip lies on a straight line, and a curve comes out as short
 * runs. Only where one snip meets the next does the hand show:
 *  - the pattern is seated in the last notch, or it is not (a tooth too wide, too narrow, doubled or a sliver);
 *  - a snip that missed starts a little deeper or shallower, and runs at its own angle back towards the line;
 *  - round a corner the pattern is cut across far more often than along a side.
 * The level decides how often and by how much; God-like does not miss at all and keeps the cut of decorative.ts as it was.
 * Lengths are mask px; the tables are by ladder level (Daycare 0, Kindergarten .25 ... God-like 1).
 */
import type { Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed } from '../util/random';
import type { ToolContext } from './context';
import { hashU01, roughFactor } from './scale';
import { featureWidthPx } from './strokes';

/** Share of joins along a side where the pattern is not seated in the last notch. */
const MISS = [0.9, 0.75, 0.45, 0.1, 0] as const;
/** How far a snip that missed starts off the line of the last one, mm (at the usual pattern size). */
const DEPTH_MM = [1.4, 1.1, 0.7, 0.4, 0] as const;
/** The most a straight snip may stand off the curve it follows, mm: a steadier hand takes shorter bites. */
const SAG_MM = [1.3, 1.1, 0.8, 0.55, 0] as const;

const at = (v: readonly number[], ladder: number): number => {
  const x = Math.min(1, Math.max(0, ladder)) * 4;
  const i = Math.min(3, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
};

export interface HandJoins {
  /** StrokeParams.snipShape: makes snip j straight and lays it where the hand put the blade. */
  snipShape: (j: number, pts: Vec2[], corner: boolean) => Vec2[];
  /** Pattern position (in periods) at the start of snip j; asked in the order of the snips, after snipShape of j. */
  phaseAt: (j: number, strokeLen: number, periodPx: number) => number;
}

/** The hand at one ring, or null: an older piece, or a hand that does not miss. */
export function handJoins(ring: Ring, ctx: ToolContext, tool: 'pinking' | 'deckle', bladeScale: number): HandJoins | null {
  const ladder = ctx.ladder ?? 0.5;
  if (!ctx.snipJoins || ladder >= 1) return null;
  const mm = ctx.pxPerMm;
  const fw = featureWidthPx(ring);
  const small = fw > 0 ? fw : Infinity;
  const miss = at(MISS, ladder);
  const depth = Math.min(at(DEPTH_MM, ladder) * roughFactor(ctx.rough) * bladeScale * mm, 0.07 * small);
  const sagMax = Math.min(at(SAG_MM, ladder) * bladeScale * mm, 0.05 * small);
  const seed = hashSeed(ctx.seed, 'joins', tool, ring.length);
  const u = (j: number, n: number) => hashU01(seed, 8 * j + n);
  const missed: boolean[] = [];
  const phase: number[] = [];
  const len: number[] = [];
  let off = 0; // how far off its line the last snip ended

  return {
    snipShape(j, pts, corner) {
      missed[j] = u(j, 0) < (corner ? Math.min(1, 2 * miss) : miss);
      const n = pts.length;
      if (n < 2) return pts;
      const a = pts[0], b = pts[n - 1];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const chord = Math.hypot(dx, dy);
      if (!(chord > 1e-6)) return pts;
      // (ring orientation: (t.y, -t.x) points away from the paper)
      const nx = dy / chord, ny = -dx / chord;
      let lo = 0, hi = 0;
      for (const q of pts) {
        const d = (q[0] - a[0]) * nx + (q[1] - a[1]) * ny;
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      }
      // the straight blade: the snip on its chord, moved halfway out to the curve; a deep curve keeps some of its bend
      const straight = hi - lo > 0 ? Math.min(1, (2 * sagMax) / (hi - lo)) : 1;
      const mid = (lo + hi) / 2;
      const jump = missed[j] ? (u(j, 1) < 0.5 ? -1 : 1) * depth * (0.4 + 0.6 * u(j, 2)) : 0;
      const start = Math.max(-depth, Math.min(depth, off + jump));
      const end = missed[j] ? (2 * u(j, 3) - 1) * 0.6 * depth : 0.4 * start;
      off = end;
      return pts.map((q) => {
        const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (chord * chord)));
        const d = (q[0] - a[0]) * nx + (q[1] - a[1]) * ny;
        const move = straight * (mid - d) + start + (end - start) * t;
        return [q[0] + nx * move, q[1] + ny * move] as Vec2;
      });
    },
    phaseAt(j, strokeLen, periodPx) {
      if (phase[j] === undefined) {
        // seated in the last notch the pattern just goes on; missed, it starts a good part of a tooth out, either way
        const slip = missed[j] ? (u(j, 4) < 0.5 ? -1 : 1) * (0.2 + 0.3 * u(j, 5)) : 0;
        phase[j] = j === 0 ? u(0, 6) : phase[j - 1] + len[j - 1] / periodPx + slip;
      }
      len[j] = strokeLen;
      return phase[j];
    },
  };
}
