/**
 * Folded instead of cut. Reference: references/05-folds-creases. A fold can only make a STRAIGHT
 * edge: the paper beyond the fold line is turned under. So the outline becomes a polygon of
 * straight folds that follows the shape as far as hands can:
 *
 *  - the ideal outline is simplified (RDP) into fold edges; every fold edge is moved out just far
 *    enough that it never cuts into the piece (folds go AROUND the subject);
 *  - concave notches are followed with short straight folds that meet in a reflex corner (a
 *    small relief tear at the corner, needed to fold both sides);
 *  - shallow notches are bridged by one fold across (kids bridge almost everything: near-hull
 *    shapes), and notches too narrow to fold into are either bridged or TORN out quickly (the
 *    notch keeps its shape with a short torn edge);
 *  - letter counters are opened as small polygonal windows (X-cut and folded back), or filled;
 *  - hand imprecision: folds are a few degrees off and sit a bit outside the line (less along
 *    the paper grain, which folds crisper);
 *  - some convex corners are dog-eared OVER to the front: the corner triangle is mirrored across
 *    the fold line into a flap showing the back of the paper (CutResult.flaps + crease). Legs of
 *    3-8 mm x (size / 100)^.6, messy at the low end (leg CV >= .5), regular at the top.
 *
 * Scissors v2 (design section 9): crooked folds 5-15 deg off, bowed 1-3 mm, torn relief notches at the low end;
 * Master paper artist: creases <= .1 mm from straight, polygon within .25 mm of the fold plan, dog-ear leg CV <= .2;
 * God-like: straight creases, the exact fold plan, regular dog-ears (hand terms x beyondHumanScale).
 *
 * Edges are folded UNDER (crease along each fold edge, meta.foldedEdges = 1 so the renderer
 * draws rounded folds, no cut core).
 */
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, hasSelfIntersections, lineIntersection, orient, rdpIndices, removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import { noise1D } from '../geometry/noise';
import { hashSeed, Rng } from '../util/random';
import { grainFactor, lerp, type ToolContext } from './context';
import { grossAmplitudeScale, grossHalfBandMm, hashU01, TOOL_FACTOR, roughFactor, type Level7 } from './scale';
import { grossPool, row, toolSkill } from './toolRegion';

/** Folded tables by level (LEVELS 0 .. .75). */
export const FOLD = {
  angleDeg: [13, 10.5, 8, 4.5, 2.2, 1.0, 0.35] as Level7, // J (fold angle error, sigma)
  offsetMm: [2.2, 1.8, 1.4, 0.8, 0.4, 0.22, 0.12] as Level7, // J (fold placement, |sigma|)
  bowMm: [2, 1.6, 1.2, 0.6, 0.25, 0.1, 0.06] as Level7, // J (bowed folds)
  legMm: [6.2, 6.2, 6, 5.5, 5, 5, 5] as Level7, // F (dog-ear legs at 100 mm)
  legCv: [0.6, 0.55, 0.5, 0.35, 0.25, 0.18, 0.15] as Level7, // J
  dogWobMm: [0.6, 0.5, 0.4, 0.25, 0.18, 0.15, 0.15] as Level7, // J
  tearMm: [0.45, 0.4, 0.35, 0.28, 0.24, 0.21, 0.2] as Level7, // J (torn spans; floor x physics)
  reliefK: [1.6, 1.45, 1.3, 1.05, 0.85, 0.75, 0.7] as Level7, // J (relief notch depth factor; floor x physics)
};
import { unit } from './path';

/** Reduces a convex polygon to at most k edges by extending neighbours (minimum added area). */
export function circumscribeK(hull: Vec2[], k: number): Vec2[] {
  let v = hull.slice();
  const m0 = v.length;
  for (let guard = 0; v.length > k && guard < m0 * 2; guard++) {
    const m = v.length;
    let best = -1, bestA = Infinity;
    let bestX: Vec2 = [0, 0];
    for (let i = 0; i < m; i++) {
      const a0 = v[(i - 1 + m) % m], a1 = v[i], b0 = v[(i + 1) % m], b1 = v[(i + 2) % m];
      const hit = lineIntersection(a1, [a1[0] - a0[0], a1[1] - a0[1]], b0, [b1[0] - b0[0], b1[1] - b0[1]]);
      if (!hit || hit.t <= 0 || hit.u >= 0) continue;
      const X: Vec2 = [hit.x, hit.y];
      const tri = Math.abs((b0[0] - a1[0]) * (X[1] - a1[1]) - (b0[1] - a1[1]) * (X[0] - a1[0])) / 2;
      if (tri < bestA) {
        bestA = tri;
        best = i;
        bestX = X;
      }
    }
    if (best < 0) break;
    const m1 = v.length;
    const j = (best + 1) % m1;
    if (j === 0) {
      v = v.slice(1, best).concat([bestX]);
    } else {
      v.splice(best, 2, bestX);
    }
  }
  return v;
}

const cross3 = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
const tri = (a: Vec2, b: Vec2, c: Vec2) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

interface FoldPoly {
  /** Node positions and the ring sample index each node sits at (spans between nodes). */
  p: Vec2[];
  k: number[];
  /** Edge i (node i -> i+1) is torn (follows the ring span) instead of folded. */
  torn: boolean[];
}

interface FoldParams {
  bridgeDepth: number;
  minMouth: number;
  minEdge: number;
  kMax: number;
  tearMinDepth: number;
  pTear: number;
  isHole: boolean;
}

/**
 * Turns the sampled ring into a fold polygon: RDP nodes, then greedy edits (bridge a reflex
 * node / extend two convex folds over a short edge / chop) until every remaining notch can be
 * folded and the node count fits the skill.
 */
function foldPolygon(r: Vec2[], eps: number, fp: FoldParams, rng: Rng): FoldPoly {
  const idx = rdpIndices(r, eps, true);
  const P: FoldPoly = { p: idx.map((i) => r[i]), k: idx.slice(), torn: idx.map(() => false) };
  const m = () => P.p.length;
  const at = (i: number) => P.p[((i % m()) + m()) % m()];
  const removeNode = (i: number, tear: boolean) => {
    const M = m();
    const e0 = (i - 1 + M) % M;
    P.torn[e0] = P.torn[e0] || P.torn[i] || tear;
    P.p.splice(i, 1);
    P.k.splice(i, 1);
    P.torn.splice(i, 1);
  };
  /** Replace nodes i, i+1 by X (extension of the neighbouring folds over the short edge i). */
  const extendEdge = (i: number, X: Vec2) => {
    const M = m();
    const j = (i + 1) % M;
    P.p[i] = X;
    // edge i (the short one) disappears: node j and its outgoing edge's flag go, edge i takes j's
    P.torn[i] = P.torn[j];
    P.p.splice(j, 1);
    P.k.splice(j, 1);
    P.torn.splice(j, 1);
  };
  /** Turning angle at node i (+ convex). */
  const turnAt = (i: number): number => {
    const a = at(i - 1), b = at(i), c = at(i + 1);
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  };
  const extendPoint = (i: number): Vec2 | null => {
    const a0 = at(i - 1), a1 = at(i), b0 = at(i + 1), b1 = at(i + 2);
    const hit = lineIntersection(a1, [a1[0] - a0[0], a1[1] - a0[1]], b0, [b1[0] - b0[0], b1[1] - b0[1]]);
    if (!hit || hit.t <= 0 || hit.u >= 0) return null;
    return [hit.x, hit.y];
  };
  const guard = 6 * m() + 20;
  for (let it = 0; it < guard && m() > 3; it++) {
    const M = m();
    type Op = { cost: number; mandatory: boolean; run: () => void };
    let best: Op | null = null;
    const offer = (op: Op) => {
      if (!best || (op.mandatory && !best.mandatory) || (op.mandatory === best.mandatory && op.cost < best.cost)) best = op;
    };
    const isReflex = (i: number) => cross3(at(i - 1), at(i), at(i + 1)) < 0;
    if (fp.isHole) {
      // a counter: an inscribed window; per-vertex removal of the flattest corners
      for (let i = 0; i < M; i++) {
        const a = at(i - 1), b = at(i), c = at(i + 1);
        const mouth = dist(a, c);
        const sag = (2 * tri(a, b, c)) / Math.max(1e-9, mouth);
        const ii = i;
        offer({ cost: tri(a, b, c), mandatory: sag < 0.5 * fp.bridgeDepth, run: () => removeNode(ii, false) });
      }
    } else {
      // notches ("pockets"): maximal runs of reflex nodes between two convex nodes. Judged as a
      // whole (an E's notch has two reflex corners, each of which alone looks shallow)
      const refl: boolean[] = [];
      for (let i = 0; i < M; i++) refl.push(isReflex(i));
      if (refl.some((r) => !r)) {
        for (let i = 0; i < M; i++) {
          if (!refl[i] || refl[(i - 1 + M) % M]) continue; // start of a run
          let j = i;
          while (refl[(j + 1) % M] && j - i < M) j++;
          const A = at(i - 1), C = at(j + 1);
          const mouth = dist(A, C);
          const d = unit(C[0] - A[0], C[1] - A[1]);
          let depth = 0;
          const poly: Vec2[] = [A];
          const nodes: Vec2[] = [];
          for (let k = i; k <= j; k++) {
            const q = at(k);
            poly.push(q);
            nodes.push(q);
            // the notch bottom lies on the paper side of the bridging chord A->C (the away-from-
            // paper normal of a direction d is (d.y, -d.x))
            depth = Math.max(depth, -((q[0] - A[0]) * d[1] - (q[1] - A[1]) * d[0]));
          }
          poly.push(C);
          const pocketArea = Math.abs(signedArea(poly));
          const shallow = depth < fp.bridgeDepth;
          const narrow = mouth < fp.minMouth;
          offer({
            cost: pocketArea,
            mandatory: shallow || narrow,
            run: () => {
              // a notch the fold can't reach into: sometimes torn out instead of bridged
              const tear = narrow && !shallow && depth >= fp.tearMinDepth && rng.chance(fp.pTear);
              for (const q of nodes) {
                const k = P.p.indexOf(q);
                if (k >= 0 && m() > 3) removeNode(k, tear);
              }
            },
          });
        }
      }
    }
    for (let i = 0; i < M; i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1);
      const reflex = cross3(a, b, c) < 0;
      // short fold edge i -> i+1 (except the bottom of a deep slot, e.g. an E's notch: two reflex
      // corners close together with the walls running far out; it stays a tiny tuck)
      const slotBottom = !fp.isHole && reflex && cross3(b, c, at(i + 2)) < 0 && Math.min(dist(a, b), dist(c, at(i + 2))) > 1.5 * dist(b, c);
      if (!P.torn[i] && dist(b, c) < fp.minEdge && !slotBottom) {
        const d = at(i + 2);
        const ii = i;
        if (reflex) offer({ cost: tri(a, b, c), mandatory: true, run: () => removeNode(ii, false) });
        else if (cross3(b, c, d) < 0) offer({ cost: tri(b, c, d), mandatory: true, run: () => removeNode((ii + 1) % M, false) });
        else {
          const X = !P.torn[(i - 1 + M) % M] && !P.torn[(i + 1) % M] ? extendPoint(i) : null;
          // the two neighbouring folds may only be extended a little: near-parallel neighbours
          // (the end of a trunk, a stub) would meet far out in a needle
          const bc = dist(b, c);
          if (X && Math.max(dist(X, b), dist(X, c)) < bc + 0.5 * fp.minEdge) offer({ cost: tri(b, X, c), mandatory: true, run: () => extendEdge(ii, X) });
          else if (bc > 0.35 * fp.minEdge && cross3(a, b, c) > 0 && cross3(b, c, d) > 0 && turnAt(i) + turnAt(i + 1) > 1.9) {
            // a stub end (two corners turning ~180 deg together): folded straight across, short
            // as it is
          } else {
            // chop the flatter corner
            const cb = tri(a, b, c), cc = tri(b, c, d);
            offer({ cost: Math.min(cb, cc) * 4, mandatory: true, run: () => removeNode(cb < cc ? ii : (ii + 1) % M, false) });
          }
        }
      } else if (M > fp.kMax && !P.torn[i] && !reflex && cross3(b, c, at(i + 2)) >= 0 && !P.torn[(i - 1 + M) % M] && !P.torn[(i + 1) % M]) {
        const X = extendPoint(i);
        const ii = i;
        if (X && Math.max(dist(X, b), dist(X, c)) < 2 * dist(b, c) + fp.minEdge) offer({ cost: tri(b, X, c), mandatory: false, run: () => extendEdge(ii, X) });
      }
    }
    const op = best as Op | null;
    if (!op || (!op.mandatory && M <= fp.kMax)) break;
    op.run();
  }
  return P;
}

export function foldedCut(rings: Ring[], ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const ks = toolSkill(ctx);
  const sk = ks.r;
  const rf = roughFactor(ctx.rough);
  const J = (v: Level7) => row(ks, 'J', v) * rf;
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  const size = ctx.sizeMm ?? 100;
  // gross placement errors (one pool per piece): a whole fold set way off the line
  const gross = grossPool(rings, mm, hashSeed(ctx.seed, 'fold-gross'), ks, grossHalfBandMm('folded', ks.r), size, TOOL_FACTOR.folded.kGross);
  const mainArea = rings.reduce((a, r) => Math.max(a, signedArea(r)), 0);
  const pieceMm = Math.sqrt(Math.max(0, mainArea)) / mm;
  rings.forEach((ring, ri) => {
    const isHole = signedArea(ring) < 0;
    const rng = new Rng(hashSeed(ctx.seed, 'fold', ri));
    const ownMm = Math.sqrt(area(ring)) / mm;
    // size factor: fold sizes / tolerances relative to a ~60 mm piece
    const sf = Math.min(1.5, Math.max(0.12, (isHole ? Math.max(ownMm, 0.3 * pieceMm) : ownMm) / 60));
    const sp = Math.max(0.75, 0.35 * mm * Math.min(1, sf * 1.5));
    const r = resample(ring, sp);
    if (r.length < 6) return;
    const fp: FoldParams = {
      bridgeDepth: lerp(10, 1.5, sk) * sf * mm,
      minMouth: lerp(7, 2.5, sk) * sf * mm,
      minEdge: Math.max(0.6 * mm, lerp(9, 3.5, sk) * sf * mm),
      kMax: isHole ? Math.round(lerp(4, 10, sk)) : Math.round(lerp(6, 24, sk) * (0.7 + 0.6 * Math.sqrt(sf)) + 40 * Math.max(0, 1 - sf / 0.6)),
      tearMinDepth: lerp(4, 2, sk) * sf * mm,
      pTear: lerp(0.15, 0.7, sk),
      isHole,
    };
    // holes: a counter is opened only if the folder bothers (kids fill small ones)
    const eps = Math.max(0.12 * mm, lerp(2.2, 0.6, sk) * sf * mm);
    const poly = foldPolygon(r, eps, fp, rng);
    const M = poly.p.length;
    if (M < 3) return;
    const n = r.length;

    // support lines: each fold edge moved out until the ring span lies on the paper side
    const lines: { p: Vec2; d: Vec2; len: number }[] = [];
    for (let i = 0; i < M; i++) {
      const a = poly.p[i], b = poly.p[(i + 1) % M];
      const d = unit(b[0] - a[0], b[1] - a[1]);
      const no: Vec2 = [d[1], -d[0]]; // away from the paper
      let off = 0;
      if (!poly.torn[i]) {
        const k0 = poly.k[i];
        let k1 = poly.k[(i + 1) % M];
        if (k1 <= k0) k1 += n;
        for (let k = k0; k <= k1; k++) {
          const q = r[k % n];
          const v = (q[0] - a[0]) * no[0] + (q[1] - a[1]) * no[1];
          if (v > off) off = v;
        }
      }
      lines.push({ p: [(a[0] + b[0]) / 2 + no[0] * off, (a[1] + b[1]) / 2 + no[1] * off], d, len: dist(a, b) });
    }

    // hand imprecision (less along the grain)
    const sigT = (J(FOLD.angleDeg) * Math.min(1, 0.5 + sf) * Math.PI) / 180;
    const sigO = J(FOLD.offsetMm) * Math.min(1, sf * 1.5) * mm;
    const jit = lines.map((l) => ({ th: rng.gauss(), off: Math.abs(rng.gauss()), gf: grainFactor(Math.atan2(l.d[1], l.d[0]), ctx.grainAngle, 0.7), extra: 0 }));
    // gross events of this ring: the nearest fold edge sits that much off
    for (const g of gross) {
      if (g.ring !== ri || !lines.length) continue;
      let bi = 0, bd = Infinity;
      lines.forEach((l, i) => {
        const d = Math.hypot(l.p[0] - g.x, l.p[1] - g.y);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      jit[bi].extra += (g.kind === 'in' ? -1 : 1) * Math.min(g.ampMm * mm, 0.15 * lines[bi].len);
      ctx.debug?.events.push({ kind: 'gross', x: lines[bi].p[0], y: lines[bi].p[1], spanMm: lines[bi].len / mm } as { kind: string; x: number; y: number });
    }
    const tornSeed = hashSeed(ctx.seed, 'foldtear', ri);
    const tearAmp = Math.max(J(FOLD.tearMm), 0.1 * ks.ps) * Math.min(1, Math.max(0.3, sf * 2)) * mm;
    const pDog = isHole ? 0 : lerp(0.5, 0.28, sk) * (0.7 + 0.6 * ctx.rough);
    // dog-ear legs: 3-8 mm x (size / 100)^.6, messy (CV >= .5) at the low end, regular at the top
    const legBase = row(ks, 'F', FOLD.legMm) * Math.pow(Math.max(10, size) / 100, 0.6) * mm;
    const legCv = J(FOLD.legCv) / rf;
    const bowAmp = J(FOLD.bowMm) * Math.min(1, sf * 1.5) * mm;
    const bowSeed = hashSeed(ctx.seed, 'foldbow', ri);
    // corners of the unjittered fold lines (null: near-parallel neighbours or a far-out point,
    // those corners get the midpoint of the two projections instead)
    const hit0: (Vec2 | null)[] = [];
    for (let i = 0; i < M; i++) {
      const e0 = (i - 1 + M) % M;
      const l0 = lines[e0], l1 = lines[i];
      const turn = Math.abs(Math.asin(Math.max(-1, Math.min(1, l0.d[0] * l1.d[1] - l0.d[1] * l1.d[0]))));
      const h = turn > 0.2 ? lineIntersection(l0.p, l0.d, l1.p, l1.d) : null;
      const q = poly.p[i];
      hit0.push(h && Math.hypot(h.x - q[0], h.y - q[1]) < 0.5 * Math.min(l0.len, l1.len) + 0.5 * mm ? [h.x, h.y] : null);
    }
    // Acute convex corners: two folds meeting far beyond the line (a 40 deg tip with a 4 mm
    // margin: ~9 mm past the margin line) leave a long paper needle; the folder turns the tip
    // under with a short third fold across it (pros let the point run out further). Measured
    // from the nearest point of the ideal outline (an extended node already sits far out).
    const mitreLim = (lerp(0.5, 1.6, sk) * Math.max(Math.max(0, ctx.marginMm), 1) + 0.6) * mm * Math.min(1, Math.max(0.3, sf * 1.5));
    const cham: ({ c: Vec2; u: Vec2 } | null)[] = hit0.map((h, i) => {
      if (!h || isHole) return null;
      if (cross3(poly.p[(i - 1 + M) % M], poly.p[i], poly.p[(i + 1) % M]) <= 0) return null;
      let ka = poly.k[(i - 1 + M) % M], kb = poly.k[(i + 1) % M];
      if (kb <= ka) kb += n;
      let ref: Vec2 = poly.p[i], best = Infinity;
      for (let k = ka; k <= kb; k++) {
        const q = r[k % n];
        const d2 = (q[0] - h[0]) ** 2 + (q[1] - h[1]) ** 2;
        if (d2 < best) {
          best = d2;
          ref = q;
        }
      }
      // (blunt corners: the jitter can't carry the point that far)
      if (Math.sqrt(best) < 0.4 * mitreLim) return null;
      const u = unit(h[0] - ref[0], h[1] - ref[1]);
      return { c: [ref[0] + u[0] * mitreLim, ref[1] + u[1] * mitreLim], u };
    });

    const build = (damp: number) => {
      const L = lines.map((l, i) => {
        const j = jit[i];
        const th = j.th * sigT * damp * j.gf;
        const c = Math.cos(th), s = Math.sin(th);
        const d: Vec2 = [l.d[0] * c - l.d[1] * s, l.d[0] * s + l.d[1] * c];
        const no: Vec2 = [l.d[1], -l.d[0]];
        const o = (j.off * Math.min(sigO * j.gf, 0.15 * l.len) + j.extra) * damp;
        return { p: [l.p[0] + no[0] * o, l.p[1] + no[1] * o] as Vec2, d };
      });
      const project = (q: Vec2, l: { p: Vec2; d: Vec2 }): Vec2 => {
        const t = (q[0] - l.p[0]) * l.d[0] + (q[1] - l.p[1]) * l.d[1];
        return [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t];
      };
      // node positions (chamfered tips: the two ends of the short fold across the tip)
      const pos: Vec2[] = [];
      const chamfer: ([Vec2, Vec2] | null)[] = new Array(M).fill(null);
      const reflexAt: boolean[] = [];
      for (let i = 0; i < M; i++) {
        const e0 = (i - 1 + M) % M, e1 = i;
        const q = poly.p[i];
        reflexAt.push(cross3(poly.p[e0], q, poly.p[(i + 1) % M]) < 0);
        if (!poly.torn[e0] && !poly.torn[e1]) {
          const turn = Math.abs(Math.asin(Math.max(-1, Math.min(1, L[e0].d[0] * L[e1].d[1] - L[e0].d[1] * L[e1].d[0]))));
          const H0 = hit0[i];
          const hit = H0 && turn > 0.2 ? lineIntersection(L[e0].p, L[e0].d, L[e1].p, L[e1].d) : null;
          if (H0 && hit) {
            // the jitter may move the corner a little, but two folds a few degrees off meeting at
            // an acute corner would otherwise shoot out into a long needle (a hand stops there
            // and folds the tip under)
            let hx = hit.x - H0[0], hy = hit.y - H0[1];
            const hl = Math.hypot(hx, hy);
            const lim = 2.5 * sigO + 0.04 * Math.min(lines[e0].len, lines[e1].len) + 0.3 * mm;
            if (hl > lim) {
              hx *= lim / hl;
              hy *= lim / hl;
            }
            const X: Vec2 = [H0[0] + hx, H0[1] + hy];
            const ch = cham[i];
            if (ch && (X[0] - ch.c[0]) * ch.u[0] + (X[1] - ch.c[1]) * ch.u[1] > 0) {
              // tip folded under: the two folds end on the chamfer line
              const onCham = (l: { p: Vec2; d: Vec2 }): Vec2 | null => {
                const du = l.d[0] * ch.u[0] + l.d[1] * ch.u[1];
                if (Math.abs(du) < 0.1) return null;
                const t = ((ch.c[0] - l.p[0]) * ch.u[0] + (ch.c[1] - l.p[1]) * ch.u[1]) / du;
                return [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t];
              };
              const A = onCham(L[e0]), B = onCham(L[e1]);
              if (A && B) {
                chamfer[i] = [A, B];
                pos.push([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]);
                continue;
              }
            }
            pos.push(X);
          } else {
            const a = project(q, L[e0]), b = project(q, L[e1]);
            pos.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
          }
        } else if (!poly.torn[e0]) pos.push(project(q, L[e0]));
        else if (!poly.torn[e1]) pos.push(project(q, L[e1]));
        else pos.push(q);
      }
      // outline + which segments are folded-under edges
      const pts: Vec2[] = [];
      const fold: boolean[] = []; // segment pts[j] -> pts[j+1] is a fold-under edge
      const flaps: Ring[] = [];
      const dogCreases: { a: Vec2; b: Vec2; strength: number }[] = [];
      const lrng = new Rng(hashSeed(ctx.seed, 'foldlocal', ri));
      const pushPt = (q: Vec2, foldNext: boolean) => {
        pts.push(q);
        fold.push(foldNext);
      };
      let dogs = 0;
      for (let i = 0; i < M; i++) {
        const e0 = (i - 1 + M) % M, e1 = i;
        const C = pos[i];
        const prev = pos[e0], next = pos[(i + 1) % M];
        const foldIn = !poly.torn[e0], foldOut = !poly.torn[e1];
        const chm = chamfer[i];
        if (chm) {
          pushPt(chm[0], true);
          pushPt(chm[1], true);
          continue;
        }
        if (foldIn && foldOut && !isHole) {
          const dIn = unit(C[0] - prev[0], C[1] - prev[1]);
          const dOut = unit(next[0] - C[0], next[1] - C[1]);
          const turn = Math.atan2(dIn[0] * dOut[1] - dIn[1] * dOut[0], dIn[0] * dOut[0] + dIn[1] * dOut[1]);
          const lIn = dist(prev, C), lOut = dist(C, next);
          const legs = legBase;
          const doDog = lrng.chance(pDog);
          if (turn > 0.6 && doDog && lIn > 2.2 * legs && lOut > 2.2 * legs && dogs < Math.max(1, M / 3)) {
            const z = () => (2 * lrng.float() - 1) * Math.sqrt(3);
            const lk = Math.max(0.3, 1 + legCv * z());
            const d1 = Math.min(lIn * 0.35, legs * lk * Math.max(0.5, 1 + 0.5 * legCv * z()));
            const d2 = Math.min(lOut * 0.35, legs * lk * Math.max(0.5, 1 + 0.5 * legCv * z()));
            const P1: Vec2 = [C[0] - dIn[0] * d1, C[1] - dIn[1] * d1];
            const P2: Vec2 = [C[0] + dOut[0] * d2, C[1] + dOut[1] * d2];
            // reflect C across P1P2; the fold isn't perfectly flat: the tip lands slightly off
            const ux = P2[0] - P1[0], uy = P2[1] - P1[1];
            const ul = ux * ux + uy * uy;
            const t = ((C[0] - P1[0]) * ux + (C[1] - P1[1]) * uy) / ul;
            const fx = P1[0] + ux * t, fy = P1[1] + uy * t;
            const Cr: Vec2 = [2 * fx - C[0], 2 * fy - C[1]];
            const wob = lrng.gauss() * J(FOLD.dogWobMm) * Math.min(1, sf) * mm;
            ctx.debug?.events.push({ kind: 'dogear', x: C[0], y: C[1] });
            Cr[0] += (-uy / Math.sqrt(ul)) * wob;
            Cr[1] += (ux / Math.sqrt(ul)) * wob;
            pushPt(P1, false);
            pushPt(P2, true);
            flaps.push(orient([P1, Cr, P2], true));
            dogCreases.push({ a: P1, b: P2, strength: 0.95 });
            dogs++;
            continue;
          }
          if (turn < -0.35 && lrng.chance(lerp(0.95, 0.6, sk))) {
            // relief tear at a reflex fold corner (needed to fold both sides under)
            const depth = Math.min(lrng.range(0.5, 1.5) * Math.max(J(FOLD.reliefK) / rf, 0.5 * ks.ps) * Math.max(0.35, Math.min(1, sf * 2)) * mm, 0.2 * Math.min(lIn, lOut));
            ctx.debug?.events.push({ kind: 'relief', x: C[0], y: C[1] });
            const w = depth * lrng.range(0.25, 0.5);
            const bis = unit(dOut[0] - dIn[0], dOut[1] - dIn[1]); // into the paper at a reflex corner
            const into: Vec2 = cross3(prev, C, next) < 0 ? [-bis[0], -bis[1]] : bis;
            // (bis points into the waste for a reflex corner; flip so the tear goes into the paper)
            pushPt([C[0] - dIn[0] * w, C[1] - dIn[1] * w], false);
            pushPt([C[0] + into[0] * depth + lrng.range(-0.3, 0.3) * w, C[1] + into[1] * depth + lrng.range(-0.3, 0.3) * w], false);
            pushPt([C[0] + dOut[0] * w, C[1] + dOut[1] * w], true);
            continue;
          }
        }
        if (foldOut) {
          pushPt(C, true);
          continue;
        }
        // torn span: the ring between the nodes, shifted to meet the fold ends, plus roughness
        pushPt(C, false);
        const k0 = poly.k[i];
        let k1 = poly.k[(i + 1) % M];
        if (k1 <= k0) k1 += n;
        const A0 = r[k0 % n], B0 = r[k1 % n];
        const dA: Vec2 = [C[0] - A0[0], C[1] - A0[1]], dB: Vec2 = [next[0] - B0[0], next[1] - B0[1]];
        for (let k = k0 + 1; k < k1; k++) {
          const u = (k - k0) / (k1 - k0);
          const q = r[k % n], qa = r[(k - 1) % n], qb = r[(k + 1) % n];
          const t = unit(qb[0] - qa[0], qb[1] - qa[1]);
          const env = Math.min(1, Math.min(u, 1 - u) * 6);
          const s = (k * sp) / mm;
          const nz = (noise1D(s / 2.5, tornSeed) * 0.6 + noise1D(s / 0.7, tornSeed + 7) * 0.3 + noise1D(s / 0.25, tornSeed + 13) * 0.15) * tearAmp * env;
          pushPt([q[0] + dA[0] + (dB[0] - dA[0]) * u + t[1] * nz, q[1] + dA[1] + (dB[1] - dA[1]) * u - t[0] * nz], false);
        }
      }
      // bowed folds (low end): the fold line sags between its ends
      if (bowAmp > 0.02 * mm) {
        const bp: Vec2[] = [], bf: boolean[] = [];
        for (let j = 0; j < pts.length; j++) {
          bp.push(pts[j]);
          bf.push(fold[j]);
          if (!fold[j]) continue;
          const a = pts[j], b = pts[(j + 1) % pts.length];
          const len = dist(a, b);
          if (len < 4 * mm) continue;
          const z = (hashU01(bowSeed, j) + hashU01(bowSeed, j + 7777) + hashU01(bowSeed, j + 15551) - 1.5) * 2;
          const bw = Math.min(bowAmp * z, 0.04 * len) * damp;
          const d = unit(b[0] - a[0], b[1] - a[1]);
          for (let q = 1; q < 6; q++) {
            const u = q / 6;
            const o = bw * Math.sin(Math.PI * u);
            bp.push([a[0] + (b[0] - a[0]) * u + d[1] * o, a[1] + (b[1] - a[1]) * u - d[0] * o]);
            bf.push(true);
          }
        }
        return { pts: bp, fold: bf, flaps, dogCreases };
      }
      return { pts, fold, flaps, dogCreases };
    };

    const target = area(ring);
    let res: ReturnType<typeof build> | null = null;
    for (let attempt = 0; attempt < 5 && !res; attempt++) {
      const damp = attempt === 4 ? 0 : 1 / (1 + attempt);
      const b = build(damp);
      const a = Math.abs(signedArea(b.pts));
      const okArea = isHole ? a > 0.15 * target && a < 1.3 * target : a > 0.75 * target && a < 1.9 * target;
      if (b.pts.length >= 3 && okArea && !hasSelfIntersections(b.pts)) res = b;
      else if (attempt === 4) res = b;
    }
    if (!res) return;
    let pts = res.pts;
    if (hasSelfIntersections(pts)) pts = removeSelfIntersections(pts);
    if (pts.length < 3) return;
    if (isHole && Math.abs(signedArea(pts)) < 0.4 * mm * mm) return;
    out.rings.push(orient(pts, !isHole));
    out.flaps.push(...res.flaps);
    out.creases.push(...res.dogCreases);
    // folded-under edges: a crease along every fold edge (slightly inside the edge); folds
    // across the grain crack / show a bit more
    const F = res.pts.length;
    if (pts === res.pts)
      for (let j = 0; j < F; j++) {
        if (!res.fold[j]) continue;
        const a = res.pts[j], b = res.pts[(j + 1) % F];
        const d = unit(b[0] - a[0], b[1] - a[1]);
        const inset = 0.2 * mm;
        // inward (into the paper) normal: (-d.y, d.x) for outer rings and holes alike
        const nx = -d[1] * inset, ny = d[0] * inset;
        const gs = grainFactor(Math.atan2(d[1], d[0]), ctx.grainAngle, 0.85);
        out.creases.push({ a: [a[0] + nx, a[1] + ny], b: [b[0] + nx, b[1] + ny], strength: lerp(0.45, 0.3, sk) * gs });
      }
  });
  out.meta = { foldedEdges: 1, foldSeed: ctx.seed % 65536 };
  return out;
}
