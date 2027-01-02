/**
 * Cut tools entry point. OWNER: geometry/cut agent.
 *
 *   cutPiece(source, pxPerMm) -> CutResult (mask px)
 *
 * 1. The line the hand is *trying* to follow (field based, never self-intersecting):
 *    - scissors: plan.ts planScissors - the field stage (region.ts scissorsRegion: margin offset, closing, holes
 *      filled), the subject holes cut by skill (holePlan.ts), then per ring mitres / flats at convex corners, V
 *      points at concave ones, pockets entered or bridged by a chord, all annotated for the executor;
 *    - every other tool: region.ts idealRegion (margin offset with skill-dependent unevenness, closing,
 *      islands / holes).
 * 2. A tool turns that line into what the tool + hand actually produce:
 *    scissors (scissors.ts scissorsCutPlan: snip by snip, plus the hole marks), knife (blade strokes), torn
 *    (fractal), burned (bites + crumbs + holes), folded (straight folds + dog-ears), pinking / deckle (blade
 *    profiles), laser (exact).
 * Deterministic: all randomness derives from (source seed, cut seed, tool).
 */
import type { CutResult, PieceSource } from '../build/types';
import type { CutToolId } from '../model/types';
import { getPaperType } from '../model/papers';
import { MARGIN_MAX_MM, MARGIN_MIN_MM } from '../model/cutTools';
import { hashSeed, Rng } from '../util/random';
import { bounds, pointInRings, signedArea, type Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
import { clamp01, idealRegion, regionParams, subjectBounds, subjectFeatureMm, type IdealRegion } from './region';
import { largestFeretMm, planScissors } from './plan';
import { grainPullMm, seedGrainAngle } from '../model/grain';
import { anisotropyOf,bladeSharpnessFor, skillScales } from './scale';
import type { ScissorsPlan } from './planTypes';
import { bladeScale } from './decorative';
import { cutTimings, lap, now, skillTable } from './context';
import { findCrossings, scissorsCutPlan } from './scissors';
import { nearestOnRing } from './snips';
import { safetyNet } from './net';
import { knifeCutPiece, slipCalm } from './knife';
import { snipSmallHoles } from './snipHoles';
import { offSquareRing } from './offSquare';
import { cornersOf } from './clumsyJoins';
import { turnedByHand, TURNS_BELOW } from './roundByHand';
import { straightSnips } from './handSnips';
import { STEER_FROM, steeredSnips } from './steered';
import { cutSmallRounds } from './smallRound';
import { layLips } from './lips';
import { lumpMm, roughLine } from './roughLine';
import { tornCut } from './torn';
import { burnedCut } from './burned';
import { foldedCut } from './folded';
import { pinkingCut, deckleCut } from './decorative';
import { laserCut } from './laser';
import type { ToolContext } from './context';
import { halfWidthAt, insideField, sampleInside, type InsideField } from './width';

export type { ToolContext } from './context';

export function emptyCut(): CutResult {
  return { rings: [], slits: [], creases: [], flaps: [] };
}

/** Seed used for a piece's cut (exposed for tests / debug tools). */
export function cutSeed(src: PieceSource, tool: CutToolId): number {
  return hashSeed(src.seed >>> 0, src.look.cut.seed >>> 0, tool, src.key);
}

/** Step timings (ms) of the last cutPiece call (debug / perf tests). */
export const lastCutTimings: Record<string, number> = cutTimings;

/** What the last cutPiece call intended (filled only while setCutDebug(true); harness / metrics / tests). */
export interface CutDebug {
  /** Scissors: the plan the hand followed (plan rings = the intended line). */
  plan?: ScissorsPlan;
  /** The ideal region rings the tool followed (every tool but scissors' plan path). */
  region?: Ring[];
  /** Subject outline (mask px) when known. */
  subject?: Ring[];
  /** Discrete cut events (slits, tags, bites, chops, overcuts, gross spans...), mask px. */
  events?: { kind: string; x: number; y: number }[];
}
export const lastCutDebug: CutDebug = {};
let cutDebugOn = false;
/** Turns the debug capture of cutPiece on or off (off by default: nothing is kept). */
export function setCutDebug(on: boolean): void {
  cutDebugOn = on;
  if (!on) for (const k of Object.keys(lastCutDebug)) delete (lastCutDebug as Record<string, unknown>)[k];
}

export function cutPiece(src: PieceSource, pxPerMm: number): CutResult {
  for (const k of Object.keys(cutTimings)) delete cutTimings[k];
  if (cutDebugOn) for (const k of Object.keys(lastCutDebug)) delete (lastCutDebug as Record<string, unknown>)[k];
  const t0 = now();
  const cut = src.look.cut;
  const tool: CutToolId = cut.tool;
  // a punch does the shape for you: the outline as it is, at every level (the lip of a dull punch is the renderer's)
  if (cut.punched && src.outline?.length) {
    const out = emptyCut();
    out.rings = src.outline.filter((r) => r.length >= 3).map((r) => r.map((p) => [p[0], p[1]] as Vec2));
    if (cutDebugOn) lastCutDebug.subject = src.outline;
    return out;
  }
  // look.cut.skill is a LADDER value (model/skill.ts: Daycare 0 .. Master paper artist .75 .. God-like 1), converted
  // once here: r = research index (what the research-calibrated tables take, = ctx.skill), human / physics = the
  // God-like ramps (no mistakes, slightly beyond the tool's physical limits)
  const sk = skillScales(src.handSkill ?? (Number.isFinite(cut.skill) ? cut.skill : 0.5));
  const ladder = sk.ladder;
  const skill = sk.r;
  const rough = clamp01(Number.isFinite(cut.roughness) ? cut.roughness : 0);
  // negative = cut inside the subject's outline (the piece is the subject shrunk by that much)
  const reqMargin = src.marginMm ?? cut.marginMm ?? 0;
  let marginMm = Math.min(MARGIN_MAX_MM, Math.max(MARGIN_MIN_MM, Number.isFinite(reqMargin) ? reqMargin : 0));
  let tt = t0;
  const sb = subjectBounds(src);
  tt = lap(tt, 'bounds');
  const featureMm = subjectFeatureMm(src, pxPerMm, sb);
  lap(tt, 'feature');
  // Decorative blades can't cut on the line: the teeth / scallops would eat the subject, so a
  // crafter lets the inner points of the pattern touch the line instead (on small things with
  // small craft shears: the pattern scales with the stroke width, see decorative.ts).
  // On lettering-size strokes the inner points may bite a little into the stroke instead: a full
  // pattern-depth margin would fill the narrow notches of an E or M (margin ~ blade^2).
  // A negative margin moves that "inner points touch the line" rule inward with it: the inner
  // points then reach |margin| into the subject (continuous at 0).
  const blade = bladeScale(featureMm);
  // (from drawV 11 round the subject of a photo by the whole depth of the pattern and a hair more: its inner points stay out of it)
  const clear = cut.snipJoins === 2 && !!src.cutOut && ladder < 1;
  const depth = tool === 'pinking' ? (clear ? 1.25 * blade : 1.2 * blade * blade) : tool === 'deckle' ? (clear ? 1.1 * blade : 0.9 * blade * blade) : 0;
  if (depth > 0) marginMm = marginMm < 0 ? marginMm + depth : Math.max(marginMm, depth);
  const seed = cutSeed(src, tool);
  // grain: along one side of the sheet (portrait or landscape print), a few degrees off;
  // a property of the sheet, so it stays when the piece is re-cut (paperSeed: image layers,
  // whose `seed` is the cut seed)
  const grainAngle = Number.isFinite(src.grainAngle) ? (src.grainAngle as number) : seedGrainAngle(src.paperSeed ?? src.seed);
  const anisotropy = anisotropyOf(src.look.paper.type);
  // grain in the edge geometry: torn edges only (a blade cuts through the fibres; 0 at God-like and for a grainless paper)
  const pullMm = tool === 'torn' ? grainPullMm(src.look.paper.type, sk.human) : 0;
  // scissors: the cut plan (plan.ts: field stage, holes, corners, pockets) is the line the hand follows; every other
  // tool follows the ideal region
  let plan: ScissorsPlan | null = null;
  let lineRings: Ring[];
  let outside: IdealRegion['outside'];
  if (tool === 'scissors') {
    plan = planScissors(src, pxPerMm, {
      marginMm,
      seed,
      lookSeed: cut.seed >>> 0,
      ladder,
      r: skill,
      human: sk.human,
      physics: sk.physics,
      fillHoles: cut.fillHoles,
      featureMm,
      bounds: sb,
      grainAngle,
      anisotropy,
      grainPullMm: pullMm || undefined,
      rough,
      paper: src.look.paper.type,
    });
    lineRings = plan ? plan.rings.map((R) => R.pts) : [];
  } else {
    const rp = regionParams(tool, skill, rough, marginMm, cut.fillHoles, featureMm, { ladder, physics: sk.physics });
    if (tool === 'knife' && cut.v === 2) rp.unevenMm *= slipCalm(ladder);
    ({ rings: lineRings, outside } = idealRegion(src, pxPerMm, { marginMm, seed, params: rp, bounds: sb }));
  }
  // a hand does not cut a square corner (cut/offSquare.ts). Lettering has its own unevenness, a laser is exact, and a photo cut close
  // to its subject by a practised hand keeps the subject's own corners
  if (cut.handCut && !src.lettering && tool !== 'laser' && !(cut.marginFill === 'subject' && ladder >= 0.5)) {
    lineRings = lineRings.map((r, i) => offSquareRing(r, pxPerMm, marginMm, ladder, hashSeed(seed, i)));
    if (plan) plan = { ...plan, rings: plan.rings.map((R, i) => ({ ...R, pts: lineRings[i], arcMm: arcsMm(lineRings[i], pxPerMm) })) };
  }
  // the upper half of the Roughness slider, for the hands that barely showed it: a burnt or bladed line goes in and out in
  // lumps (cut/roughLine.ts). Scissors and tearing answer the slider by themselves, a laser not at all
  if (cut.handCut && !src.lettering && tool !== 'scissors' && tool !== 'laser' && tool !== 'torn') {
    const swing = lumpMm(rough, ladder) * (cut.marginFill === 'subject' && ladder >= 0.5 ? 0.3 : 1);
    if (swing > 0) lineRings = lineRings.map((r, i) => roughLine(r, pxPerMm, swing, hashSeed(seed, i)));
  }
  const t1 = now();
  lastCutTimings.region = t1 - t0;
  if (!lineRings.length) return emptyCut();
  const ctx: ToolContext = {
    pxPerMm,
    skill,
    ladder,
    human: sk.human,
    physics: sk.physics,
    anisotropy,
    sizeMm: plan ? plan.sizeMm : largestFeretMm(lineRings, pxPerMm),
    // the grade of kit follows the level; the skill mixer's Materials channel replaces `ladder` in this one call
    bladeSharpness: bladeSharpnessFor(ladder),
    rough,
    marginMm,
    ...(marginMm > 0 && cut.marginFill !== 'source' && cut.marginFill !== 'subject' ? { outsidePicture: outside } : {}),
    seed,
    rng: new Rng(seed),
    paper: getPaperType(src.look.paper.type),
    look: src.look,
    ...(cut.snipJoins ? { snipJoins: cut.snipJoins } : {}),
    ...(src.cutOut ? { keepOut: true } : {}),
    ...(cut.eaten ? { eaten: true } : {}),
    ...(cut.held ? { held: true } : {}),
    featureMm,
    grainAngle,
    ...(pullMm > 0 ? { grainPullMm: pullMm } : {}),
    halfWidthAt: lazyHalfWidth(lineRings, pxPerMm),
  };
  if (cutDebugOn) {
    ctx.debug = { events: [] };
    lastCutDebug.region = lineRings;
    if (plan) lastCutDebug.plan = plan;
    lastCutDebug.events = ctx.debug.events;
    if (src.outline && src.outline.length) lastCutDebug.subject = src.outline;
  }
  let res: CutResult;
  switch (tool) {
    case 'knife':
      // one gross pool for the whole piece (design section 5.5 / 9.1, R5)
      res = knifeCutPiece(lineRings, ctx);
      break;
    case 'torn':
      res = tornCut(lineRings, ctx);
      break;
    case 'burned':
      res = burnedCut(lineRings, ctx);
      break;
    case 'folded':
      res = foldedCut(lineRings, ctx);
      break;
    case 'pinking':
      res = perRing(lineRings, ctx, pinkingCut);
      break;
    case 'deckle':
      res = perRing(lineRings, ctx, deckleCut);
      break;
    case 'laser':
      res = laserCut(lineRings, ctx);
      break;
    case 'scissors':
    default:
      // scissors v2: the hand executes the plan snip by snip (scissors.ts / snips.ts / holes.ts)
      res = plan ? scissorsCutPlan(plan, ctx) : emptyCut();
  }
  res.rings = res.rings.filter((r) => r.length >= 3);
  if (tool === 'burned' || tool === 'torn') dropCrossingHoles(res, pxPerMm);
  if (tool !== 'scissors') settleSlits(res);
  safetyNet(res, lineRings, tool, ladder, marginMm, pxPerMm);
  // the scissors leave straight snips, and here and there a stretch of the rough first cut (cut/handSnips.ts)
  if (cut.handCut && tool === 'scissors' && !src.lettering) {
    const close = cut.marginFill === 'subject' && ladder >= 0.5;
    // (from drawV 7 a hand above Kindergarten steers along a curve: cut/steered.ts)
    const snips = cut.steered && ladder > STEER_FROM ? steeredSnips : straightSnips;
    // (from drawV 12 a hand up to Kindergarten leaves no steps that scissors cannot cut, and its slits begin where the edge ended up: cut/clumsyJoins.ts)
    const clumsy = !!cut.clumsyJoins && snips === straightSnips;
    // (from drawV 13 it goes round a curve by turning the sheet: cut/roundByHand.ts)
    let corners: number[] | undefined;
    const marks = { slits: res.slits, drawn: () => (corners ??= cornersOf(lineRings, pxPerMm)) }, round = !!cut.roundByHand && ladder < TURNS_BELOW;
    res.rings = res.rings.map((r, i) => {
      const o = { pxPerMm, ladder, seed: hashSeed(seed, i) }, turned = round ? turnedByHand(r, { ...o, ...marks, line: lineRings }) : null;
      return turned && turned !== 'steer' ? turned : snips(r, { ...o, close, ...(clumsy ? { joins: marks } : {}), ...(turned ? { round: true } : {}) });
    });
    if (clumsy || round) settleSlits(res);
  }
  if (tool === 'scissors' || tool === 'pinking' || tool === 'deckle') handlingCreases(res, ctx);
  if (tool === 'scissors' && cut.v === 2 && !src.lettering) snipSmallHoles(res, lineRings, src.outline, pxPerMm, seed, ladder);
  // a round of a few mm is turned through the blades, not snipped into a polygon (pieces made from now on, drawV 9: cut/smallRound.ts)
  if (cut.smallRound && tool === 'scissors' && !src.lettering) cutSmallRounds(res, lineRings, { pxPerMm, ladder, rough, close: cut.marginFill === 'subject', seed });
  // the folded-over slivers go where the edge ended up (pieces made from now on, drawV 5)
  if (tool === 'scissors' && cut.lips && res.flaps.length) res.flaps = layLips(res.flaps, res.rings, pxPerMm, seed);
  res.meta = { skill: ladder, ladder, r: skill, seed: seed % 100000, ...(res.meta ?? {}) };
  lastCutTimings.tool = now() - t1;
  return res;
}

/** Arc length (mm) of a ring from its first point, at every point. */
function arcsMm(pts: Ring, pxPerMm: number): Float64Array {
  const out = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) out[i] = out[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / pxPerMm;
  return out;
}

/**
 * Handling marks (references/01-scissors-cuts NOTES 1b + table): small hands bend the piece while
 * steering it through the blades -> 1-3 soft creases per piece at age 3-4, 1-2 at 4-5, 0-1 at
 * school age, none for adults. Mostly across a corner or a protruding part, sometimes right
 * across the piece; soft (a bend, not a sharp fold), so low strength.
 */
function handlingCreases(res: CutResult, ctx: ToolContext): void {
  const sk = ctx.skill;
  if (sk >= 0.55 || !res.rings.length) return;
  const mm = ctx.pxPerMm;
  const outer = res.rings.reduce((m, r) => (Math.abs(signedArea(r)) > Math.abs(signedArea(m)) ? r : m));
  const b = bounds([outer]);
  const size = Math.min(b.maxX - b.minX, b.maxY - b.minY);
  if (size < 15 * mm) return;
  const rng = new Rng(hashSeed(ctx.seed, 'handling'));
  const mean = skillTable(sk, [2, 1.5, 0.5, 0, 0]) * (0.7 + 0.6 * ctx.rough);
  const count = Math.floor(mean + rng.float());
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  for (let c = 0; c < count; c++) {
    // pick an outline vertex far from the centre (corner / tip) and crease across it
    let best = outer[0], bd = -1;
    for (let t = 0; t < 6; t++) {
      const v = outer[Math.floor(rng.float() * outer.length)];
      const d = Math.hypot(v[0] - cx, v[1] - cy);
      if (d > bd) {
        bd = d;
        best = v;
      }
    }
    const toC = Math.atan2(cy - best[1], cx - best[0]);
    const across = rng.chance(0.25);
    // crease line: perpendicular-ish to the direction towards the centre, some way in from the tip
    const inset = across ? bd * rng.range(0.7, 1.1) : bd * rng.range(0.2, 0.45);
    const mx = best[0] + Math.cos(toC) * inset, my = best[1] + Math.sin(toC) * inset;
    const ang = toC + Math.PI / 2 + rng.range(-0.5, 0.5);
    const half = (across ? size * rng.range(0.45, 0.7) : bd * rng.range(0.35, 0.7)) * 0.5 + 3 * mm;
    const dx = Math.cos(ang) * half, dy = Math.sin(ang) * half;
    res.creases.push({ a: [mx - dx, my - dy], b: [mx + dx, my + dy], strength: rng.range(0.12, 0.28) });
  }
}

/**
 * ToolContext.halfWidthAt over the ideal region (all rings, so a letter's counter counts). The
 * inside distance field is built on the first query only (most pieces of skilled cutters never
 * ask). A query point outside the paper (a mitred tip) first steps inwards along the normal.
 */
function lazyHalfWidth(rings: Ring[], pxPerMm: number): NonNullable<ToolContext['halfWidthAt']> {
  let field: InsideField | null | undefined;
  return (x, y, nx, ny, maxPx) => {
    if (field === undefined) field = insideField(rings, pxPerMm);
    if (!field) return maxPx;
    const step = Math.max(0.5, 0.5 * field.cell);
    let t = 0;
    const reach = Math.min(maxPx, 3 * pxPerMm) + field.cell;
    while (t < reach && sampleInside(field, x - nx * t, y - ny * t) <= 0) t += step;
    if (t >= reach) return Math.max(0.5 * field.cell, 0);
    return halfWidthAt(field, x - nx * t, y - ny * t, nx, ny, maxPx);
  };
}

/**
 * Every slit starts on the final outline (G3): tools that deform the ring after placing a slit (torn fibres, pinking
 * teeth, a knife's later passes) left its start up to ~.5 mm inside the paper. The slit moves onto the nearest ring
 * point and is shortened (keeping its start) until its tip and middle lie inside the paper; nothing inside: dropped.
 */
function settleSlits(res: CutResult): void {
  if (!res.slits.length || !res.rings.length) return;
  const out: CutResult['slits'] = [];
  for (const sl of res.slits) {
    if (sl.points.length < 2) continue;
    const p0 = sl.points[0];
    let a: Vec2 = p0, bd = Infinity;
    for (const r of res.rings) {
      const q = nearestOnRing(r, p0[0], p0[1]);
      const d = (q[0] - p0[0]) ** 2 + (q[1] - p0[1]) ** 2;
      if (d < bd) {
        bd = d;
        a = q;
      }
    }
    const dx = a[0] - p0[0], dy = a[1] - p0[1];
    let pts: Vec2[] = sl.points.map((q) => [q[0] + dx, q[1] + dy]);
    const ok = (ps: readonly Vec2[]) => {
      const t = ps[ps.length - 1], m = ps[Math.floor(ps.length / 2)];
      return pointInRings(t[0], t[1], res.rings) && pointInRings(m[0], m[1], res.rings);
    };
    for (let it = 0; it < 8 && !ok(pts); it++) pts = pts.map((q) => [a[0] + (q[0] - a[0]) * 0.75, a[1] + (q[1] - a[1]) * 0.75]);
    if (ok(pts)) out.push({ ...sl, points: pts });
  }
  res.slits = out;
}

/** A hole ring that crosses another ring (a burn-through or tear-out bitten into the edge) is filled (G3 validity). */
function dropCrossingHoles(res: CutResult, pxPerMm: number): void {
  const rings = res.rings;
  if (rings.length < 2) return;
  const cr = findCrossings(
    rings,
    rings.map((r) => new Float64Array(r.length)),
    Math.max(1, 1.5 * pxPerMm),
  );
  const bad = new Set<number>();
  for (const c of cr) if (!c.self && signedArea(rings[c.ri]) < 0) bad.add(c.ri);
  if (!bad.size) return;
  res.rings = rings.filter((_r, i) => !bad.has(i));
  if (res.front) res.front = res.front.filter((_r, i) => !bad.has(i));
}

type RingTool = (ring: Ring, ctx: ToolContext) => { ring: Ring; slits: CutResult['slits']; creases?: CutResult['creases'] };

function perRing(rings: Ring[], ctx: ToolContext, fn: RingTool): CutResult {
  const out = emptyCut();
  for (const r of rings) {
    const { ring, slits, creases } = fn(r, ctx);
    if (ring.length >= 3) out.rings.push(ring);
    out.slits.push(...slits);
    if (creases) out.creases.push(...creases);
  }
  return out;
}
