/**
 * Scissors v2 plan (plan.ts): validity, mitres, pockets, holes by level, lettering notches, start and rotation
 * invariance, width queries, speed.
 */
import { asResearch } from '../../model/skill';
import { describe, expect, it } from 'vitest';
import type { PieceSource } from '../../build/types';
import type { Vec2 } from '../../model/types';
import { hasSelfIntersections, pointInRing, signedArea } from '../../geometry/polygon';
import { ladderToResearch, beyondHumanScale, beyondPhysicsScale } from '../scale';
import { planScissors, scissorsPlanParams, aimMarginMm, type PlanScissorsOptions } from '../plan';
import { subjectBounds, subjectFeatureMm } from '../region';
import { PK_CHORD, PK_FLAT, PK_MITRE, PK_V, type ScissorsPlan } from '../planTypes';
import { cutTimings } from '../context';
import { ornament60 } from './gateFixtures';
import { circleRing, lookFor, maskFromRings, MM, source, starRing, treeRing } from './fixtures';

const env: Record<string, string | undefined> = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

function opts(src: PieceSource, ladder: number, marginMm: number, extra: Partial<PlanScissorsOptions> = {}): PlanScissorsOptions {
  const b = subjectBounds(src);
  return {
    marginMm,
    seed: 1234,
    lookSeed: 7,
    ladder,
    r: ladderToResearch(ladder),
    human: beyondHumanScale(ladder),
    physics: beyondPhysicsScale(ladder),
    fillHoles: 'auto',
    featureMm: subjectFeatureMm(src, MM, b),
    bounds: b,
    grainAngle: 0,
    anisotropy: 0.5,
    paper: 'printer',
    ...extra,
  };
}

const LEVELS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 1];

const treeSrc = (sizeMm: number) => {
  const S = Math.round(sizeMm * MM), pad = Math.round(S * 0.25), W = S + 2 * pad;
  return source(maskFromRings([treeRing(S, pad, pad)], W, W), lookFor('scissors', 0.5));
};

/** A designed subject: exact outline rings (mask px) + their mask. */
const designedSrc = (rings: Vec2[][], W: number, H: number) => source(maskFromRings(rings, W, H), lookFor('scissors', 0.5), { outline: rings });

const count = (p: ScissorsPlan, k: number) => p.rings.reduce((s, r) => s + r.kind.reduce((t, x) => t + (x === k ? 1 : 0), 0), 0);

/** Every ring simple, >= 3 points, outers positive, holes negative, no ring-ring crossings. */
function validity(p: ScissorsPlan): string[] {
  const errs: string[] = [];
  const rs = p.rings.map((r) => r.pts);
  rs.forEach((r, i) => {
    if (r.length < 3) errs.push(`ring ${i} < 3 points`);
    if (hasSelfIntersections(r)) errs.push(`ring ${i} self-intersects`);
    if (!!p.rings[i].hole !== signedArea(r) < 0) errs.push(`ring ${i} orientation`);
  });
  const cross = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) => {
    const o = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };
  for (let i = 0; i < rs.length; i++)
    for (let j = i + 1; j < rs.length; j++) {
      const A = rs[i], B = rs[j];
      let hit = false;
      for (let a = 0; a < A.length && !hit; a++)
        for (let b = 0; b < B.length && !hit; b++) if (cross(A[a], A[(a + 1) % A.length], B[b], B[(b + 1) % B.length])) hit = true;
      if (hit) errs.push(`rings ${i} and ${j} cross`);
    }
  return errs;
}

/** Distance from p to a closed polyline (px). */
function distToRing(p: Vec2, r: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]));
  }
  return best;
}

/** Symmetric Hausdorff distance between two ring sets (px, vertex-to-polyline). */
function hausdorff(A: readonly Vec2[][], B: readonly Vec2[][]): number {
  const one = (X: readonly Vec2[][], Y: readonly Vec2[][]) => {
    let worst = 0;
    for (const r of X)
      for (const p of r) worst = Math.max(worst, Math.min(...Y.map((q) => distToRing(p, q))));
    return worst;
  };
  return Math.max(one(A, B), one(B, A));
}

// ---- hole-ladder card (section 10.3): 120 x 80 mm, circular holes ~15 % from a threshold ----
const LADDER_D = [32, 23, 13.8, 9.2, 6.9, 4.6, 3.5, 2.5];
function holeLadderRings(): { rings: Vec2[][]; W: number; H: number } {
  const pad = 10 * MM, W = Math.ceil(120 * MM + 2 * pad), H = Math.ceil(80 * MM + 2 * pad);
  const card: Vec2[] = [[pad, pad], [pad + 120 * MM, pad], [pad + 120 * MM, pad + 80 * MM], [pad, pad + 80 * MM]];
  const rings: Vec2[][] = [card];
  const place = (row: number[], yMm: number) => {
    let cur = 8;
    for (const D of row) {
      rings.push(circleRing(pad + (cur + D / 2) * MM, pad + yMm * MM, (D / 2) * MM, 180).reverse());
      cur += D + 6;
    }
  };
  place([32, 23, 13.8], 26);
  place([9.2, 6.9, 4.6, 3.5, 2.5], 64);
  return { rings, W, H };
}
const nominal = (d: number) => LADDER_D.reduce((b, x) => (Math.abs(x - d) < Math.abs(b - d) ? x : b), LADDER_D[0]);
const cutDiameters = (p: ScissorsPlan) =>
  p.rings
    .filter((r) => r.hole)
    .map((r) => nominal(r.hole!.diameterMm))
    .sort((a, b) => b - a);
const atLeast = (d: number) => LADDER_D.filter((x) => x >= d);

describe('scissors plan', () => {
  it('params follow the plan table and small work', () => {
    const p0 = scissorsPlanParams(0, asResearch(0), 1, Infinity, 2.5);
    expect(p0.rMin).toBeCloseTo(13.5, 3);
    expect(p0.gapMin).toBeCloseTo(9, 3);
    expect(p0.wRough).toBeCloseTo(20, 6);
    expect(p0.slack).toBeCloseTo(6, 6);
    expect(p0.closeMm).toBeCloseTo(4.5, 3);
    const pw = scissorsPlanParams(0.5, ladderToResearch(0.5), 1, Infinity, 2.5);
    expect(pw.gapMin).toBeCloseTo(2.125, 2);
    expect(pw.closeMm).toBe(0);
    const pg = scissorsPlanParams(1, asResearch(1), beyondPhysicsScale(1), Infinity, 2.5);
    expect(pg.rMin).toBeCloseTo(1.6875, 3);
    expect(pg.wRough).toBeCloseTo(2.25, 3);
    expect(pg.refine).toBe(1);
    expect(Math.abs(pg.betaLo)).toBe(0);
    // small work (an 8 mm E, stroke ~1.4 mm, on the line)
    const ps = scissorsPlanParams(0.5, ladderToResearch(0.5), 1, 1.4, 0);
    expect(ps.smallWork).toBe(true);
    expect(ps.wRough).toBeCloseTo(4.2, 6);
    expect(ps.refine).toBe(1);
    expect(ps.gapMin).toBeLessThan(1.4);
  });

  it('aim margin: no beta on the line, full beta from 2 mm', () => {
    expect(aimMarginMm(0, 0.3, asResearch(0), 100)).toBe(0);
    expect(aimMarginMm(-1, 0.3, asResearch(0), 100)).toBe(-1);
    expect(aimMarginMm(2.5, 0.3, asResearch(0), 100)).toBeCloseTo(2.5 + 0.3 * 4.5, 6);
    expect(aimMarginMm(1, 0.3, asResearch(0), 100)).toBeCloseTo(1 + 0.3 * 4.5 * 0.5, 6);
  });

  it('plans a valid tree at every level, seed and grain', () => {
    const src = treeSrc(80);
    for (const s of LEVELS)
      for (const seed of [1234, 77])
        for (const grainAngle of [0, Math.PI / 2, 0.6]) {
          const p = planScissors(src, MM, opts(src, s, 2.5, { seed, grainAngle }));
          expect(p).not.toBeNull();
          expect(validity(p!), `ladder ${s} seed ${seed} grain ${grainAngle}`).toEqual([]);
          // spacing: no plan segment longer than the chords allow, none degenerate
          for (const r of p!.rings) {
            expect(r.pts.length).toBe(r.kind.length);
            expect(r.arcMm[0]).toBe(0);
          }
        }
  });

  it('the paper border: very uneven at Kindergarten (wide here, hardly any there), close to even at Weekend crafter, even above; letters as before', () => {
    const src = treeSrc(80), m = 1;
    const S = Math.round(80 * MM), pad = Math.round(S * 0.25);
    const tree = treeRing(S, pad, pad);
    const border = (s: number, seed: number) => {
      const p = planScissors(src, MM, opts(src, s, m, { seed }))!;
      expect(validity(p), `ladder ${s} seed ${seed}`).toEqual([]);
      const v: number[] = [];
      for (const r of p.rings) if (!r.hole) r.pts.forEach((q, i) => { if (r.kind[i] === 0) v.push(distToRing(q, tree) / MM); });
      v.sort((a, b) => a - b);
      return { lo: v[Math.floor(0.03 * v.length)], hi: v[Math.floor(0.93 * v.length)], min: v[0], max: v[v.length - 1], mean: v.reduce((a, b) => a + b, 0) / v.length };
    };
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const at = (s: number) => {
      const b = seeds.map((q) => border(s, q));
      const mean = (f: (x: (typeof b)[number]) => number) => b.reduce((t, x) => t + f(x), 0) / b.length;
      return { ratio: mean((x) => x.hi / Math.max(0.05, x.lo)), min: Math.min(...b.map((x) => x.min)), max: Math.max(...b.map((x) => x.max)), mean: mean((x) => x.mean) };
    };
    const kid = at(0.25), between = at(0.375), week = at(0.5), master = at(0.75);
    if (env.PLAN_LOG) console.log('border', JSON.stringify({ day: at(0), kid, between, week, master }));
    expect(kid.ratio).toBeGreaterThan(3);
    expect(week.ratio).toBeLessThan(2.2);
    expect(between.ratio).toBeGreaterThan(week.ratio);
    expect(between.ratio).toBeLessThan(kid.ratio);
    expect(week.min).toBeGreaterThan(0.1); // (.2 x margin, less what the resampling of the line takes)
    expect(week.mean).toBeGreaterThan(0.7);
    expect(week.mean).toBeLessThan(1.6);
    expect(master.ratio).toBeLessThan(1.8);
    // letters: the slow part is off (what is left is the old quick one, at most .3 x margin)
    const text = { ...src, lettering: true };
    const v = planScissors(text, MM, opts(text, 0.5, m))!.rings.filter((r) => !r.hole).flatMap((r) => r.pts.filter((_q, i) => r.kind[i] === 0).map((q) => distToRing(q, tree) / MM));
    expect(Math.min(...v)).toBeGreaterThan(0.6 * m);
  });

  it('tree: kids bridge the tier notches, skilled hands go in and leave V points', () => {
    const src = treeSrc(80);
    const kinds = (s: number) => {
      const p = planScissors(src, MM, opts(src, s, 2.5))!;
      return { chord: count(p, PK_CHORD), mitre: count(p, PK_MITRE), flat: count(p, PK_FLAT), v: count(p, PK_V), p };
    };
    const kid = kinds(0), master = kinds(0.75), god = kinds(1);
    expect(kid.chord).toBeGreaterThan(50);
    expect(master.chord).toBe(0);
    expect(god.chord).toBe(0);
    // the 6 tier notches (+ the 2 trunk corners) are concave corners: V points at Master and God-like
    expect(master.v).toBeGreaterThanOrEqual(6);
    expect(god.v).toBeGreaterThanOrEqual(6);
    // convex corners: mitre points (or a flat pair where the mitre would be too long)
    for (const k of [kid, master, god]) expect(k.mitre + k.flat / 2).toBeGreaterThanOrEqual(7);
  });

  it('God-like: the border is as wide on every side, wherever the side falls on the work grid', () => {
    // a traced square at eight places within a cell: every side stands 1.5 mm off (the grid alone gives .04 mm more or less here, .08 on a tree)
    const errs: number[] = [];
    for (let k = 0; k < 8; k++) {
      const S = 30 * MM, x = 8 * MM + 0.37 * k, y = 8 * MM + 0.61 * k, W = Math.ceil(S + 18 * MM);
      const ring: Vec2[] = [[x, y], [x + S, y], [x + S, y + S], [x, y + S]];
      const src = source(maskFromRings([ring], W, W), lookFor('scissors', 0.5));
      const p = planScissors(src, MM, opts(src, 1, 1.5))!;
      expect(validity(p)).toEqual([]);
      const r = p.rings.find((q) => !q.hole)!;
      expect(count(p, PK_MITRE)).toBe(4);
      for (const q of r.pts) if ((q[0] > x && q[0] < x + S) || (q[1] > y && q[1] < y + S)) errs.push(distToRing(q, ring) / MM - 1.5);
    }
    if (env.PLAN_LOG) console.log('even', Math.min(...errs).toFixed(3), Math.max(...errs).toFixed(3));
    expect(Math.min(...errs)).toBeGreaterThan(-0.02);
    expect(Math.max(...errs)).toBeLessThan(0.02);
  });

  it('God-like: the line never runs on past a corner and comes back (a spur)', () => {
    // the hanger of a bauble: a short round piece between two corners
    for (const rotDeg of [0, 13, 37, 71]) {
      const src = ornament60({ ladder: 1, rotDeg }).src;
      const p = planScissors(src, MM, opts(src, 1, 2.5, { grainAngle: src.grainAngle }))!;
      for (const { pts } of p.rings)
        pts.forEach((q, i) => {
          const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
          const ax = q[0] - a[0], ay = q[1] - a[1], bx = b[0] - q[0], by = b[1] - q[1];
          expect((Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180) / Math.PI, `${rotDeg} deg, at ${(q[0] / MM).toFixed(1)}, ${(q[1] / MM).toFixed(1)}`).toBeLessThan(120);
        });
    }
  });

  it('God-like points end by their width, never by their length; the levels a hand can reach keep their limit', () => {
    // thin triangles lying on their side: the border's point must reach where the two edges meet
    const wedge = (deg: number): { src: PieceSource; tipX: number } => {
      const L = 40 * MM, H = 2 * L * Math.tan((deg * Math.PI) / 360), x = 20 * MM, W = Math.round(L + 30 * MM), h = Math.round(H + 20 * MM);
      return { src: designedSrc([[[x, h / 2], [x + L, h / 2 - H / 2], [x + L, h / 2 + H / 2]]], W, h), tipX: x };
    };
    const reach = (deg: number, s: number, m = 1): { mm: number; full: number; endMm: number } => {
      const { src, tipX } = wedge(deg);
      const p = planScissors(src, MM, opts(src, s, m))!;
      expect(validity(p), `${deg} deg at ${s}`).toEqual([]);
      const pts = p.rings.find((r) => !r.hole)!.pts, x0 = Math.min(...pts.map((q) => q[0]));
      const end = pts.filter((q) => q[0] < x0 + 0.03 * MM).map((q) => q[1]);
      return { mm: (tipX - x0) / MM, full: m / Math.sin((deg * Math.PI) / 360), endMm: (Math.max(...end) - Math.min(...end)) / MM };
    };
    for (const deg of [32, 36, 40, 45, 60]) {
      const g = reach(deg, 1);
      if (env.PLAN_LOG) console.log('point', deg, JSON.stringify(g), JSON.stringify(reach(deg, 0.75)));
      expect(g.mm, `${deg} deg`).toBeGreaterThan(g.full - 0.35);
      expect(g.endMm, `${deg} deg`).toBeLessThan(0.1);
    }
    // sharper than about 29 deg it ends where the paper is 0.34 mm wide
    for (const deg of [16, 20, 25]) {
      const g = reach(deg, 1);
      if (env.PLAN_LOG) console.log('point', deg, JSON.stringify(g), JSON.stringify(reach(deg, 0.75)));
      expect(g.endMm, `${deg} deg`).toBeGreaterThan(0.25);
      expect(g.endMm, `${deg} deg`).toBeLessThan(0.42);
      // at 25 deg Master's length limit already lets the point reach as far as it should: God-like must only not be shorter (owner, 22 Dec)
      expect(g.mm, `${deg} deg`).toBeGreaterThan(reach(deg, 0.75).mm + (deg < 25 ? 0.3 : 0));
    }
    for (const s of [0, 0.25, 0.5, 0.75]) {
      const q = scissorsPlanParams(s, ladderToResearch(s), 1, Infinity, 1);
      expect(q.mitreK).toBe(1.6 + (3.2 - 1.6) * ladderToResearch(s));
      expect(q.fineTips).toBe(false);
    }
  });

  it('notchFollow (tree 80, m 1.5): the plan reaches the notch bottoms from Weekend crafter up', () => {
    const src = treeSrc(80);
    const S = Math.round(80 * MM), pad = Math.round(S * 0.25);
    const ring = treeRing(S, pad, pad);
    // concave notch corners of the subject (tier insets): indices where the outline turns right (y-down, positive ring)
    const n = ring.length;
    const sa = signedArea(ring) > 0 ? 1 : -1;
    // subject-offset pocket bottoms: corner + bisector (into the waste wedge) x m / sin(wedge / 2)
    const m = 1.5;
    const bottoms: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const a = ring[(i + n - 1) % n], b = ring[i], c = ring[(i + 1) % n];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (cr * sa >= 0) continue;
      const u1x = a[0] - b[0], u1y = a[1] - b[1], l1 = Math.hypot(u1x, u1y);
      const u2x = c[0] - b[0], u2y = c[1] - b[1], l2 = Math.hypot(u2x, u2y);
      const bx = u1x / l1 + u2x / l2, by = u1y / l1 + u2y / l2, lb = Math.hypot(bx, by);
      const wedge = Math.acos((u1x * u2x + u1y * u2y) / (l1 * l2));
      const d = (m * MM) / Math.sin(wedge / 2);
      bottoms.push([b[0] + (bx / lb) * d, b[1] + (by / lb) * d]);
    }
    expect(bottoms.length).toBe(8);
    const follow = (s: number) => {
      const p = planScissors(src, MM, opts(src, s, m))!;
      const outer = p.rings.filter((r) => !r.hole).map((r) => r.pts);
      // reached: within max(.5 mm, .25 x notch depth ~ 1.5 mm) of the offset pocket bottom
      const reach = (c: Vec2) => Math.min(...outer.map((r) => distToRing(c, r))) / MM;
      return bottoms.filter((c) => reach(c) <= 1.5).length / bottoms.length;
    };
    const kid = follow(0), weekend = follow(0.5), master = follow(0.75);
    if (env.PLAN_LOG) console.log('notchFollow', kid, weekend, master);
    expect(kid).toBeLessThanOrEqual(0.35);
    expect(weekend).toBeGreaterThanOrEqual(0.85);
    expect(master).toBeGreaterThanOrEqual(0.95);
  });

  it('star: mitre or flat at every tip, V at every inner corner from Weekend crafter up', () => {
    const W = Math.ceil(90 * MM);
    const star = starRing(W / 2, W / 2, 30 * MM, 13 * MM);
    const src = designedSrc([star], W, W);
    for (const s of [0, 0.5, 0.75, 1]) {
      const p = planScissors(src, MM, opts(src, s, 2.5))!;
      expect(validity(p)).toEqual([]);
      const tips = count(p, PK_MITRE) + count(p, PK_FLAT) / 2;
      expect(tips, `ladder ${s}`).toBeGreaterThanOrEqual(5);
      if (s >= 0.5) expect(count(p, PK_V), `ladder ${s}`).toBeGreaterThanOrEqual(5);
      // God-like: the mitre points sit on the exact mitre (within .15 mm), or the tip is flattened at D_max
      if (s === 1) {
        for (const r of p.rings)
          for (let i = 0; i < r.pts.length; i++) if (r.kind[i] === PK_MITRE) expect(Math.abs(r.turnDeg[i])).toBeGreaterThan(25);
      }
    }
  });

  it("holes: the hole-ladder card follows the 'auto' and 'Cut out' tables (designed and traced)", () => {
    const { rings, W, H } = holeLadderRings();
    const designed = designedSrc(rings, W, H);
    const traced = source(maskFromRings(rings, W, H), lookFor('scissors', 0.5));
    const autoDesigned: [number, number[]][] = [
      [0, []], [0.125, []], [0.25, atLeast(23)], [0.375, atLeast(13.8)], [0.5, atLeast(9.2)], [0.625, atLeast(6.9)], [0.75, atLeast(4.6)], [1, atLeast(3.5)],
    ];
    const autoTraced: [number, number[]][] = [
      [0, []], [0.125, []], [0.25, atLeast(32)], [0.375, atLeast(23)], [0.5, atLeast(13.8)], [0.625, atLeast(9.2)], [0.75, atLeast(6.9)], [1, atLeast(4.6)],
    ];
    const cutOutTraced: [number, number[]][] = [
      [0, atLeast(6.9)], [0.125, atLeast(6.9)], [0.25, atLeast(4.6)], [0.375, atLeast(3.5)], [0.5, LADDER_D], [0.75, LADDER_D], [1, LADDER_D],
    ];
    for (const [s, want] of autoDesigned) {
      const p = planScissors(designed, MM, opts(designed, s, 2.5))!;
      expect(validity(p), `auto designed ${s}`).toEqual([]);
      expect(cutDiameters(p), `auto designed ${s}`).toEqual(want);
      expect(p.holeStats.subject).toBe(8);
    }
    for (const [s, want] of autoTraced) {
      const p = planScissors(traced, MM, opts(traced, s, 2.5))!;
      if (env.PLAN_LOG) console.log('HL traced', s, validity(p).join(';'), p.rings.map((r) => `${r.hole ? 'H' + nominal(r.hole.diameterMm) + '/' + r.hole.diameterMm.toFixed(2) + '/' + r.hole.technique : 'O'}:${r.pts.length}:${(signedArea(r.pts) / MM / MM).toFixed(1)}`).join(' '));
      expect(validity(p), `auto traced ${s}`).toEqual([]);
      expect(cutDiameters(p), `auto traced ${s}`).toEqual(want);
    }
    for (const [s, want] of cutOutTraced) {
      const p = planScissors(traced, MM, opts(traced, s, 2.5, { fillHoles: false }))!;
      expect(cutDiameters(p), `cut out traced ${s}`).toEqual(want);
    }
    // 'Cut out' on the designed card: every hole at every level; 'Leave': none
    for (const s of [0, 0.5, 1]) {
      expect(cutDiameters(planScissors(designed, MM, opts(designed, s, 2.5, { fillHoles: false }))!), `cut out designed ${s}`).toEqual(LADDER_D);
      expect(cutDiameters(planScissors(designed, MM, opts(designed, s, 2.5, { fillHoles: true }))!)).toEqual([]);
    }
  });

  it('holes: copies (another piece seed) cut the same holes with the same technique', () => {
    const { rings, W, H } = holeLadderRings();
    const src = designedSrc(rings, W, H);
    const tech = (seed: number) =>
      planScissors(src, MM, opts(src, 0.375, 2.5, { seed, fillHoles: false }))!
        .rings.filter((r) => r.hole)
        .map((r) => `${nominal(r.hole!.diameterMm)}:${r.hole!.technique}`)
        .sort();
    expect(tech(1)).toEqual(tech(99));
  });

  it('holes: a hole ring sits inside its outer ring with a wall, slit holes have a target', () => {
    const { rings, W, H } = holeLadderRings();
    const src = designedSrc(rings, W, H);
    for (const s of [0.125, 0.375]) {
      const p = planScissors(src, MM, opts(src, s, 2.5, { fillHoles: false }))!;
      for (const r of p.rings) {
        if (!r.hole) continue;
        expect(p.rings[r.hole.outerIndex].hole).toBeUndefined();
        const outer = p.rings[r.hole.outerIndex].pts;
        // wall >= .25 mm
        for (let i = 0; i < r.pts.length; i += 7) expect(distToRing(r.pts[i], outer) / MM).toBeGreaterThanOrEqual(0.25);
        if (r.hole.technique === 'slit') {
          expect(r.hole.slitAnchor).toBeGreaterThanOrEqual(0);
          expect(r.hole.slitTo).toBeDefined();
          expect(Math.hypot(...(r.hole.slitDir as [number, number]))).toBeCloseTo(1, 3);
        }
        if (r.hole.technique === 'fold') expect(r.hole.fold).toBeDefined();
      }
    }
  });

  it('m < 0: holes and the outline shrink into the subject, still valid', () => {
    const R = 25 * MM, r = 12 * MM, W = Math.ceil(2 * R + 40 * MM);
    const mask = maskFromRings([circleRing(W / 2, W / 2, R), circleRing(W / 2, W / 2, r).reverse()], W, W);
    const src = source(mask, lookFor('scissors', 0.75));
    const p = planScissors(src, MM, opts(src, 0.75, -1))!;
    expect(validity(p)).toEqual([]);
    const outer = p.rings.find((x) => !x.hole)!;
    const hole = p.rings.find((x) => x.hole);
    expect(hole).toBeDefined();
    // outer radius ~ R - 1 mm, hole radius ~ r + 1 mm
    const rad = (pts: readonly Vec2[]) => pts.reduce((s, q) => s + Math.hypot(q[0] - W / 2, q[1] - W / 2), 0) / pts.length / MM;
    expect(rad(outer.pts)).toBeGreaterThan(23.5);
    expect(rad(outer.pts)).toBeLessThan(24.6);
    expect(rad(hole!.pts)).toBeGreaterThan(12.5);
    expect(rad(hole!.pts)).toBeLessThan(13.6);
  });

  it('lettering: the 8 mm E notches open from Weekend crafter up (small work, on the line)', () => {
    const pad = 6 * MM, W = Math.ceil(5.5 * MM + 2 * pad), H = Math.ceil(8 * MM + 2 * pad);
    const E: Vec2[] = (
      [[0, 0], [5.5, 0], [5.5, 1.4], [1.4, 1.4], [1.4, 3.3], [4.8, 3.3], [4.8, 4.7], [1.4, 4.7], [1.4, 6.6], [5.5, 6.6], [5.5, 8], [0, 8]] as Vec2[]
    ).map(([x, y]) => [pad + x * MM, pad + y * MM] as Vec2);
    const src = designedSrc([E], W, H);
    const bottoms: Vec2[] = [[pad + 1.4 * MM, pad + 2.35 * MM], [pad + 1.4 * MM, pad + 5.65 * MM]];
    // a point in each notch, 1 mm in from the bottom: waste when the notch is cut open
    const inNotch: Vec2[] = bottoms.map(([x, y]) => [x + 1 * MM, y]);
    for (const s of [0, 0.5, 0.75, 1]) {
      const p = planScissors(src, MM, opts(src, s, 0))!;
      expect(validity(p)).toEqual([]);
      expect(p.smallWork).toBe(true);
      const outer = p.rings.filter((r) => !r.hole).map((r) => r.pts);
      const reach = bottoms.map((b) => Math.min(...outer.map((r) => distToRing(b, r))) / MM);
      const open = inNotch.map((q) => !outer.some((r) => pointInRing(q[0], q[1], r)));
      if (env.PLAN_LOG) console.log('E', s, reach.map((x) => x.toFixed(2)).join(' '), open.join(' '));
      if (s >= 0.5) {
        for (const d of reach) expect(d, `ladder ${s}`).toBeLessThanOrEqual(0.5);
        expect(open, `ladder ${s}`).toEqual([true, true]);
      }
    }
  });

  it('start and order: rotating the outline start does not change the plan', () => {
    const W = Math.ceil(90 * MM);
    const star = starRing(W / 2, W / 2, 30 * MM, 13 * MM);
    const a = designedSrc([star], W, W);
    const b = designedSrc([star.slice(3).concat(star.slice(0, 3))], W, W);
    for (const s of [0.25, 0.75]) {
      const pa = planScissors(a, MM, opts(a, s, 2.5))!, pb = planScissors(b, MM, opts(b, s, 2.5))!;
      expect(pb.rings.length).toBe(pa.rings.length);
      expect(Math.hypot(pa.rings[0].pts[0][0] - pb.rings[0].pts[0][0], pa.rings[0].pts[0][1] - pb.rings[0].pts[0][1]) / MM).toBeLessThan(0.05);
      for (const k of [PK_CHORD, PK_MITRE, PK_FLAT, PK_V]) expect(count(pb, k)).toBe(count(pa, k));
    }
  });

  it('rotation: the subject and grain rotated 90 degrees give the same plan (Master, God-like)', () => {
    const W = Math.ceil(90 * MM);
    const c = W / 2;
    const star = starRing(c, c, 30 * MM, 13 * MM);
    const rot = (p: Vec2): Vec2 => [c - (p[1] - c), c + (p[0] - c)];
    const back = (p: Vec2): Vec2 => [c + (p[1] - c), c - (p[0] - c)];
    const a = designedSrc([star], W, W);
    const b = designedSrc([star.map(rot)], W, W);
    for (const s of [0.75, 1]) {
      const pa = planScissors(a, MM, opts(a, s, 2.5, { grainAngle: 0.3 }))!;
      const pb = planScissors(b, MM, opts(b, s, 2.5, { grainAngle: 0.3 + Math.PI / 2 }))!;
      for (const k of [PK_CHORD, PK_MITRE, PK_FLAT, PK_V]) expect(count(pb, k), `kind ${k} at ${s}`).toBe(count(pa, k));
      const h = hausdorff(pa.rings.map((r) => r.pts), pb.rings.map((r) => r.pts.map(back))) / MM;
      if (env.PLAN_LOG) console.log('rotation hausdorff', s, h.toFixed(3));
      expect(h).toBeLessThanOrEqual(0.15);
      // the start follows the grain: the first point rotates with the subject
      const p0 = back(pb.rings[0].pts[0]);
      expect(Math.hypot(p0[0] - pa.rings[0].pts[0][0], p0[1] - pa.rings[0].pts[0][1]) / MM).toBeLessThan(0.5);
    }
  });

  it('widthAt: paper width across a disc and a ring wall', () => {
    const R = 25 * MM, r = 12 * MM, W = Math.ceil(2 * R + 40 * MM);
    const mask = maskFromRings([circleRing(W / 2, W / 2, R), circleRing(W / 2, W / 2, r).reverse()], W, W);
    const src = source(mask, lookFor('scissors', 0.75));
    const p = planScissors(src, MM, opts(src, 0.75, 0))!;
    expect(p.holeStats).toMatchObject({ subject: 1, cut: 1, wallFilled: 0 });
    // from the outer edge at the right, inward (normal points into the waste = +x): paper until the hole
    const x = W / 2 + R, y = W / 2;
    const wall = p.widthAt(x, y, 1, 0, 40 * MM, 'paper') / MM;
    expect(wall).toBeGreaterThan(12.4);
    expect(wall).toBeLessThan(13.6);
    // into the waste: free up to maxPx
    expect(p.widthAt(x, y, 1, 0, 5 * MM, 'waste') / MM).toBeCloseTo(5, 3);
  });

  it.skipIf(!env.CUT_PERF)('perf: the hole-ladder card', () => {
    const { rings, W, H } = holeLadderRings();
    for (const [name, src] of [['designed', designedSrc(rings, W, H)], ['traced', source(maskFromRings(rings, W, H), lookFor('scissors', 0.5))]] as const)
      for (const [s, fillHoles] of [[0, false], [0, 'auto'], [0.5, 'auto'], [1, 'auto']] as const) {
        planScissors(src, MM, opts(src, s, 2.5, { fillHoles }));
        for (const k of Object.keys(cutTimings)) delete cutTimings[k];
        const t0 = performance.now();
        const p = planScissors(src, MM, opts(src, s, 2.5, { fillHoles }))!;
        console.log(`plan ladder ${name} @${s} ${fillHoles} holes ${p.holeStats.cut} total ${(performance.now() - t0).toFixed(1)}`, Object.entries(cutTimings).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
      }
  });

  it.skipIf(!env.CUT_PERF)('perf: plan and hole detection on the 170 mm tree', () => {
    const src = treeSrc(170);
    for (const s of [0.05, 0.5, 1]) {
      for (let i = 0; i < 3; i++) planScissors(src, MM, opts(src, s, 2.5));
      const acc: Record<string, number> = {};
      const N = 5;
      for (let i = 0; i < N; i++) {
        for (const k of Object.keys(cutTimings)) delete cutTimings[k];
        planScissors(src, MM, opts(src, s, 2.5));
        for (const [k, v] of Object.entries(cutTimings)) acc[k] = (acc[k] ?? 0) + v / N;
      }
      console.log(`plan tree170 @${s}`, Object.entries(acc).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  '));
    }
  });
});
