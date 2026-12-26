/**
 * Ordinary scissors (v2): the hand executes the scissors plan (the scissors v2 design notes (not in repo)
 * sections 5, 6 and 8). OWNER: scissors-execute.
 *
 *   plan.ts (what the hand intends)  ->  snips.ts (facets, drift, snips, joins, regrips, corners, mistakes)
 *                                    ->  holes.ts (pierce / slit / fold, with their marks)
 *
 * scissorsCutPlan runs every plan ring through the executor, places the piece's gross excursions from one shared
 * pool, re-executes any span where two cut rings would cross (lateral error halved, then the plan line), cleans the
 * rings and adds the hole marks on the final rings. Output: rings (outers positive, holes negative), slits
 * (overcuts, accidental snips, ticks, access slits), creases (fold holes) and flaps (folded-over lips); meta ev.*,
 * holes.*, ladder and r; event positions to ctx.debug.events.
 */
import type { Vec2 } from '../model/types';
import type { CutResult } from '../build/types';
import { dedupe, normalizeOrientation, pointInRings, removeSelfIntersections, resample, segmentIntersection, signedArea, type Ring } from '../geometry/polygon';
import type { ToolContext } from './context';
import { atLevel, beyondHumanScale, beyondPhysicsScale, grossAmplitudeScale, grossCandidates, grossCount, grossHalfBandMm, hash32, hashU01, keepCandidate, ladderToResearch } from './scale';
import { PK_MITRE, PK_RUN, PK_V, type HolePlan, type PlanRing, type ScissorsPlan } from './planTypes';
import { executeRing, nearestOnRing, PlanIndex, snipParams, dropHanging, type DampSpan, type ExecEvent, type ExecRing, type GrossEvent, type SnipParams } from './snips';
import { executeHole, holeMarks, holePlanOf, type HoleExec } from './holes';

const GROSS_POOL = 64;
const GROSS_MIN_PERIMETER_MM = Math.PI * 15;

/** Perimeter (mm) of a plan ring. */
export function planRingPerimeterMm(R: PlanRing, pxPerMm: number): number {
  const n = R.pts.length;
  if (n < 2) return 0;
  return R.arcMm[n - 1] + Math.hypot(R.pts[0][0] - R.pts[n - 1][0], R.pts[0][1] - R.pts[n - 1][1]) / pxPerMm;
}

/** The snip parameters of one cut (ladder conversions from the plan, roughness, paper, blade). */
export function scissorsSnipParams(plan: ScissorsPlan, ctx: ToolContext): SnipParams {
  return snipParams({
    ladder: plan.ladder,
    r: plan.r,
    human: plan.human,
    physics: plan.physics,
    rough: ctx.rough,
    paper: ctx.paper.id,
    thicknessMm: ctx.look?.paper?.thicknessMm ?? ctx.paper.thicknessMm ?? 0.1,
    sharpness: ctx.bladeSharpness,
  });
}

/**
 * Gross excursions (section 5.5): one candidate pool over the concatenated rings whose own perimeter is >= pi 15 mm,
 * kept by the contract's grossCount (0 at God-like), each moved to the most awkward vertex within +-1/128 of its
 * position on the same ring.
 */
export function grossPool(plan: ScissorsPlan, p: SnipParams, seed: number, pxPerMm: number): Map<number, GrossEvent[]> {
  const out = new Map<number, GrossEvent[]>();
  const pool: { ri: number; P: number; a0: number }[] = [];
  let Pg = 0;
  const order = plan.rings.map((R, i) => ({ R, i })).sort((u, v) => u.R.rank - v.R.rank || u.i - v.i);
  for (const { R, i } of order) {
    const P = planRingPerimeterMm(R, pxPerMm);
    if (P < GROSS_MIN_PERIMETER_MM || R.pts.length < 4) continue;
    pool.push({ ri: i, P, a0: Pg });
    Pg += P;
  }
  if (!pool.length || Pg <= 0) return out;
  // (the share of them that is kept: clean strokes seldom cross each other, so few are lost to the crossing check any more; the owner's
  // number of about 1.5 in 100 mm at the kid levels is what is seen on the finished cut)
  const count = grossCount(Pg, plan.r, plan.ladder) * atLevel(plan.ladder, [0.5, 0.58, 0.72, 1, 1, 1, 1]);
  if (!(count > 0)) return out;
  const gseed = hash32(seed, 0x67726f73);
  const hb = grossHalfBandMm('scissors', plan.r) * grossAmplitudeScale(Math.max(1, plan.sizeMm));
  const cands = grossCandidates(gseed, GROSS_POOL);
  // small rings (blind-judge F2): at most one smooth bow per ~60 mm of outline, never a row of short bumps
  const perRing = new Map<number, number>();
  cands.forEach((c, ci) => {
    if (!keepCandidate(c.u, count, GROSS_POOL)) return;
    const at = c.t * Pg;
    let seg = pool[pool.length - 1];
    for (const s of pool) if (at >= s.a0 && at < s.a0 + s.P) seg = s;
    const small = seg.P < 150;
    if (small) {
      const used = perRing.get(seg.ri) ?? 0;
      if (used >= Math.max(1, Math.round(seg.P / 60))) return;
      perRing.set(seg.ri, used + 1);
    }
    const R = plan.rings[seg.ri];
    const a = at - seg.a0;
    const win = Pg / 128;
    // the most awkward plan vertex within the window, on this ring
    let best = -1, bestA = -1;
    for (let j = 0; j < R.pts.length; j++) {
      let d = Math.abs(R.arcMm[j] - a);
      d = Math.min(d, seg.P - d);
      if (d > win) continue;
      if (R.awkward[j] > bestA) {
        bestA = R.awkward[j];
        best = j;
      }
    }
    const aa = best >= 0 ? R.arcMm[best] : a;
    const amp = hb * (0.4 + 0.6 * c.shape);
    let len = amp * (3 + 3 * hashU01(gseed, 1000 + ci));
    // a small piece's wander is one low-frequency bow over 15-25 % of its outline
    if (small) len = Math.max(len, (0.15 + 0.1 * hashU01(gseed, 3000 + ci)) * seg.P);
    const u = hashU01(gseed, 2000 + ci);
    let type: GrossEvent['type'];
    if (p.ladder < 0.375) type = u < 0.6 ? 'out' : u < 0.85 + 0.28 * p.ladder ? 'in' : 'lurch';
    else type = u < 0.6 / 0.85 ? 'out' : 'in';
    const list = out.get(seg.ri) ?? [];
    list.push({ a: aa, ampMm: amp, lenMm: Math.max(1, len), type });
    out.set(seg.ri, list);
  });
  return out;
}

interface Crossing {
  ri: number;
  a: number;
  /** A ring crossing itself (else two rings crossing). */
  self: boolean;
}

/** Grid-hashed segment test across (and within) the executed rings: the plan arcs of every crossing. */
export function findCrossings(rings: readonly (readonly Vec2[])[], arcs: readonly Float64Array[], cellPx: number): Crossing[] {
  type Seg = { ri: number; i: number };
  const segs: Seg[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  rings.forEach((r, ri) => {
    for (let i = 0; i < r.length; i++) {
      segs.push({ ri, i });
      const q = r[i];
      if (q[0] < x0) x0 = q[0];
      if (q[1] < y0) y0 = q[1];
      if (q[0] > x1) x1 = q[0];
      if (q[1] > y1) y1 = q[1];
    }
  });
  if (!segs.length) return [];
  const c = Math.max(cellPx, Math.max(x1 - x0, y1 - y0) / 512, 1e-6);
  const gw = Math.ceil((x1 - x0) / c) + 1;
  const grid = new Map<number, number[]>();
  segs.forEach((s, si) => {
    const r = rings[s.ri];
    const a = r[s.i], b = r[(s.i + 1) % r.length];
    const cx0 = Math.floor((Math.min(a[0], b[0]) - x0) / c), cx1 = Math.floor((Math.max(a[0], b[0]) - x0) / c);
    const cy0 = Math.floor((Math.min(a[1], b[1]) - y0) / c), cy1 = Math.floor((Math.max(a[1], b[1]) - y0) / c);
    for (let y = cy0; y <= cy1; y++)
      for (let x = cx0; x <= cx1; x++) {
        const k = y * gw + x;
        const l = grid.get(k);
        if (l) l.push(si);
        else grid.set(k, [si]);
      }
  });
  const out: Crossing[] = [];
  const seen = new Set<number>();
  for (const list of grid.values()) {
    for (let p = 0; p < list.length; p++)
      for (let q = p + 1; q < list.length; q++) {
        const sa = segs[list[p]], sb = segs[list[q]];
        const ia = list[p], ib = list[q];
        const key = ia < ib ? ia * segs.length + ib : ib * segs.length + ia;
        if (seen.has(key)) continue;
        seen.add(key);
        if (sa.ri === sb.ri) {
          const m = rings[sa.ri].length;
          const d = Math.abs(sa.i - sb.i);
          if (d <= 1 || d >= m - 1) continue;
        }
        const ra = rings[sa.ri], rb = rings[sb.ri];
        const hit = segmentIntersection(ra[sa.i], ra[(sa.i + 1) % ra.length], rb[sb.i], rb[(sb.i + 1) % rb.length]);
        if (!hit) continue;
        const self = sa.ri === sb.ri;
        out.push({ ri: sa.ri, a: arcs[sa.ri][sa.i], self }, { ri: sb.ri, a: arcs[sb.ri][sb.i], self });
      }
  }
  return out;
}

/** A ring's final clean-up: dedupe, no self-intersections, the plan ring's orientation, >= 3 points. */
function cleanRing(pts: readonly Vec2[], positive: boolean, pxPerMm: number): Ring | null {
  let r = dedupe(pts, 0.01 * pxPerMm, true);
  if (r.length < 3) return null;
  r = removeSelfIntersections(r, 400);
  if (r.length < 3) return null;
  if (signedArea(r) >= 0 !== positive) r = r.slice().reverse();
  return r;
}

/**
 * Moves a slit so that it starts on its ring's final edge and shortens it (keeping its start) until the tip and the
 * middle lie inside the paper. Null if nothing of it would stay inside.
 */
function settleSlit(sl: CutResult['slits'][number], own: Ring, all: readonly Ring[], mm: number): CutResult['slits'][number] | null {
  const p0 = sl.points[0];
  const a = nearestOnRing(own, p0[0], p0[1]);
  const dx = a[0] - p0[0], dy = a[1] - p0[1];
  let pts: Vec2[] = sl.points.map((q) => [q[0] + dx, q[1] + dy]);
  // a mistake slit never runs (nearly) into another ring: its tip stays >= .6 mm off every other ring (else it would
  // read as an access cut, and in lettering it would cut a counter's wall through)
  const others = all.filter((r) => r !== own);
  const boxes = others.map((r) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of r) {
      if (q[0] < x0) x0 = q[0];
      if (q[1] < y0) y0 = q[1];
      if (q[0] > x1) x1 = q[0];
      if (q[1] > y1) y1 = q[1];
    }
    return [x0, y0, x1, y1];
  });
  const nearOther = (t: Vec2): boolean => {
    const lim = 0.6 * mm, lim2 = lim * lim;
    for (let i = 0; i < others.length; i++) {
      const b = boxes[i];
      if (t[0] < b[0] - lim || t[0] > b[2] + lim || t[1] < b[1] - lim || t[1] > b[3] + lim) continue;
      const r = others[i];
      const q = nearestOnRing(r, t[0], t[1]);
      if ((q[0] - t[0]) ** 2 + (q[1] - t[1]) ** 2 < lim2) return true;
    }
    return false;
  };
  const ok = (ps: readonly Vec2[]) => {
    const t = ps[ps.length - 1], m = ps[Math.floor(ps.length / 2)];
    return pointInRings(t[0], t[1], all) && pointInRings(m[0], m[1], all) && !nearOther(t);
  };
  for (let it = 0; it < 8 && !ok(pts); it++) pts = pts.map((q) => [a[0] + (q[0] - a[0]) * 0.75, a[1] + (q[1] - a[1]) * 0.75]);
  return ok(pts) ? { points: pts, widthPx: sl.widthPx } : null;
}

/** Reverses a plan ring (every per-vertex array), arcs recomputed from the new start. */
function reversePlanRing(R: PlanRing, mm: number): PlanRing {
  const n = R.pts.length;
  const idx = (i: number) => (n - i) % n; // keeps vertex 0 first
  const pts: Ring = [];
  const kind = new Uint8Array(n), turnDeg = new Float32Array(n), radiusMm = new Float32Array(n), awkward = new Float32Array(n), floorMm = new Float32Array(n), arcMm = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = idx(i);
    pts.push(R.pts[j]);
    kind[i] = R.kind[j];
    turnDeg[i] = R.turnDeg[j];
    radiusMm[i] = R.radiusMm[j];
    awkward[i] = R.awkward[j];
    floorMm[i] = R.floorMm[j];
    if (i > 0) arcMm[i] = arcMm[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / mm;
  }
  const hole = R.hole && R.hole.slitAnchor !== undefined ? { ...R.hole, slitAnchor: idx(R.hole.slitAnchor) } : R.hole;
  return { ...R, pts, kind, turnDeg, radiusMm, awkward, floorMm, arcMm, hole };
}

/**
 * Plan rings as the executor needs them: holes (R.hole) negative, outers positive, nothing degenerate (< 4 points or
 * under .05 mm2). Rings dropped here are not cut.
 */
function saneRings(plan: ScissorsPlan, mm: number): ScissorsPlan {
  let changed = false;
  const rings: PlanRing[] = [];
  const remap = new Map<number, number>();
  plan.rings.forEach((R, i) => {
    const a = signedArea(R.pts);
    if (R.pts.length < 4 || Math.abs(a) < 0.05 * mm * mm) {
      changed = true;
      return;
    }
    const wantNeg = R.hole ? true : a < 0;
    remap.set(i, rings.length);
    if (a < 0 !== wantNeg) {
      changed = true;
      rings.push(reversePlanRing(R, mm));
    } else rings.push(R);
  });
  if (!changed) return plan;
  const fix = (i: number | undefined) => (i === undefined ? undefined : remap.get(i) ?? 0);
  for (let k = 0; k < rings.length; k++) {
    const h = rings[k].hole;
    if (h) rings[k] = { ...rings[k], hole: { ...h, outerIndex: fix(h.outerIndex) ?? 0, slitTo: fix(h.slitTo) } };
  }
  return { ...plan, rings };
}

/**
 * Cuts a piece along its scissors plan. Deterministic: every random draw comes from hash streams keyed by
 * (ctx.seed, purpose, ring rank, arc cell) or the hole's marks seed.
 */
export function scissorsCutPlan(plan0: ScissorsPlan, ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const plan = saneRings(plan0, mm);
  const p = scissorsSnipParams(plan, ctx);
  const n = plan.rings.length;
  const index = new PlanIndex(plan.rings.map((R) => R.pts), Math.max(1, 1.5 * mm));
  const gross = grossPool(plan, p, ctx.seed, mm);
  const ringSeed = plan.rings.map((R) => hash32(hash32(ctx.seed, 0x5c155), R.rank));
  const isHole = plan.rings.map((R) => signedArea(R.pts) < 0);
  const damp: DampSpan[][] = plan.rings.map(() => []);
  const execs: (ExecRing | null)[] = new Array(n).fill(null);
  const holeEx: (HoleExec | null)[] = new Array(n).fill(null);

  const run = (i: number): void => {
    const R = plan.rings[i];
    if (R.pts.length < 3) {
      execs[i] = null;
      return;
    }
    if (isHole[i]) {
      const h = executeHole({ plan, ringIndex: i, p, pxPerMm: mm, seed: ringSeed[i], index, gross: gross.get(i), damp: damp[i] });
      holeEx[i] = h;
      execs[i] = h.exec;
    } else execs[i] = executeRing({ plan, ringIndex: i, p, pxPerMm: mm, seed: ringSeed[i], index, gross: gross.get(i), damp: damp[i] });
  };
  for (let i = 0; i < n; i++) run(i);

  // post-check: re-execute crossing spans with e halved, then on the plan line
  for (const k of [0.5, 0]) {
    const live = execs.map((e, i) => ({ e, i })).filter((x) => x.e && x.e.pts.length >= 3) as { e: ExecRing; i: number }[];
    const cr = findCrossings(
      live.map((x) => x.e.pts),
      live.map((x) => x.e.arcs),
      Math.max(1, 1.5 * mm),
    );
    if (!cr.some((c) => !(c.self && holeEx[live[c.ri].i]?.technique === 'fold'))) break;
    const touched = new Set<number>();
    for (const c of cr) {
      const i = live[c.ri].i;
      const P = planRingPerimeterMm(plan.rings[i], mm);
      const half = Math.max(3, 0.5 * p.ell);
      if (holeEx[i]?.technique === 'fold') {
        // the two layers meet at the fold with a step: their small loops are cleaned, not re-cut
        if (c.self) continue;
        damp[i].push({ a0: 0, a1: P + 1, k });
      }
      else damp[i].push({ a0: c.a - half, a1: c.a + half, k });
      touched.add(i);
    }
    for (const i of touched) run(i);
  }
  // final validation (R3): a crossing BETWEEN rings that survived the damping puts the rings involved on the plan
  // line; a hole that still crosses is filled (self-crossings are cleaned below)
  {
    const ringCross = (): Set<number> => {
      const live = execs.map((e, i) => ({ e, i })).filter((x) => x.e && x.e.pts.length >= 3) as { e: ExecRing; i: number }[];
      const cr = findCrossings(
        live.map((x) => x.e.pts),
        live.map((x) => x.e.arcs),
        Math.max(1, 1.5 * mm),
      );
      const bad = new Set<number>();
      for (const c of cr) if (!c.self) bad.add(live[c.ri].i);
      return bad;
    };
    const bad = ringCross();
    if (bad.size) {
      for (const i of bad) {
        damp[i] = [{ a0: -1, a1: planRingPerimeterMm(plan.rings[i], mm) + 1, k: 0 }];
        run(i);
      }
      for (const i of ringCross())
        if (isHole[i]) {
          execs[i] = null;
          holeEx[i] = null;
        }
    }
  }

  // final rings
  const finalRings: (Ring | undefined)[] = new Array(n).fill(undefined);
  for (let i = 0; i < n; i++) {
    const e = execs[i];
    if (!e) continue;
    const r = cleanRing(e.pts, !isHole[i], mm);
    // (pieces made from now on, drawV 3: what hangs by a hair comes off)
    if (r) finalRings[i] = ctx.look?.cut.tagsFall && !isHole[i] ? dropHanging(r, mm) : r;
  }
  const rings: Ring[] = [];
  const slits: CutResult['slits'] = [];
  const creases: CutResult['creases'] = [];
  const flaps: Ring[] = [];
  const events: ExecEvent[] = [];
  let snips = 0, restarts = 0;
  const holeCount = { slit: 0, pierce: 0, fold: 0 };
  const pending: { s: CutResult['slits'][number]; own: Ring }[] = [];
  for (let i = 0; i < n; i++) {
    const r = finalRings[i];
    const e = execs[i];
    if (!r || !e) continue;
    rings.push(r);
    snips += e.snips;
    restarts += e.restarts;
    for (const s of e.slits) pending.push({ s, own: r });
    for (const f of e.flaps) flaps.push(f);
    for (const ev of e.events) events.push(ev);
    const h = holeEx[i];
    if (h) {
      holeCount[h.technique]++;
      const m = holeMarks({ plan, ringIndex: i, p, pxPerMm: mm, index, hole: h, finalRings });
      for (const s of m.slits) slits.push(s);
      for (const c of m.creases) creases.push(c);
      for (const ev of m.events) events.push(ev);
    }
  }
  // the executor's slits start where the line was when they were cut: settle them on the final edge, tips inside
  for (const { s, own } of pending) {
    const q = settleSlit(s, own, rings, mm);
    if (q) slits.push(q);
  }

  // gross events (meta, and debug: 'gross' at the centre with spanMm = its arc extent)
  let grossN = 0;
  const debugExtra: { kind: string; x: number; y: number; spanMm: number }[] = [];
  for (const [ri, list] of gross) {
    const e = execs[ri];
    if (!e) continue;
    for (const g of list) {
      if (damp[ri].some((d) => d.k < 1 && g.a >= d.a0 && g.a <= d.a1)) continue;
      grossN++;
      const c = e.evalAt(g.a);
      debugExtra.push({ kind: 'gross', x: c[0], y: c[1], spanMm: g.lenMm });
    }
  }

  const meta: Record<string, number> = {
    ladder: plan.ladder,
    r: plan.r,
    'ev.snips': snips,
    'ev.restart': restarts,
    'ev.gross': grossN,
  };
  const KINDS = ['chop', 'round', 'tornTag', 'overcut', 'undershoot', 'hangnail', 'notch', 'chew', 'overshoot', 'accidental', 'refineJog', 'lip', 'jog', 'kink', 'tornStretch', 'lurch', 'closure', 'entryTick', 'accessSlit', 'foldCrease'];
  for (const k of KINDS) meta['ev.' + k] = 0;
  for (const ev of events) if (('ev.' + ev.kind) in meta) meta['ev.' + ev.kind]++;
  const hs = plan.holeStats;
  meta['holes.subject'] = hs?.subject ?? 0;
  meta['holes.cut'] = hs?.cut ?? holeCount.slit + holeCount.pierce + holeCount.fold;
  meta['holes.filled'] = hs?.filled ?? 0;
  meta['holes.filledSmall'] = hs?.filledSmall ?? 0;
  meta['holes.wallFilled'] = hs?.wallFilled ?? 0;
  meta['holes.slit'] = holeCount.slit;
  meta['holes.pierce'] = holeCount.pierce;
  meta['holes.fold'] = holeCount.fold;

  if (ctx.debug) {
    for (const ev of events) ctx.debug.events.push({ kind: ev.kind, x: ev.x, y: ev.y });
    for (const ev of debugExtra) ctx.debug.events.push(ev);
  }
  return { rings, slits, creases, flaps, meta };
}

// ---------------------------------------------------------------------------------------------------------------
// A plan from ready rings (tests, tools and the harness before plan.ts lands)
// ---------------------------------------------------------------------------------------------------------------

export interface PlanFromRingsOptions {
  pxPerMm: number;
  ladder: number;
  /** Requested margin (mm); the rings are taken as the plan line, the subject lies marginMm inside. */
  marginMm?: number;
  subject?: Ring[];
  designed?: boolean;
  grainAngle?: number;
  anisotropy?: number;
  featureMm?: number;
  smallWork?: boolean;
  /** Awkwardness A for every vertex (default .25, a typical outline). */
  awkward?: number;
  /** Hole plans by ring index (holes without one are pierced). */
  holes?: Record<number, Partial<HolePlan>>;
  /** Corner threshold (deg, default 25). */
  cornerDeg?: number;
}

/**
 * A crude ScissorsPlan from ready rings: resampled at min(.5 mm, featureMm / 6) >= .1 mm, convex corners as
 * mitres and concave ones as V bottoms, radii from the local turning, constant awkwardness, floor = margin.
 */
export function planFromRings(input: readonly Ring[], o: PlanFromRingsOptions): ScissorsPlan {
  const mm = o.pxPerMm;
  const ladder = Math.min(1, Math.max(0, o.ladder));
  const feature = o.featureMm ?? Infinity;
  const spacing = Math.max(0.1, Math.min(0.5, feature / 6)) * mm;
  const cornerRad = ((o.cornerDeg ?? 25) * Math.PI) / 180;
  const oriented = normalizeOrientation(input.filter((r) => r.length >= 3) as Ring[]);
  const rings: PlanRing[] = [];
  oriented.forEach((ring, ri) => {
    const pts = resample(ring, spacing, true, o.cornerDeg ?? 25);
    const n = pts.length;
    const kind = new Uint8Array(n);
    const turnDeg = new Float32Array(n);
    const radiusMm = new Float32Array(n);
    const awkward = new Float32Array(n).fill(o.awkward ?? 0.25);
    const floorMm = new Float32Array(n).fill(o.marginMm ?? 0);
    const arcMm = new Float64Array(n);
    for (let j = 1; j < n; j++) arcMm[j] = arcMm[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]) / mm;
    const turn = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const a = pts[(j - 1 + n) % n], b = pts[j], c = pts[(j + 1) % n];
      const ax = b[0] - a[0], ay = b[1] - a[1], bx = c[0] - b[0], by = c[1] - b[1];
      turn[j] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    }
    // radius from the turning over +-1 mm; corners where one vertex turns more than the threshold
    const w = Math.max(1, Math.round((1 * mm) / spacing));
    const hole = signedArea(pts) < 0;
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = -w; k <= w; k++) s += turn[(j + k + n) % n];
      const len = ((2 * w + 1) * spacing) / mm;
      radiusMm[j] = Math.abs(s) > 1e-6 ? len / Math.abs(s) : Infinity;
      if (Math.abs(turn[j]) >= cornerRad) {
        // the paper lies on the same side of travel on outers (positive) and holes (negative): a positive turn is
        // a convex paper corner on both (hole corners are V bottoms of the paper)
        kind[j] = turn[j] > 0 ? PK_MITRE : PK_V;
        turnDeg[j] = (Math.abs(turn[j]) * 180) / Math.PI;
      } else kind[j] = PK_RUN;
    }
    const hp = o.holes?.[ri];
    const R: PlanRing = { pts, kind, turnDeg, radiusMm, awkward, floorMm, arcMm, rank: ri };
    if (hole) {
      const area = Math.abs(signedArea(pts)) / (mm * mm);
      R.hole = {
        technique: hp?.technique ?? 'pierce',
        diameterMm: hp?.diameterMm ?? 2 * Math.sqrt(area / Math.PI),
        designed: hp?.designed ?? !!o.designed,
        rank: hp?.rank ?? ri,
        seed: hp?.seed ?? hash32(0x401e, ri),
        outerIndex: hp?.outerIndex ?? 0,
        // the anchor was given on the input ring: the nearest vertex of the resampled one
        slitAnchor: hp?.slitAnchor !== undefined && input[ri]?.[hp.slitAnchor] ? nearestVertex(pts, input[ri][hp.slitAnchor]) : hp?.slitAnchor,
        slitDir: hp?.slitDir,
        slitTo: hp?.slitTo,
        fold: hp?.fold,
      };
    }
    rings.push(R);
  });
  let sizeMm = 0;
  for (const R of rings) {
    if (signedArea(R.pts) <= 0) continue;
    for (let i = 0; i < R.pts.length; i += 4)
      for (let j = i + 1; j < R.pts.length; j += 4) sizeMm = Math.max(sizeMm, Math.hypot(R.pts[i][0] - R.pts[j][0], R.pts[i][1] - R.pts[j][1]) / mm);
  }
  const index = new PlanIndex(rings.map((R) => R.pts), Math.max(1, 1.5 * mm));
  let perimeterMm = 0, grossPerimeterMm = 0;
  for (const R of rings) {
    const P = planRingPerimeterMm(R, mm);
    if (signedArea(R.pts) > 0) perimeterMm += P;
    if (P >= GROSS_MIN_PERIMETER_MM) grossPerimeterMm += P;
  }
  const holesN = rings.filter((R) => R.hole).length;
  return {
    rings,
    subject: o.subject ?? rings.map((R) => R.pts),
    designed: !!o.designed,
    sizeMm,
    perimeterMm,
    grossPerimeterMm,
    marginMm: o.marginMm ?? 0,
    aimMarginMm: o.marginMm ?? 0,
    ladder,
    r: ladderToResearch(ladder),
    human: beyondHumanScale(ladder),
    physics: beyondPhysicsScale(ladder),
    grainAngle: o.grainAngle ?? 0,
    anisotropy: o.anisotropy ?? 0.5,
    featureMm: feature,
    smallWork: !!o.smallWork,
    widthAt: (x, y, nx, ny, maxPx) => index.ray(x, y, nx, ny, maxPx, -1, -1),
    holeStats: { subject: holesN, cut: holesN, filled: 0, filledSmall: 0, wallFilled: 0 },
  };
}

function nearestVertex(pts: readonly Vec2[], q: Vec2): number {
  let best = 0, bd = Infinity;
  for (let j = 0; j < pts.length; j++) {
    const d = (pts[j][0] - q[0]) ** 2 + (pts[j][1] - q[1]) ** 2;
    if (d < bd) {
      bd = d;
      best = j;
    }
  }
  return best;
}

export { holePlanOf };
