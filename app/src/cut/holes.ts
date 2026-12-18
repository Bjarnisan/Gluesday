/**
 * Scissors holes: how a hand gets the blade into a hole, and the marks it leaves (scissors v2 design notes,
 * not in the repo, section 6). OWNER: scissors-execute.
 *
 *  - pierce: poke the tip through the waste, cut out to the line and around. The loop starts at a hole corner when
 *    the hand is good enough to hide the join there, may leave an entry tick (a short slit into the paper where the
 *    approach met the line) and a closure mark (the loop end arriving off its start).
 *  - slit: cut in from the outside (or from a hole cut earlier) through the wall, then around. The access slit runs
 *    from the executed target ring to the executed loop start, both ends .05 mm inside the paper.
 *  - fold: fold the piece across the hole, cut one half through both layers and unfold. The second half is the
 *    mirror of the first, slipped along the fold and turned a little; a crease marks the fold (across the whole
 *    piece for small children, a pinch crease past the hole otherwise).
 *
 * Holes use the ring executor with hole settings (facets <= P / 5 with spread .4, more full closures, caution with
 * pocket = 1, no accidental snips), and keep >= 60 % of their planned area (>= 85 % at Weekend crafter and above):
 * a hole that would lose more is re-executed with less lateral error, then on the plan line.
 */
import type { Vec2 } from '../model/types';
import { segmentIntersection, signedArea, type Ring } from '../geometry/polygon';
import { Rng } from '../util/random';
import { hash32 } from './scale';
import { PK_FLAT, PK_MITRE, PK_V, type HolePlan, type HoleTechnique, type ScissorsPlan } from './planTypes';
import type { Slit } from './path';
import { executeRing, nearestOnRing, rayToPolyline, type DampSpan, type ExecEvent, type ExecRing, type PlanIndex, type SnipParams } from './snips';

const DEG = Math.PI / 180;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const mod = (v: number, m: number): number => ((v % m) + m) % m;

export interface Crease {
  a: Vec2;
  b: Vec2;
  strength: number;
}

export interface HoleExecOpts {
  plan: ScissorsPlan;
  ringIndex: number;
  p: SnipParams;
  pxPerMm: number;
  /** Ring execution seed (cut seed, ring rank). */
  seed: number;
  index: PlanIndex;
  gross?: ExecOptsGross;
  damp?: readonly DampSpan[];
}
type ExecOptsGross = Parameters<typeof executeRing>[0]['gross'];

export interface HoleExec {
  technique: HoleTechnique;
  exec: ExecRing;
  /** Fold holes: the axis crossings (plan arcs) and the executed half's mirror transform. */
  fold?: { aMm: number; bMm: number };
  /** The hole lost too much area and was re-executed with less error (1 = as planned, 0 = on the plan line). */
  eScale: number;
}

/** The plan of a hole ring, or a pierce default (holes without a HolePlan, e.g. hand-built test plans). */
export function holePlanOf(plan: ScissorsPlan, ringIndex: number): HolePlan {
  const R = plan.rings[ringIndex];
  return R.hole ?? { technique: 'pierce', diameterMm: 0, designed: plan.designed, rank: R.rank, seed: hash32(R.rank, 0x401e), outerIndex: 0 };
}

const ringPerimeterMm = (plan: ScissorsPlan, ri: number, mm: number): number => {
  const R = plan.rings[ri];
  const n = R.pts.length;
  return R.arcMm[n - 1] + Math.hypot(R.pts[0][0] - R.pts[n - 1][0], R.pts[0][1] - R.pts[n - 1][1]) / mm;
};

/** Minimum share of the planned area a hole keeps (section 6). */
export const holeAreaFloor = (ladder: number): number => (ladder >= 0.5 ? 0.85 : 0.6);

/** Where the loop starts and how it closes, per technique (deterministic from the hole's marks seed). */
function loopSetup(o: HoleExecOpts, hp: HolePlan): { startArc: number; closureStepMm?: number } {
  const R = o.plan.rings[o.ringIndex];
  const p = o.p;
  const P = ringPerimeterMm(o.plan, o.ringIndex, o.pxPerMm);
  const rng = new Rng(hash32(hp.seed, 0x5701));
  if (hp.technique === 'slit') {
    const a = hp.slitAnchor !== undefined && hp.slitAnchor >= 0 && hp.slitAnchor < R.pts.length ? R.arcMm[hp.slitAnchor] : rng.float() * P;
    // a step of .2-1 mm x (1 - r) where the slit meets the loop, p .2
    const step = rng.chance(0.2 * (p.h > 0 ? 1 : 0)) ? rng.range(0.2, 1) * (1 - p.r) * (rng.chance(0.6) ? 1 : -1) : 0;
    return { startArc: a, closureStepMm: step };
  }
  // pierce: at a hole corner with p lerp(.1, .7, r) (hides the join), else at the rank-seeded arc position
  const corners: number[] = [];
  for (let j = 0; j < R.pts.length; j++) if (R.kind[j] === PK_MITRE || R.kind[j] === PK_FLAT || R.kind[j] === PK_V) corners.push(j);
  const atCorner = corners.length > 0 && rng.chance(lerp(0.1, 0.7, p.r));
  const pick = corners.length ? corners[Math.min(corners.length - 1, Math.floor(rng.float() * corners.length))] : 0;
  const a = atCorner ? R.arcMm[pick] : rng.float() * P;
  let mark = rng.chance(p.closureMark) ? rng.range(p.jogLo, Math.max(p.jogLo, p.jogHi)) * (rng.chance(0.6) ? 1 : -1) : 0;
  // where the loop closes there is always a trace of the blade, even beyond human precision: a .03-.07 mm closure
  // point x physics (F6: a hole is never a mathematical circle)
  if (!mark) mark = (0.03 + 0.04 * rng.float()) * Math.min(1, p.ps) * (rng.chance(0.5) ? 1 : -1);
  return { startArc: a, closureStepMm: mark };
}

/** Executes a hole ring by its technique, keeping at least the area floor. */
export function executeHole(o: HoleExecOpts): HoleExec {
  const hp = holePlanOf(o.plan, o.ringIndex);
  const R = o.plan.rings[o.ringIndex];
  const planArea = Math.abs(signedArea(R.pts));
  const floor = holeAreaFloor(o.p.ladder);
  // less and less lateral error (facets, chords and marks stay), then the plan line itself
  const tries = [1, 0.5, 0.25, 0];
  let last: HoleExec | null = null;
  for (const k of tries) {
    const h = hp.technique === 'fold' && hp.fold ? executeFold(o, hp, k) : null;
    const res: HoleExec = h ?? executeLoop(o, hp, k);
    last = res;
    if (Math.abs(signedArea(res.exec.pts)) >= floor * planArea) return res;
  }
  // on the plan line (events dropped)
  const P = ringPerimeterMm(o.plan, o.ringIndex, o.pxPerMm);
  const flat: HoleExecOpts = { ...o, damp: [{ a0: 0, a1: P + 1, k: 0 }] };
  const h = hp.technique === 'fold' && hp.fold ? executeFold(flat, hp, 0) : null;
  const res = h ?? executeLoop(flat, hp, 0);
  return Math.abs(signedArea(res.exec.pts)) >= Math.abs(signedArea((last as HoleExec).exec.pts)) ? res : (last as HoleExec);
}

function executeLoop(o: HoleExecOpts, hp: HolePlan, eScale: number): HoleExec {
  const setup = loopSetup(o, hp.technique === 'fold' ? { ...hp, technique: 'pierce' } : hp);
  const exec = executeRing({
    plan: o.plan,
    ringIndex: o.ringIndex,
    p: o.p,
    pxPerMm: o.pxPerMm,
    seed: o.seed,
    index: o.index,
    hole: true,
    startArc: setup.startArc,
    closureStepMm: setup.closureStepMm ?? 0,
    gross: o.gross,
    damp: o.damp,
    eScale,
  });
  return { technique: hp.technique === 'fold' ? 'pierce' : hp.technique, exec, eScale };
}

/** Plan-arc positions (mm) where the hole's plan ring crosses the fold axis, sorted by position along the axis. */
function axisCrossings(o: HoleExecOpts, axis: { p: Vec2; d: Vec2 }): { a: number; t: number }[] {
  const R = o.plan.rings[o.ringIndex];
  const n = R.pts.length;
  const mm = o.pxPerMm;
  const side = (q: Vec2): number => axis.d[0] * (q[1] - axis.p[1]) - axis.d[1] * (q[0] - axis.p[0]);
  const out: { a: number; t: number }[] = [];
  for (let j = 0; j < n; j++) {
    const q0 = R.pts[j], q1 = R.pts[(j + 1) % n];
    const s0 = side(q0), s1 = side(q1);
    if ((s0 < 0 && s1 >= 0) || (s0 >= 0 && s1 < 0)) {
      const f = s0 / (s0 - s1);
      const x = lerp(q0[0], q1[0], f), y = lerp(q0[1], q1[1], f);
      const seg = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) / mm;
      out.push({ a: R.arcMm[j] + f * seg, t: (x - axis.p[0]) * axis.d[0] + (y - axis.p[1]) * axis.d[1] });
    }
  }
  return out.sort((u, v) => u.t - v.t);
}

function executeFold(o: HoleExecOpts, hp: HolePlan, eScale: number): HoleExec | null {
  const axis = hp.fold;
  if (!axis) return null;
  const mm = o.pxPerMm;
  const p = o.p;
  const cr = axisCrossings(o, axis);
  // exactly two crossings: a concave hole (star, crescent) cut more often by the axis has no clean half (R10), so it
  // is pierced instead (executeHole falls back to the loop)
  if (cr.length !== 2) return null;
  const A = cr[0].a, B = cr[cr.length - 1].a;
  const P = ringPerimeterMm(o.plan, o.ringIndex, mm);
  const exec = executeRing({ plan: o.plan, ringIndex: o.ringIndex, p, pxPerMm: mm, seed: o.seed, index: o.index, hole: true, startArc: A, closureStepMm: 0, gross: o.gross, damp: o.damp, eScale });
  const uB = mod(B - A, P);
  if (uB < 0.1 * P || uB > 0.9 * P) return null;
  // the executed half A -> B, in loop order
  const rel = Array.from(exec.arcs, (a) => mod(a - A, P));
  let i0 = 0;
  for (let i = 1; i < rel.length; i++) if (rel[i] < rel[i0]) i0 = i;
  const half: Vec2[] = [exec.evalAt(A)];
  const halfArcs: number[] = [A];
  for (let k = 0; k < rel.length; k++) {
    const i = (i0 + k) % rel.length;
    if (rel[i] <= 1e-6 || rel[i] >= uB - 1e-6) continue;
    if (k > 0 && rel[i] < rel[(i0 + k - 1) % rel.length]) break; // wrapped
    half.push(exec.pts[i]);
    halfArcs.push(exec.arcs[i]);
  }
  half.push(exec.evalAt(B));
  halfArcs.push(B);
  // layer slip along the fold and a small turn of the second layer
  const rng = new Rng(hash32(hp.seed, 0xf01d));
  const D = Math.max(hp.diameterMm, 1e-3);
  const slip = Math.min(rng.range(p.foldSlip[0], Math.max(p.foldSlip[0], p.foldSlip[1])), 0.2 * D) * (rng.chance(0.5) ? 1 : -1);
  const rot = rng.range(0.5, 2) * DEG * (1 - p.r) * (p.h > 0 ? 1 : 0) * (rng.chance(0.5) ? 1 : -1);
  const tc = (cr[0].t + cr[cr.length - 1].t) / 2;
  const cx = axis.p[0] + axis.d[0] * tc, cy = axis.p[1] + axis.d[1] * tc;
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const mirror = (q: Vec2): Vec2 => {
    const vx = q[0] - axis.p[0], vy = q[1] - axis.p[1];
    const along = vx * axis.d[0] + vy * axis.d[1];
    let x = axis.p[0] + 2 * along * axis.d[0] - vx + axis.d[0] * slip * mm;
    let y = axis.p[1] + 2 * along * axis.d[1] - vy + axis.d[1] * slip * mm;
    const dx = x - cx, dy = y - cy;
    x = cx + dx * cs - dy * sn;
    y = cy + dx * sn + dy * cs;
    return [x, y];
  };
  const pts: Ring = half.slice();
  const arcs: number[] = halfArcs.slice();
  const back = P - uB;
  for (let k = half.length - 1; k >= 0; k--) {
    pts.push(mirror(half[k]));
    const r = mod(halfArcs[k] - A, P);
    arcs.push(mod(A - (r * back) / uB, P));
  }
  // a hole ring is negative
  if (signedArea(pts) > 0) {
    pts.reverse();
    arcs.reverse();
  }
  // marks on the executed half, mirrored to the other layer
  const sideOf = (q: Vec2): number => axis.d[0] * (q[1] - axis.p[1]) - axis.d[1] * (q[0] - axis.p[0]);
  const halfSide = Math.sign(sideOf(half[Math.floor(half.length / 2)])) || 1;
  const slits: Slit[] = [];
  for (const s of exec.slits) {
    if (Math.sign(sideOf(s.points[0])) !== halfSide) continue;
    slits.push(s, { points: s.points.map(mirror), widthPx: s.widthPx });
  }
  const flaps: Ring[] = [];
  for (const f of exec.flaps) {
    if (Math.sign(sideOf(f[0])) !== halfSide) continue;
    flaps.push(f);
    const m = f.map(mirror);
    if (signedArea(m) < 0) m.reverse();
    flaps.push(m);
  }
  const events: ExecEvent[] = [];
  for (const e of exec.events) {
    if (mod(e.a - A, P) > uB) continue;
    events.push(e);
    const q = mirror([e.x, e.y]);
    events.push({ kind: e.kind, a: mod(A - (mod(e.a - A, P) * back) / uB, P), x: q[0], y: q[1] });
  }
  events.push({ kind: 'foldStep', a: A, x: half[0][0], y: half[0][1] }, { kind: 'foldStep', a: B, x: half[half.length - 1][0], y: half[half.length - 1][1] });
  const out: ExecRing = {
    pts,
    arcs: Float64Array.from(arcs),
    slits,
    flaps,
    events,
    start: half[0],
    startNormal: exec.startNormal,
    perimeterMm: P,
    evalAt: exec.evalAt,
    snips: exec.snips,
    restarts: exec.restarts,
  };
  return { technique: 'fold', exec: out, fold: { aMm: A, bMm: B }, eScale };
}

/** Does the polyline properly cross the ring (bounding boxes first)? */
function polylineCrossesRing(pl: readonly Vec2[], ring: readonly Vec2[]): boolean {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pl) {
    if (q[0] < x0) x0 = q[0];
    if (q[1] < y0) y0 = q[1];
    if (q[0] > x1) x1 = q[0];
    if (q[1] > y1) y1 = q[1];
  }
  const n = ring.length;
  for (let j = 0; j < n; j++) {
    const c = ring[j], d = ring[(j + 1) % n];
    if (Math.max(c[0], d[0]) < x0 || Math.min(c[0], d[0]) > x1 || Math.max(c[1], d[1]) < y0 || Math.min(c[1], d[1]) > y1) continue;
    for (let i = 0; i + 1 < pl.length; i++) if (segmentIntersection(pl[i], pl[i + 1], c, d)) return true;
  }
  return false;
}

export interface HoleMarks {
  slits: Slit[];
  creases: Crease[];
  events: ExecEvent[];
}

export interface HoleMarkOpts {
  plan: ScissorsPlan;
  ringIndex: number;
  p: SnipParams;
  pxPerMm: number;
  index: PlanIndex;
  hole: HoleExec;
  /** Final (post-checked) cut rings, indexed like plan.rings. */
  finalRings: readonly (Ring | undefined)[];
}

/**
 * The marks of one hole, computed on the FINAL rings (after the crossing post-check): the access slit of a slit
 * hole, a pierce's entry tick, a fold's crease.
 */
export function holeMarks(o: HoleMarkOpts): HoleMarks {
  const hp = holePlanOf(o.plan, o.ringIndex);
  const mm = o.pxPerMm;
  const p = o.p;
  const R = o.plan.rings[o.ringIndex];
  const ex = o.hole.exec;
  const slits: Slit[] = [];
  const creases: Crease[] = [];
  const events: ExecEvent[] = [];
  const rng = new Rng(hash32(hp.seed, 0x3a7c));
  // lettering (cut on the line, designed or traced): access slits stay hairlines (G12)
  const lettering = o.plan.smallWork || Math.abs(o.plan.marginMm) < 0.5;
  const hairline = lerp(0.12, 0.06, p.r);
  const own = o.finalRings[o.ringIndex] ?? ex.pts;
  const loopStart = nearestOnRing(own, ex.start[0], ex.start[1]);

  if (o.hole.technique === 'slit') {
    const ti = hp.slitTo ?? hp.outerIndex;
    const target = o.finalRings[ti];
    const planTarget = o.plan.rings[ti]?.pts;
    if (target && target.length >= 3) {
      let dir: Vec2 = hp.slitDir ?? [-ex.startNormal[0], -ex.startNormal[1]];
      const dl = Math.hypot(dir[0], dir[1]) || 1;
      dir = [dir[0] / dl, dir[1] / dl];
      const anchor = hp.slitAnchor !== undefined && hp.slitAnchor >= 0 && hp.slitAnchor < R.pts.length ? R.pts[hp.slitAnchor] : loopStart;
      const planWall = planTarget ? rayToPolyline(planTarget, true, anchor[0], anchor[1], dir[0], dir[1]) : Infinity;
      const hitT = rayToPolyline(target, true, loopStart[0], loopStart[1], dir[0], dir[1]);
      const limit = Number.isFinite(planWall) ? 1.5 * planWall + 0.5 * mm : 8 * mm;
      const H: Vec2 = Number.isFinite(hitT) && hitT <= limit ? [loopStart[0] + dir[0] * hitT, loopStart[1] + dir[1] * hitT] : nearestOnRing(target, loopStart[0], loopStart[1]);
      const vx = loopStart[0] - H[0], vy = loopStart[1] - H[1];
      const L = Math.hypot(vx, vy);
      if (L > 0.12 * mm) {
        const ux = vx / L, uy = vy / L;
        const inset = Math.min(0.03 * mm, 0.2 * L);
        const a: Vec2 = [H[0] + ux * inset, H[1] + uy * inset];
        const b: Vec2 = [loopStart[0] - ux * inset, loopStart[1] - uy * inset];
        // cut in 1, 2 or 4 snips (F8): small bends at the joins, more for small hands; the ends stay on both rings
        // (5 points in every case: the joins sit on the samples)
        const nSn = L / mm > 4 && p.h > 0 ? (L / mm > 10 && rng.chance(0.4) ? 4 : 2) : 1;
        const bendMax = (lettering ? 0.4 : 1) * lerp(8, 2, p.r) * p.h * DEG;
        const pts: Vec2[] = [a];
        const nx = -uy, ny = ux;
        let off = 0;
        for (let s = 1; s < nSn; s++) {
          off += Math.tan(rng.range(-bendMax, bendMax)) * (L / nSn);
          const t = s / nSn;
          pts.push([lerp(a[0], b[0], t) + nx * off, lerp(a[1], b[1], t) + ny * off]);
        }
        pts.push(b);
        // densify to >= 5 points
        const dense: Vec2[] = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const q0 = pts[i - 1], q1 = pts[i];
          const m = Math.max(1, Math.round(4 / (pts.length - 1)));
          for (let j = 1; j <= m; j++) dense.push([lerp(q0[0], q1[0], j / m), lerp(q0[1], q1[1], j / m)]);
        }
        // never through another ring (R11): a slit that would cut into a neighbouring hole or island is skipped
        const others = o.finalRings.filter((r, i) => r && r.length >= 3 && i !== ti && i !== o.ringIndex) as Ring[];
        const hits = others.some((r) => polylineCrossesRing(dense, r));
        if (!hits) {
          const gape = !lettering && p.h > 0 && rng.chance(0.3);
          const width = gape ? rng.range(0.1, 0.5) : hairline;
          slits.push({ points: dense, widthPx: width * mm });
          events.push({ kind: 'accessSlit', a: 0, x: H[0], y: H[1] });
        }
      }
    }
  } else if (o.hole.technique === 'pierce') {
    if (p.entryTick > 0 && rng.chance(p.entryTick)) {
      // the approach cut ran on into the paper where it met the line
      const nx = -ex.startNormal[0], ny = -ex.startNormal[1];
      const t = Math.hypot(nx, ny) > 0.5 ? [nx, ny] : [0, 0];
      // the wall behind the start, from the nearest plan vertex
      let vj = 0, bd = Infinity;
      for (let j = 0; j < R.pts.length; j++) {
        const d = (R.pts[j][0] - loopStart[0]) ** 2 + (R.pts[j][1] - loopStart[1]) ** 2;
        if (d < bd) {
          bd = d;
          vj = j;
        }
      }
      const wall = o.index.ray(R.pts[vj][0], R.pts[vj][1], t[0], t[1], 6 * mm, o.ringIndex, vj) / mm;
      const len = Math.min(rng.range(0.3, 1.2), 0.4 * wall);
      if (len > 0.08 && (t[0] !== 0 || t[1] !== 0)) {
        const ang = rng.range(-25, 25) * DEG;
        const c = Math.cos(ang), s = Math.sin(ang);
        const dx = t[0] * c - t[1] * s, dy = t[0] * s + t[1] * c;
        const pts: Vec2[] = [];
        for (let i = 0; i <= 3; i++) pts.push([loopStart[0] + dx * len * mm * (i / 3), loopStart[1] + dy * len * mm * (i / 3)]);
        slits.push({ points: pts, widthPx: hairline * mm });
        events.push({ kind: 'entryTick', a: 0, x: loopStart[0], y: loopStart[1] });
      }
    }
  } else if (o.hole.technique === 'fold' && hp.fold) {
    const ax = hp.fold;
    const outer = o.finalRings[hp.outerIndex];
    // extent of the hole along the axis
    let tmin = Infinity, tmax = -Infinity;
    for (const q of R.pts) {
      const t = (q[0] - ax.p[0]) * ax.d[0] + (q[1] - ax.p[1]) * ax.d[1];
      if (t < tmin) tmin = t;
      if (t > tmax) tmax = t;
    }
    const cx = ax.p[0] + ax.d[0] * ((tmin + tmax) / 2), cy = ax.p[1] + ax.d[1] * ((tmin + tmax) / 2);
    const toEdge = (sgn: number): number => (outer ? rayToPolyline(outer, true, cx, cy, ax.d[0] * sgn, ax.d[1] * sgn) : Infinity);
    const half = (tmax - tmin) / 2;
    let t0: number, t1: number, strength: number;
    if (ax.across) {
      const e0 = toEdge(-1), e1 = toEdge(1);
      t0 = -(Number.isFinite(e0) ? e0 : half + 15 * mm);
      t1 = Number.isFinite(e1) ? e1 : half + 15 * mm;
      strength = rng.range(0.25, 0.4);
    } else {
      const e0 = toEdge(-1), e1 = toEdge(1);
      t0 = -Math.min(half + rng.range(5, 15) * mm, Number.isFinite(e0) ? e0 : Infinity);
      t1 = Math.min(half + rng.range(5, 15) * mm, Number.isFinite(e1) ? e1 : Infinity);
      strength = rng.range(0.15, 0.25);
    }
    creases.push({ a: [cx + ax.d[0] * t0, cy + ax.d[1] * t0], b: [cx + ax.d[0] * t1, cy + ax.d[1] * t1], strength });
    events.push({ kind: 'foldCrease', a: 0, x: cx, y: cy });
  }
  return { slits, creases, events };
}

