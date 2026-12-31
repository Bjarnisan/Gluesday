/**
 * What shows a hand in an edge cut with patterned scissors (CUT-238; pieces from drawV 10 on). The pattern is stamped on the blade,
 * so within one closure it is exact, and the blade is straight: a snip lies on a straight line, and a curve comes out as short
 * runs. Only where one snip meets the next does the hand show (references/01-scissors-cuts NOTES, per-stroke phase reset):
 *  - the pattern is seated in the last notch, or it is not (a tooth too wide, too narrow, doubled or cut off);
 *  - a snip that missed starts a step off the last one and at its own angle, and the hand steers back towards the line, so a whole
 *    side stays about straight;
 *  - a corner cuts the pattern off, and the next side mostly begins at another part of it.
 * The level decides how often and by how much; God-like does not miss at all and keeps the cut of decorative.ts as it was.
 * From Weekend crafter up, what is left thinner than paper holds (a thorn, a sliver) is off (trimThorns).
 * Lengths are mask px; the tables are by ladder level (Daycare 0, Kindergarten .25, Weekend crafter .5, Master .75, God-like 1).
 */
import { removeSelfIntersections, signedArea, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { hashSeed } from '../util/random';
import type { ToolContext } from './context';
import { hashU01 } from './scale';
import { WHOLE, type Seating } from './seatedJoins';
import { featureWidthPx, type StrokeCutResult, type StrokeParams } from './strokes';

type ByLevel = readonly [number, number, number, number, number];

/** Share of joins along a side where the hand does not seat the blade in the last notch. */
const MISS: ByLevel = [0.9, 0.8, 0.7, 0.1, 0];
/** At such a join: the step off the last snip, mm, */
const STEP_LO: ByLevel = [0.9, 0.8, 0.6, 0.2, 0];
const STEP_HI: ByLevel = [2, 1.6, 1.2, 0.5, 0];
/** and the change of angle, degrees. */
const TURN_LO: ByLevel = [5, 3, 1.7, 0.3, 0];
const TURN_HI: ByLevel = [10, 7, 4, 0.9, 0];
/** The furthest the hand lets itself get from the line before it has steered back, mm. */
const OFF_MM: ByLevel = [2.8, 2.2, 1.4, 0.5, 0];
/** How much of the blade a stroke takes, mm (from Master on the usual lengths of decorative.ts stay). */
const LEN_LO: ByLevel = [15, 18, 20, 100, 100];
const LEN_HI: ByLevel = [28, 31, 34, 100, 100];
/** The most a straight snip may stand off the curve it follows, mm: a steadier hand takes shorter bites. */
const SAG_MM: ByLevel = [1.3, 1.1, 0.8, 0.55, 0];
/** From drawV 11 the step is this share of the above, and the pattern is at most this far out at a join (periods). */
const STEP_AGAIN = 0.6;
const SLIP: ByLevel = [0.22, 0.18, 0.13, 0.06, 0];
/** Air between the innermost points of the pattern and the subject of a cut-out photo, mm. */
const AIR_MM = 0.1;
/** From Weekend crafter up nothing thinner than this (mm) is left on the edge. */
const THORN_MM = 0.5;

const at = (v: ByLevel, ladder: number): number => {
  const x = Math.min(1, Math.max(0, ladder)) * 4;
  const i = Math.min(3, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
};

export interface HandJoins {
  /** Gives the blade's parameters this hand: its stroke lengths and where it lays each snip. */
  take: (p: StrokeParams) => void;
  /** Pattern position (in periods) at the start of snip j; asked in the order of the snips, after snip j is laid. */
  phaseAt: (j: number, strokeLen: number, periodPx: number) => number;
  /** What is too thin to stay on comes off the finished cut. */
  finish: (res: StrokeCutResult) => StrokeCutResult;
  /** From drawV 11: how the blades are set in again (seatedJoins.ts); `inPx`: how far the pattern reaches in from its line. Then `phaseAt` only reads. */
  seat: ((p: StrokeParams, periodPx: number, inPx: number, notch: Pick<Seating, 'notch' | 'nextNotch'>) => void) | null;
}

/** The hand at one ring, or null: an older piece, or a hand that does not miss. */
export function handJoins(ring: Ring, ctx: ToolContext, tool: 'pinking' | 'deckle', bladeScale: number): HandJoins | null {
  const ladder = ctx.ladder ?? 0.5;
  if (!ctx.snipJoins || ladder >= 1) return null;
  const mm = ctx.pxPerMm;
  const again = ctx.snipJoins === 2;
  let slack = Infinity; // how far a snip may come in from its line before its pattern is in the subject
  const fw = featureWidthPx(ring);
  const small = fw > 0 ? fw : Infinity;
  // (the usual roughness of a piece, .2, is 1; small craft shears and narrow paper take smaller steps)
  const size = Math.min(1.35, 0.85 + 0.75 * ctx.rough) * bladeScale * (again ? STEP_AGAIN : 1);
  const miss = at(MISS, ladder);
  const stepLo = Math.min(at(STEP_LO, ladder) * size * mm, 0.06 * small), stepHi = Math.min(at(STEP_HI, ladder) * size * mm, 0.11 * small);
  const offMax = Math.min(at(OFF_MM, ladder) * size * mm, 0.11 * small);
  const turnLo = (at(TURN_LO, ladder) * Math.PI) / 180, turnHi = (at(TURN_HI, ladder) * Math.PI) / 180;
  const sagMax = Math.min(at(SAG_MM, ladder) * bladeScale * mm, 0.05 * small);
  const seed = hashSeed(ctx.seed, 'joins', tool, ring.length);
  const u = (j: number, n: number) => hashU01(seed, 8 * j + n);
  const missed: boolean[] = [];
  const corners: boolean[] = [];
  const phase: number[] = [];
  const len: number[] = [];
  let off = 0; // how far off its line the last snip ended,
  let angle = 0; // and at what angle to it

  const snipShape = (j: number, pts: Vec2[], corner: boolean): Vec2[] => {
    corners[j] = corner;
    missed[j] = u(j, 0) < (corner ? Math.min(1, 1.5 * miss) : miss);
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
    const either = u(j, 1) < 0.5 ? -1 : 1;
    // a short bite round a curve is placed closer than a long stroke along a side
    const near = Math.max(0.45, Math.min(1, chord / (22 * bladeScale * mm)));
    let start = off;
    let turned: number;
    if (corner) {
      // a new side: the paper has been turned, and the blade is set on the new line
      start = missed[j] ? either * near * 0.5 * (stepLo + (stepHi - stepLo) * u(j, 2)) : 0;
      turned = (2 * u(j, 3) - 1) * 0.5 * turnLo;
    } else if (missed[j]) {
      const step = near * (stepLo + (stepHi - stepLo) * u(j, 2));
      // (back towards the line when it has strayed)
      let way = Math.abs(off) > 0.4 * offMax ? -Math.sign(off) : either;
      if (Math.abs(off + way * step) > offMax) way = -way;
      start = off + way * step;
      const back = Math.abs(start) > 0.1 * offMax ? -Math.sign(start) : either;
      turned = Math.max(-turnHi, Math.min(turnHi, angle + back * (turnLo + (turnHi - turnLo) * u(j, 4))));
    } else {
      // seated in the notch, the blade goes on as it was, eased a little towards the line
      const home = Math.atan2(-start, chord);
      turned = angle + Math.max(-0.4 * turnLo, Math.min(0.4 * turnLo, home - angle));
    }
    let end = Math.max(-offMax, Math.min(offMax, start + Math.tan(turned) * chord));
    if (slack < Infinity) {
      // the subject comes first: the blade is laid so far out that no point of the pattern gets into it
      const spots = pts.map((q) => {
        const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (chord * chord)));
        return [t, straight * (mid - ((q[0] - a[0]) * nx + (q[1] - a[1]) * ny))] as const;
      });
      for (let round = 0; round < 12; round++) {
        let worst = 1e-3, where = 0.5;
        for (const [t, m] of spots) {
          const short = -slack - (m + start + (end - start) * t);
          if (short > worst) (worst = short), (where = t);
        }
        if (worst <= 1e-3) break;
        const w = (1 - where) * (1 - where) + where * where;
        start += (worst * (1 - where)) / w;
        end += (worst * where) / w;
      }
    }
    angle = Math.atan2(end - start, chord);
    off = end;
    return pts.map((q) => {
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (chord * chord)));
      const d = (q[0] - a[0]) * nx + (q[1] - a[1]) * ny;
      const move = straight * (mid - d) + start + (end - start) * t;
      return [q[0] + nx * move, q[1] + ny * move] as Vec2;
    });
  };

  return {
    take(p) {
      p.snipShape = snipShape;
      p.lenMin = Math.min(p.lenMin, at(LEN_LO, ladder) * mm);
      p.lenMax = Math.min(p.lenMax, at(LEN_HI, ladder) * mm);
    },
    phaseAt(j, strokeLen, periodPx) {
      if (again) return phase[j];
      if (phase[j] === undefined) {
        // seated in the last notch the pattern just goes on; missed, it starts a good part of a tooth out, either way; round a
        // corner it starts anywhere
        const slip = missed[j] ? (u(j, 5) < 0.5 ? -1 : 1) * (0.25 + 0.25 * u(j, 6)) : 0;
        phase[j] = j === 0 || (corners[j] && missed[j]) ? u(j, 7) : phase[j - 1] + len[j - 1] / periodPx + slip;
      }
      len[j] = strokeLen;
      return phase[j];
    },
    finish(res) {
      return again || ladder >= 0.5 ? { ...res, ring: trimThorns(res.ring, mm, THORN_MM) } : res;
    },
    seat: !again ? null : (p, periodPx, inPx, notch) => {
      if (ctx.keepOut) {
        slack = Math.max(0, ctx.marginMm * mm - inPx - AIR_MM * mm);
        p.slitMostPx = Math.max(0.3, ctx.marginMm) * mm;
      }
      p.seat = {
        periodPx,
        ...notch,
        phase(j, ended, corner, look) {
          if (ended === null) return (phase[j] = u(j, 7));
          if (!corner) {
            const slip = missed[j] ? (u(j, 5) < 0.5 ? -1 : 1) * at(SLIP, ladder) * (0.5 + 0.5 * u(j, 6)) : 0;
            return (phase[j] = ended + slip);
          }
          // a new side begins anywhere on the blade where the corner comes out whole
          let best = 0, whole = -1;
          for (let k = 0; k < 12 && whole < WHOLE; k++) {
            const x = ended + ((u(j, 7) + (5 * k) / 12) % 1), w = ((phase[j] = x), look(x));
            if (w > whole) (whole = w), (best = x);
          }
          return (phase[j] = best);
        },
      };
    },
  };
}

/**
 * The ring without what is thinner than `thin` mm: where two points of the edge are that close and the way between them along the
 * edge is over three times as long (a thorn, a sliver, a hair of a gap), the edge goes straight across. The tip of a tooth, a
 * right angle, stays.
 */
export function trimThorns(ring: Ring, pxPerMm: number, thin: number): Ring {
  const n = ring.length;
  if (n < 8) return ring;
  const near = thin * pxPerMm, far = 8 * pxPerMm, least = 0.75 * pxPerMm, most = 2.5 * pxPerMm * pxPerMm;
  // running length and area along the edge: the look ahead can then stride over what is too far off to come back in time
  const s = new Float64Array(n), c = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const a = ring[k - 1], b = ring[k];
    s[k] = s[k - 1] + Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]));
    c[k] = c[k - 1] + a[0] * b[1] - b[0] * a[1];
  }
  const out: Ring = [];
  let cut = false;
  for (let i = 0; i < n; ) {
    const p = ring[i];
    out.push(p);
    // the furthest point ahead that comes back to p
    let to = 0;
    for (let k = i + 1; k < n && s[k] - s[i] <= far; ) {
      const q = ring[k], walked = s[k] - s[i];
      const d = Math.sqrt((q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1]));
      if (d > near) {
        const reach = s[k] + d - near;
        do k++;
        while (k < n && s[k] < reach);
        continue;
      }
      if (walked >= least && walked >= 3 * d && Math.abs(c[k] - c[i] + q[0] * p[1] - p[0] * q[1]) <= 2 * most) to = k;
      k++;
    }
    if (to > i + 1) {
      cut = true;
      i = to;
    } else i++;
  }
  if (!cut || out.length < 3) return ring;
  const res = removeSelfIntersections(out);
  return signedArea(res) > 0 === signedArea(ring) > 0 ? res : res.reverse();
}
