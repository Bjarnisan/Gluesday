/**
 * Craft knife (X-Acto) on a cutting mat. Reference: references/02-knife-cuts; scissors v2 design section 9 (knife).
 *
 * Across the skill ladder (tables by level, scale.ts LEVELS; mistakes and jitter x human, limits x physics):
 *  - Daycare / Kindergarten: short stop-start strokes (3-8 mm) with steps (.3-1.5 mm) where the blade went in again,
 *    a wobbly hand (.4-.8 mm RMS at 3-8 mm) on a mean-reverting drift, gross wanders in a +-3 / +-2 mm band, stabs
 *    where strokes start, blade-drag torn tags (dull blade, more across the grain), double passes (slivers, steps),
 *    at least one hanging tab (a torn bridge) on pieces of 40 mm and more, overcuts at most concave corners
 *    (1.5-4 mm, sometimes into the subject), chopped / rounded corners, ruler slips, hacked holes.
 *  - Master paper artist: long clean drags, dev mean <= .08 / p95 <= .2 mm, rare short overcuts (<= .35 mm), no
 *    slivers / slips / torn bridges; a faint hand trace stays (high-pass RMS >= .02 mm).
 *  - God-like: exact mitred corners, no overcuts, no mistakes (beyondHumanScale = 0).
 * Every convex corner of a piece gets the same treatment (mitre, flat beyond the limit). Small work: lateral error
 * <= .35 x stroke, every event <= .4 x stroke.
 */
import type { Research } from '../model/skill';
import type { Vec2 } from '../model/types';
import type { CutResult } from '../build/types';
import { perimeter, signedArea, type Ring } from '../geometry/polygon';
import { analyze } from './path';
import { clipSlitsToPaper, strokeCut, type StrokeHand, type StrokeParams, type StrokeCutResult } from './strokes';
import { grainFactor, type ToolContext } from './context';
import { hashSeed, Rng } from '../util/random';
import { kitUse } from '../model/skillTasks';
import { dullness, grainAlong, grossAmplitudeScale, grossHalfBandMm, TOOL_FACTOR, roughFactor, type Level7 } from './scale';
import { EVENT_CAP_FRAC, grossPool, LATERAL_CAP_FRAC, row, toolSkill, type GrossEvent, type ToolSkill } from './toolRegion';

const D2R = Math.PI / 180;
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Blade micro-chatter floor (mm RMS, x physics): a God-like cut is exact on the line, not computer-perfect. */
export const KNIFE_FLOOR_MM = 0.008;

/** Straight stretches this long are cut along a ruler by a maker who reaches for one (model/skillTasks.ts kitUse): shorter ones freehand. */
export const RULER_MIN_MM = 30;
/** What a ruler leaves of the hand's error (the same quarter as the `knife.straight` task). */
export const RULER_KEEP = 0.25;

/** Knife tables by level (LEVELS 0 .. .75; God-like follows from the row kind). */
export const KNIFE = {
  lenMinMm: [3, 4, 6, 9, 12, 14, 15] as Level7, // F
  lenMaxMm: [8, 10, 14, 20, 26, 30, 32] as Level7, // F
  maxTurnDeg: [26, 23, 19, 15, 12, 10, 9] as Level7, // F
  steer: [0.45, 0.55, 0.65, 0.8, 0.92, 0.97, 0.985] as Level7, // Q
  endErrMm: [0.14, 0.11, 0.08, 0.04, 0.02, 0.012, 0.008] as Level7, // J
  stepMm: [0.9, 0.7, 0.5, 0.2, 0.08, 0.04, 0.025] as Level7, // J
  stepProb: [0.6, 0.55, 0.45, 0.3, 0.2, 0.14, 0.1] as Level7, // M
  bowMm: [0.07, 0.055, 0.04, 0.02, 0.01, 0.006, 0.004] as Level7, // J
  driftMm: [1, 0.78, 0.55, 0.33, 0.15, 0.085, 0.05] as Level7, // J (x size scale)
  driftEllMm: [10, 12, 14, 18, 22, 26, 30] as Level7, // F
  wobbleMm: [0.65, 0.55, 0.42, 0.22, 0.1, 0.06, 0.04] as Level7, // J (RMS)
  blotch: [0.8, 0.7, 0.6, 0.4, 0.2, 0.1, 0.05] as Level7, // J (uneven hand along the edge)
  tremorMm: [0.05, 0.045, 0.04, 0.03, 0.025, 0.023, 0.022] as Level7, // J (RMS at ~1.6 mm: physiological tremor during the drag)
  wobbleWlMm: [5, 5, 5, 5, 4.5, 4, 4] as Level7, // F
  stabPer100: [3, 2.5, 1.8, 0.8, 0.3, 0.1, 0] as Level7, // M
  stabMaxMm: [3, 2.6, 2.2, 1.4, 0.9, 0.6, 0.5] as Level7, // J
  tagLevel: [1, 1, 1, 0.7, 0.4, 0.15, 0] as Level7, // M (x dullness)
  tagHMm: [0.9, 0.8, 0.7, 0.5, 0.35, 0.3, 0.3] as Level7, // J
  doublePass: [0.45, 0.4, 0.35, 0.2, 0.08, 0.02, 0] as Level7, // M per straight run
  tabsPer100: [0.6, 0.5, 0.4, 0.15, 0.05, 0, 0] as Level7, // M
  slipsPer350: [1.2, 0.9, 0.6, 0.25, 0.08, 0, 0] as Level7, // M
  overcutP: [0.75, 0.68, 0.6, 0.4, 0.25, 0.16, 0.12] as Level7, // M
  overcutMinMm: [1.5, 1.2, 0.9, 0.5, 0.3, 0.2, 0.12] as Level7, // J
  overcutMaxMm: [4, 3.4, 2.6, 1.4, 0.7, 0.45, 0.35] as Level7, // J
  chop: [0.3, 0.25, 0.18, 0.08, 0.03, 0.01, 0] as Level7, // M
  chopMm: [2.5, 2.2, 1.8, 1.2, 0.7, 0.5, 0.4] as Level7, // J
  round: [0.25, 0.2, 0.15, 0.06, 0.02, 0, 0] as Level7, // M
  roundMm: [2.5, 2.2, 1.8, 1.2, 0.8, 0.6, 0.5] as Level7, // J
  spike: [0.2, 0.16, 0.12, 0.07, 0.04, 0.02, 0.01] as Level7, // M
  spikeMm: [0.5, 0.45, 0.4, 0.33, 0.28, 0.25, 0.25] as Level7, // J
  undercut: [0.3, 0.22, 0.15, 0.06, 0.02, 0, 0] as Level7, // M
  undercutMm: [2, 1.6, 1.2, 0.8, 0.5, 0.4, 0.3] as Level7, // J
  jag: [0.08, 0.06, 0.04, 0.02, 0.01, 0, 0] as Level7, // M
  holeHack: [1, 1, 0.8, 0.4, 0.1, 0, 0] as Level7, // M
};

/**
 * How a slipping blade cuts (CutParams.v 2): Daycare and Kindergarten leave clean edges, long straight or gently curved runs,
 * overshoots as clean slits and restarts that miss by a millimetre or two; no fine ragged wobble, tags, stabs or slivers.
 * From Weekend crafter up the tables are the same.
 */
const low = (of: Level7, a: number, b: number, c: number, d: number): Level7 => [a, b, c, d, of[4], of[5], of[6]] as Level7;
export const KNIFE_SLIP: typeof KNIFE = {
  ...KNIFE,
  lenMinMm: low(KNIFE.lenMinMm, 9, 10, 10, 11),
  lenMaxMm: low(KNIFE.lenMaxMm, 26, 26, 26, 26),
  maxTurnDeg: low(KNIFE.maxTurnDeg, 34, 29, 24, 18),
  stepMm: low(KNIFE.stepMm, 1.5, 1.2, 0.9, 0.4),
  bowMm: low(KNIFE.bowMm, 0.03, 0.025, 0.02, 0.02),
  driftMm: low(KNIFE.driftMm, 0.8, 0.6, 0.45, 0.32),
  driftEllMm: low(KNIFE.driftEllMm, 22, 22, 22, 22),
  wobbleMm: low(KNIFE.wobbleMm, 0.07, 0.06, 0.05, 0.08),
  tremorMm: low(KNIFE.tremorMm, 0.02, 0.02, 0.02, 0.028),
  blotch: low(KNIFE.blotch, 0.1, 0.1, 0.1, 0.25),
  stabPer100: low(KNIFE.stabPer100, 0, 0, 0, 0.4),
  tagLevel: low(KNIFE.tagLevel, 0, 0, 0, 0.35),
  doublePass: low(KNIFE.doublePass, 0, 0, 0, 0.1),
  tabsPer100: low(KNIFE.tabsPer100, 0, 0, 0, 0.08),
  slipsPer350: low(KNIFE.slipsPer350, 0, 0, 0, 0.12),
  jag: low(KNIFE.jag, 0, 0, 0, 0.01),
  spike: low(KNIFE.spike, 0, 0, 0, 0.05),
  round: low(KNIFE.round, 0, 0, 0, 0.03),
  holeHack: low(KNIFE.holeHack, 0, 0, 0, 0.2),
};

/** How much of the slow unevenness a slipping blade keeps (CutParams.v 2): .3 at Daycare and Kindergarten, all from Weekend crafter up (ladder values). */
export const slipCalm = (ladder: number): number => 0.3 + 0.7 * Math.min(1, Math.max(0, (ladder - 0.25) / 0.25));

/** Legacy-compatible parameters (research index r; kept for callers that only know r). */
export function knifeParams(skill: Research, rough: number, mm: number, marginMm: number, k: ToolSkill = toolSkill({ skill }), T: typeof KNIFE = KNIFE): StrokeParams {
  const rf = roughFactor(rough);
  const J = (v: Level7) => row(k, 'J', v) * rf;
  const M = (v: Level7) => Math.min(1, row(k, 'M', v));
  const F = (v: Level7) => row(k, 'F', v);
  const oMin = J(T.overcutMinMm), oMax = Math.max(oMin, J(T.overcutMaxMm));
  const pOver = M(T.overcutP);
  return {
    spacingPx: Math.max(0.5, 0.08 * mm),
    lenMin: F(T.lenMinMm) * mm,
    lenMax: F(T.lenMaxMm) * mm,
    maxTurn: F(T.maxTurnDeg) * D2R,
    steer: row(k, 'Q', T.steer, 1),
    endErrPx: J(T.endErrMm) * mm,
    endErrRho: 0.5,
    stepPx: J(T.stepMm) * mm,
    stepProb: M(T.stepProb),
    stepPersist: 0.3,
    bowPx: J(T.bowMm) * mm,
    biteProb: 0,
    biteDepthPx: [0, 0],
    jagProb: M(T.jag),
    jagHeightPx: [0.05 * mm, 0.2 * mm],
    // overshoot at concave facet kinks: the same blade overrun as at corners
    overshootProb: pOver * 0.6,
    overshootLenPx: [oMin * 0.6 * mm, oMax * 0.6 * mm],
    convex: { chamferProb: M(T.chop), chamferPx: [0.3 * J(T.chopMm) * mm, J(T.chopMm) * mm], spikeProb: M(T.spike), spikePx: [0.1 * mm, Math.max(0.1, J(T.spikeMm)) * mm] },
    concave: {
      // >= 60 % of concave corners overcut at the low end: P(in or out) = 1 - (1 - p)(1 - .3 p)
      slitInProb: pOver,
      slitOutProb: 0.3 * pOver,
      slitLenPx: [oMin * mm, oMax * mm],
      notchProb: 0,
      notchPx: [0, 0],
      filletProb: M(T.chop) * 0.3,
      filletPx: [0.2 * mm, 0.6 * mm],
    },
    undercut: { prob: M(T.undercut), lenPx: [0.3 * J(T.undercutMm) * mm, J(T.undercutMm) * mm], fibrePx: (0.05 + 0.07 * k.h * (1 - Math.min(1, k.s / 0.75))) * mm },
    slitWidthPx: (0.035 + 0.025 * k.h * (1 - Math.min(1, k.s / 0.75))) * mm,
    cornerWindowPx: Math.max(2.2 * Math.max(marginMm, 0.2) + 0.6, 1.2) * mm,
    cornerThreshold: 28 * D2R,
    miterProb: 1,
    miterLimitPx: (2 * Math.max(marginMm, 0.2) + 1.5) * mm,
    miterArcMaxPx: (1.6 * Math.max(marginMm, 0) + 0.5) * mm,
    miterTipRadiusPx: (Math.max(marginMm, 0) + 0.25) * mm,
    // a knife follows the line closely: small work never ends up more than ~0.75 mm outside the aimed path
    maxOutPx: 0.75 * mm,
  };
}

/** Size of the ring (mm): bounding-box diagonal. */
function ringSizeMm(ring: Ring, mm: number): number {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of ring) {
    if (q[0] < x0) x0 = q[0];
    if (q[1] < y0) y0 = q[1];
    if (q[0] > x1) x1 = q[0];
    if (q[1] > y1) y1 = q[1];
  }
  return Math.hypot(x1 - x0, y1 - y0) / mm;
}

/** The knife's hand for one ring (gross events: the piece's pool, filtered to this ring). */
const tablesOf = (ctx: ToolContext): typeof KNIFE => (ctx.look?.cut.v === 2 ? KNIFE_SLIP : KNIFE);

function knifeHand(ring: Ring, ctx: ToolContext, k: ToolSkill, gross: GrossEvent[], seed: number): StrokeHand {
  const mm = ctx.pxPerMm;
  const T = tablesOf(ctx);
  const ruled = k.h > 0 ? kitUse(k.s, 'ruler', ctx.seed) : 0; // (the piece's own seed: it stays the same while the skill changes)
  const rf = roughFactor(ctx.rough);
  const size = ctx.sizeMm ?? ringSizeMm(ring, mm);
  const ringSize = ringSizeMm(ring, mm);
  // the low-frequency hand drift scales with the piece like the gross band (small things are cut slowly)
  const driftScale = Math.min(1, Math.max(0.25, grossAmplitudeScale(size)));
  const drift = row(k, 'J', T.driftMm) * rf * driftScale;
  const wob = row(k, 'J', T.wobbleMm) * rf * Math.min(1, Math.max(0.4, grossAmplitudeScale(size)));
  // (the tremor term carries the physical floor, x physics, that stays at God-like: blade micro-chatter, ~.01 mm)
  const avgLen = 0.5 * (row(k, 'F', T.lenMinMm) + row(k, 'F', T.lenMaxMm));
  const stabP = Math.min(0.9, (row(k, 'M', T.stabPer100) * avgLen) / 100);
  const stabMax = row(k, 'J', T.stabMaxMm);
  const dull = dullness(ctx.bladeSharpness ?? 0.9, ctx.look?.paper?.type);
  const tagPer100 = 2.6 * dull * row(k, 'M', T.tagLevel);
  const along = grainAlong(ctx.anisotropy ?? 0.5);
  const tagH = row(k, 'J', T.tagHMm);
  const big = ringSize >= 40 && signedArea(ring) > 0;
  const L = perimeter(ring) / mm;
  let tabs = 0;
  if (big) {
    const rate = row(k, 'M', T.tabsPer100);
    const u = new Rng(hashSeed(seed, 'tabs')).float();
    tabs = Math.floor((rate * L) / 100 + u);
    if (k.s <= 0.25 && k.h > 0) tabs = Math.max(1, tabs);
  }
  // small work: the hand slows down (no drift beyond the knife's usual .75 mm leash)
  const smallW = smoothstep(25, 80, size);
  const leashOut = (0.75 + smallW * 3 * Math.hypot(drift, wob)) * mm;
  // (a slipping blade leaves shallow misses, not lumps: the piece's gross errors stay, much smaller)
  const calm = ctx.look?.cut.v === 2 ? slipCalm(ctx.look.cut.skill) : 1;
  const ringGross = gross.filter((g) => g.ring >= 0);
  return {
    driftPx: drift * mm,
    driftEllPx: row(k, 'F', T.driftEllMm) * mm,
    wobbleRmsPx: wob * mm,
    wobbleWlPx: row(k, 'F', T.wobbleWlMm) * mm,
    tremorRmsPx: Math.max(row(k, 'J', T.tremorMm) * rf, KNIFE_FLOOR_MM * k.ps) * mm,
    tremorWlPx: 1.6 * mm,
    blotch: row(k, 'J', T.blotch),
    gross: ringGross.map((g) => ({ x: g.x, y: g.y, ampPx: g.ampMm * calm * mm, lenPx: g.lenMm * mm, sign: g.kind === 'in' ? -1 : 1, lurch: g.kind === 'lurch' })),
    capFrac: LATERAL_CAP_FRAC,
    eventFrac: EVENT_CAP_FRAC,
    leashOutPx: leashOut,
    hardLeashPx: smallW > 0 ? undefined : 0.75 * mm,
    miterAll: true,
    stab: stabP > 0 ? { prob: stabP, lenPx: [Math.min(1, stabMax) * 0.5 * mm, stabMax * mm] } : undefined,
    tags: tagPer100 > 0 ? { perPx: tagPer100 / (100 * mm), heightPx: [0.3 * tagH * mm, tagH * mm], widthPx: [0.4 * mm, 1.2 * mm], grain: (tx, ty) => grainFactor(Math.atan2(ty, tx), ctx.grainAngle, along) / 0.8 } : undefined,
    ruler: ruled > 0 ? { minPx: RULER_MIN_MM * mm, keep: 1 + (RULER_KEEP - 1) * ruled } : undefined,
    grainPull: ctx.grainPullMm && ctx.grainPullMm > 0 && ctx.grainAngle !== undefined ? { px: ctx.grainPullMm * mm, angle: ctx.grainAngle } : undefined,
    round: row(k, 'M', T.round) > 0 ? { prob: Math.min(1, row(k, 'M', T.round)), sizePx: [0.4 * row(k, 'J', T.roundMm) * mm, row(k, 'J', T.roundMm) * mm] } : undefined,
    tabs: tabs > 0 ? { count: tabs, heightPx: [0.6 * mm, (0.6 + 1.2 * k.h) * mm], lenPx: [1.5 * mm, 4 * mm], fibrePx: 0.12 * mm } : undefined,
    events: ctx.debug?.events,
    pxPerMm: mm,
    seed,
  };
}

/** Gross pools per piece, keyed by the context of the cut (knifeCut is called ring by ring). */
const POOLS = new WeakMap<ToolContext, { rings: Ring[]; events: GrossEvent[] }>();

/**
 * The piece's gross-excursion pool (one per piece, design section 5.5). Called ring by ring, the pool is built from
 * the rings seen so far... so knifeCutPiece (all rings at once) is preferred; knifeCut(ring) falls back to a pool of
 * the ring alone.
 */
function poolFor(rings: Ring[], ctx: ToolContext, k: ToolSkill): GrossEvent[] {
  const mm = ctx.pxPerMm;
  return grossPool(rings, mm, ctx.seed, k, grossHalfBandMm('knife', k.r), ctx.sizeMm ?? ringSizeMm(rings[0], mm), TOOL_FACTOR.knife.kGross);
}

/** Cuts every ring of a piece (one gross pool for the whole piece). */
export function knifeCutPiece(rings: Ring[], ctx: ToolContext): CutResult {
  const k = toolSkill(ctx);
  POOLS.set(ctx, { rings, events: poolFor(rings, ctx, k) });
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  for (const r of rings) {
    const res = knifeCut(r, ctx);
    if (res.ring.length >= 3) out.rings.push(res.ring);
    out.slits.push(...res.slits);
    if (res.creases) out.creases.push(...res.creases);
  }
  POOLS.delete(ctx);
  return out;
}

export function knifeCut(ring: Ring, ctx: ToolContext): StrokeCutResult {
  const mm = ctx.pxPerMm;
  const k = toolSkill(ctx);
  const T = tablesOf(ctx);
  const seed = hashSeed(ctx.seed, 'knife', ring.length);
  // gross events of this ring from the piece's pool (or a pool of this ring alone)
  const pool = POOLS.get(ctx);
  let gross: GrossEvent[];
  if (pool) {
    const idx = pool.rings.indexOf(ring);
    gross = pool.events.filter((g) => g.ring === idx).map((g) => ({ ...g, ring: 0 }));
  } else gross = poolFor([ring], ctx, k).map((g) => ({ ...g, ring: 0 }));
  const params: StrokeParams = { ...knifeParams(ctx.skill, ctx.rough, mm, ctx.marginMm, k, T), halfWidthAt: ctx.halfWidthAt, hand: knifeHand(ring, ctx, k, gross, seed) };
  const res = strokeCut(ring, params, ctx.rng, seed);
  const rng = ctx.rng;
  const rf = roughFactor(ctx.rough);
  const info = analyze(res.ring, 0.25 * mm);
  const ev = (kind: string, q: Vec2) => ctx.debug?.events.push({ kind, x: q[0], y: q[1] });
  const hw = (q: Vec2, nn: Vec2, max: number) => (ctx.halfWidthAt ? ctx.halfWidthAt(q[0], q[1], nn[0], nn[1], max) : max);
  // double passes: a second drag right next to the first one on a straight run leaves a hair-thin sliver line
  const pDouble = Math.min(1, row(k, 'M', T.doublePass) * rf);
  if (pDouble > 0 && info.n > 8) {
    const runs = Math.max(1, Math.round(info.L / (25 * mm)));
    for (let c = 0; c < runs; c++) {
      if (!rng.chance(pDouble)) continue;
      const len = rng.range(3, 12) * mm;
      const steps = Math.max(4, Math.round(len / info.spacing));
      const k0 = Math.floor(rng.float() * info.n);
      const q0 = info.pts[k0], n0 = info.nrm[k0];
      const h = Math.min(rng.range(0.08, 0.3) * mm, EVENT_CAP_FRAC * 2 * hw(q0, n0, 1 * mm));
      const pts: Vec2[] = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const kk = (k0 + s) % info.n;
        const q = info.pts[kk], nn = info.nrm[kk];
        const off = h * Math.pow(Math.sin(Math.PI * t), 0.6);
        pts.push([q[0] - nn[0] * off, q[1] - nn[1] * off]);
      }
      res.slits.push({ points: pts, widthPx: 0.03 * mm });
      ev('sliver', q0);
    }
  }
  // ruler slips (beginners): the blade jumps off the ruler and scores a straight line into the piece at a shallow
  // angle, not through the paper -> a faint crease-like groove
  const pr = row(k, 'M', T.slipsPer350) * rf;
  if (pr > 0 && info.n > 8) {
    const slips = Math.floor((info.L / (350 * mm)) * pr + rng.float() * Math.min(1, pr));
    for (let c = 0; c < slips; c++) {
      // pick a fairly straight stretch
      let k0 = Math.floor(rng.float() * info.n);
      for (let tries = 0; tries < 12; tries++) {
        let turn = 0;
        const w = Math.round((4 * mm) / info.spacing);
        for (let j = -w; j <= w; j++) turn += Math.abs(info.turn[(((k0 + j) % info.n) + info.n) % info.n]);
        if (turn < 0.12) break;
        k0 = Math.floor(rng.float() * info.n);
      }
      // the ruler lay along this straight stretch: the slip can't run much past its end
      let straight = 0, turned = 0;
      for (let j = 1; j < info.n && turned < 0.15; j++) {
        turned += Math.abs(info.turn[(k0 + j) % info.n]);
        straight += info.spacing;
      }
      const q = info.pts[k0], t = info.tan[k0], nn = info.nrm[k0];
      const ang = rng.range(0.05, 0.2);
      const len = Math.min(rng.range(5, 28) * mm, straight * rng.range(0.6, 1.05));
      if (len < 3 * mm) continue;
      const dx = t[0] * Math.cos(ang) - nn[0] * Math.sin(ang), dy = t[1] * Math.cos(ang) - nn[1] * Math.sin(ang);
      const a: Vec2 = [q[0] - nn[0] * 0.15 * mm, q[1] - nn[1] * 0.15 * mm];
      (res.creases ??= []).push({ a, b: [a[0] + dx * len, a[1] + dy * len], strength: rng.range(0.25, 0.45) });
      ev('slip', q);
    }
  }
  // hacked holes (low end): the kid stabbed into the hole to start and hacked it out, crossing stabs into the paper
  const hack = row(k, 'M', T.holeHack);
  if (hack > 0 && signedArea(res.ring) < 0 && info.n > 8 && rng.chance(Math.min(1, hack))) {
    const cnt = 2 + Math.floor(rng.float() * 3);
    for (let c = 0; c < cnt; c++) {
      const kk = Math.floor(rng.float() * info.n);
      const q = info.pts[kk], nn = info.nrm[kk];
      // nrm points away from the paper (into the hole): the stab crosses the edge into the paper
      const ang = rng.range(-0.8, 0.8);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const d: Vec2 = [-(nn[0] * ca - nn[1] * sa), -(nn[0] * sa + nn[1] * ca)];
      const len = Math.min(rng.range(1, 3) * mm, EVENT_CAP_FRAC * 2 * hw(q, nn, 4 * mm));
      const s0: Vec2 = [q[0] + nn[0] * 0.2 * len, q[1] + nn[1] * 0.2 * len];
      const pts: Vec2[] = [];
      for (let i = 0; i <= 4; i++) pts.push([s0[0] + d[0] * len * 1.2 * (i / 4), s0[1] + d[1] * len * 1.2 * (i / 4)]);
      res.slits.push({ points: pts, widthPx: 0.05 * mm });
      ev('stab', q);
    }
  }
  res.slits = clipSlitsToPaper(res.slits, res.ring, 0.3 * mm);
  return res;
}
