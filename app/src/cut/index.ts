/**
 * Cut tools entry point. OWNER: geometry/cut agent.
 *
 *   cutPiece(source, pxPerMm) -> CutResult (mask px)
 *
 * 1. region.ts: subject -> margin offset with skill-dependent unevenness, closing, islands/holes
 *    (field based, never self-intersecting): the line the hand is *trying* to follow.
 * 2. a tool turns that ideal line into what the tool + hand actually produce:
 *    scissors / knife (blade strokes), torn (fractal), burned (bites + crumbs + holes),
 *    folded (straight folds + dog-ears), pinking / deckle (blade profiles), laser (exact).
 * Deterministic: all randomness derives from (source seed, cut seed, tool).
 */
import type { CutResult, PieceSource } from '../build/types';
import type { CutToolId } from '../model/types';
import { getPaperType } from '../model/papers';
import { MARGIN_MIN_MM } from '../model/cutTools';
import { hashSeed, Rng } from '../util/random';
import { bounds, signedArea, type Ring } from '../geometry/polygon';
import { clamp01, idealRegion, regionParams, subjectBounds, subjectFeatureMm } from './region';
import { bladeScale } from './decorative';
import { cutTimings, lap, now, skillTable } from './context';
import { scissorsCut } from './scissors';
import { knifeCut } from './knife';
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

export function cutPiece(src: PieceSource, pxPerMm: number): CutResult {
  for (const k of Object.keys(cutTimings)) delete cutTimings[k];
  const t0 = now();
  const cut = src.look.cut;
  const tool: CutToolId = cut.tool;
  const skill = clamp01(Number.isFinite(cut.skill) ? cut.skill : 0.5);
  const rough = clamp01(Number.isFinite(cut.roughness) ? cut.roughness : 0);
  // negative = cut inside the subject's outline (the piece is the subject shrunk by that much)
  const reqMargin = src.marginMm ?? cut.marginMm ?? 0;
  let marginMm = Math.max(MARGIN_MIN_MM, Number.isFinite(reqMargin) ? reqMargin : 0);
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
  const depth = tool === 'pinking' ? 1.2 * blade * blade : tool === 'deckle' ? 0.9 * blade * blade : 0;
  if (depth > 0) marginMm = marginMm < 0 ? marginMm + depth : Math.max(marginMm, depth);
  const seed = cutSeed(src, tool);
  const rp = regionParams(tool, skill, rough, marginMm, cut.fillHoles, featureMm);
  const region = idealRegion(src, pxPerMm, { marginMm, seed, params: rp, bounds: sb });
  const t1 = now();
  lastCutTimings.region = t1 - t0;
  if (!region.rings.length) return emptyCut();
  // grain: along one side of the sheet (portrait or landscape print), a few degrees off;
  // a property of the sheet, so it stays when the piece is re-cut (paperSeed: image layers,
  // whose `seed` is the cut seed)
  const grng = new Rng(hashSeed((src.paperSeed ?? src.seed) >>> 0, 'grain'));
  const grainAngle = Number.isFinite(src.grainAngle) ? (src.grainAngle as number) : (grng.chance(0.5) ? 0 : Math.PI / 2) + grng.range(-0.06, 0.06);
  const ctx: ToolContext = {
    pxPerMm,
    skill,
    rough,
    marginMm,
    seed,
    rng: new Rng(seed),
    paper: getPaperType(src.look.paper.type),
    look: src.look,
    featureMm,
    grainAngle,
    halfWidthAt: lazyHalfWidth(region.rings, pxPerMm),
  };
  let res: CutResult;
  switch (tool) {
    case 'knife':
      res = perRing(region.rings, ctx, knifeCut);
      break;
    case 'torn':
      res = tornCut(region.rings, ctx);
      break;
    case 'burned':
      res = burnedCut(region.rings, ctx);
      break;
    case 'folded':
      res = foldedCut(region.rings, ctx);
      break;
    case 'pinking':
      res = perRing(region.rings, ctx, pinkingCut);
      break;
    case 'deckle':
      res = perRing(region.rings, ctx, deckleCut);
      break;
    case 'laser':
      res = laserCut(region.rings, ctx);
      break;
    case 'scissors':
    default:
      res = perRing(region.rings, ctx, (r, c) => scissorsCut(r, c.skill, c.rough, c.pxPerMm, c.marginMm, c.rng, hashSeed(c.seed, 'ring', signedArea(r) | 0), c.halfWidthAt));
  }
  res.rings = res.rings.filter((r) => r.length >= 3);
  if (tool === 'scissors' || tool === 'pinking' || tool === 'deckle') handlingCreases(res, ctx);
  res.meta = { skill, seed: seed % 100000, ...(res.meta ?? {}) };
  lastCutTimings.tool = now() - t1;
  return res;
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
