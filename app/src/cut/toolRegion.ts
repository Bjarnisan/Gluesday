/**
 * Region parameters and the shared hand model of the NON-scissors tools (knife, torn, burned, folded, pinking,
 * deckle, laser). OWNER: other-tools role (scissors v2, the scissors v2 design notes (not in repo) sections 3, 9, 11).
 *
 * 1. legacyToolRegionParams: step 0 of the scissors v2 work, a VERBATIM copy of region.ts regionParams'
 *    non-scissors branch and its post-processing, checked exactly against __tests__/regionGolden.json.
 * 2. toolRegionParams: what region.ts uses for these tools = the legacy parameters plus the documented, intended
 *    deltas of section 9 (each checked by its own rule in toolRegion.test.ts):
 *      a. unevenMm = 0 and unevenBias = 0 for every non-scissors tool: the low-frequency margin wander is no
 *         longer a 2D fbm field of the region (a vector offset plus noise); each tool adds it along the arc as a
 *         mean-reverting hand drift (ArcDrift) scaled by the level and x beyondHumanScale, so God-like keeps the
 *         margin exactly and the tool's deviation is measurable against the region rings;
 *      b. knife 'auto' holes: D_auto = max(holeMm('knife', r), kid floor) x physics, kid floor none / none / 10 /
 *         4 / 0 mm at Daycare / .125 / Kindergarten / .375 / Weekend crafter and up (amendment f);
 *      c. laser: no bridging of gaps (closeMm .05, the kerf widens them; printadjust laser design regionLaser) and
 *         'auto' holes down to minFeatureMm('laser').holeMm (.3 mm). The kerf and the web opening are applied
 *         in laser.ts after island filtering (amendment g), so punched dots survive.
 * 3. The shared hand model: toolSkill (ladder / research / human / physics of a ToolContext), ArcDrift (an
 *    Ornstein-Uhlenbeck lateral drift along arc length, loop closed), grossPool (one gross-excursion candidate pool
 *    per piece, contract grossCandidates / keepCandidate / grossCount), smallWorkCap.
 *
 * `skill` is the research index r (ToolContext.skill), as before. Pure functions, no Math.random.
 */
import type { Research } from '../model/skill';
import type { CutToolId, Vec2 } from '../model/types';
import { getCutTool } from '../model/cutTools';
import { researchToLadder, asResearch } from '../model/skill';
import { handWander } from '../model/handWander';
import { area, perimeter, signedArea, type Ring } from '../geometry/polygon';
import { skillTable, type ToolContext } from './context';
import type { RegionParams } from './region';
import { atLevel, beyondHumanScale, beyondPhysicsScale, grossCandidates, grossCount, hash32, hashU01, keepCandidate, minFeatureMm, type Level7 } from './scale';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export type NonScissorsTool = Exclude<CutToolId, 'scissors'>;

/** Smallest decorative blade (craft edgers): pinking teeth ~1.4 mm apart, scallops ~2-3 mm. */
export const BLADE_FLOOR = 0.3;

/**
 * Size of the decorative blade pattern relative to the standard ~5 mm pinking / 8 mm scallop
 * shears, from the subject's stroke width (mm, 2A/P). Letters and thin strips are trimmed with
 * small craft edgers or the pattern would swallow the strokes: on a letter the tooth period stays
 * below ~0.4 of the stroke and the tooth depth below ~0.2 (a 5 mm stroke of a 20 mm letter:
 * ~1.9 mm teeth instead of 3.8 mm), down to BLADE_FLOOR. Pieces with strokes of 8 mm and more
 * (shapes, photos) use the full-size blade. (Re-exported by decorative.ts.)
 */
export function bladeScale(featureMm: number | undefined): number {
  if (featureMm === undefined || !Number.isFinite(featureMm)) return 1;
  if (featureMm >= 8) return 1;
  if (featureMm >= 6) return 0.5 + 0.25 * (featureMm - 6);
  return Math.max(BLADE_FLOOR, featureMm / 12);
}

/**
 * VERBATIM copy of the pre-v2 regionParams for the non-scissors tools (golden: __tests__/regionGolden.json).
 * Region parameters per tool, driven by skill (research index 0..1) and roughness (0..1). `featureMm` is the
 * subject's typical stroke width (2 * area / perimeter): small pieces and letters get proportionally smaller
 * closings so their notches and counters survive.
 */
export function legacyToolRegionParams(tool: NonScissorsTool, skill: Research, roughness: number, marginMm: number, fillHoles: boolean | 'auto', featureMm = Infinity): RegionParams {
  const sk = asResearch(skill);
  const ro = clamp01(roughness);
  const rf = 0.6 + 0.8 * ro; // frozen pre-v2 table (golden): the widened slider mapping is roughFactor(), not used here
  // margin unevenness scales down for tiny margins (lettering cut on the line still wobbles);
  // cutting well inside the subject there is no line to follow either, so it wobbles like a margin
  const mscale = Math.min(1, 0.4 + Math.abs(marginMm) / 4);
  // SKL-70: the region wander (mm at roughness factor 1, bias) comes from the hand-wander table (model/handWander.ts)
  const wd = (t: NonScissorsTool) => handWander(t, researchToLadder(sk));
  let p: RegionParams;
  switch (tool) {
    case 'knife':
      p = { cellMm: lerp(0.2, 0.1, sk), closeMm: lerp(1.2, 0.15, sk), unevenMm: wd('knife').unevenMm * rf * mscale, unevenWavelengthMm: 18, minIslandMm2: 1.2, keepHoleRadiusMm: lerp(3.5, 1.2, sk), unevenBias: wd('knife').unevenBias };
      break;
    case 'laser':
      p = { cellMm: 0.1, closeMm: 0.25, unevenMm: 0, unevenWavelengthMm: 20, minIslandMm2: 0.6, keepHoleRadiusMm: 1.0 };
      break;
    case 'torn':
      p = { cellMm: lerp(0.45, 0.25, sk), closeMm: lerp(5, 2.2, sk), unevenMm: wd('torn').unevenMm * rf * mscale, unevenWavelengthMm: 30, minIslandMm2: 12, keepHoleRadiusMm: 14, unevenBias: wd('torn').unevenBias };
      break;
    case 'burned':
      p = { cellMm: lerp(0.4, 0.25, sk), closeMm: lerp(3.5, 1.5, sk), unevenMm: wd('burned').unevenMm * rf * mscale, unevenWavelengthMm: 22, minIslandMm2: 10, keepHoleRadiusMm: 14, unevenBias: wd('burned').unevenBias };
      break;
    case 'folded':
      // the fold tool decides itself which notches it can follow (short folds / a quick tear)
      // and which it bridges, so the region only removes what no hand could fold into
      p = { cellMm: lerp(0.4, 0.25, sk), closeMm: lerp(4, 1.5, sk), unevenMm: wd('folded').unevenMm * rf * mscale, unevenWavelengthMm: 40, minIslandMm2: 20, keepHoleRadiusMm: lerp(6, 2, sk) };
      break;
    case 'pinking':
      p = { cellMm: 0.3, closeMm: lerp(4, 2.5, sk), unevenMm: wd('pinking').unevenMm * rf * mscale, unevenWavelengthMm: 30, minIslandMm2: 12, keepHoleRadiusMm: 15, unevenBias: wd('pinking').unevenBias };
      break;
    case 'deckle':
    default:
      p = { cellMm: 0.3, closeMm: lerp(4, 2.5, sk), unevenMm: wd('deckle').unevenMm * rf * mscale, unevenWavelengthMm: 30, minIslandMm2: 12, keepHoleRadiusMm: 15, unevenBias: wd('deckle').unevenBias };
      break;
  }
  // Cutting on the line (lettering, margin ~0): don't bridge the glyph's notches and counters
  // away, and wobble in AND out rather than leaving extra paper.
  const mg = Math.max(0, marginMm);
  p.closeMm = Math.min(p.closeMm, 0.6 + 1.2 * mg);
  // Decorative blades on small things (letters, thin strips): a closing of 2.5-4 mm swallows the
  // counters and notches of a 2 mm stroke. Scale with the stroke width (big pieces: no change).
  if (tool === 'pinking' || tool === 'deckle') {
    const bs = bladeScale(featureMm);
    if (bs < 1) p.closeMm = Math.min(p.closeMm * bs, Math.max(0.3, 0.3 * featureMm));
  }
  if (p.unevenBias) p.unevenBias *= Math.min(1, mg / 2);
  // a craft knife cutting on the line keeps counters down to ~0.4 mm radius (E, R, A at 8 mm cap
  // height); beginners still fill the small ones
  if (tool === 'knife' && mg < 0.5) p.keepHoleRadiusMm = Math.min(p.keepHoleRadiusMm, skillTable(sk, [2.4, 1.2, 0.6, 0.45, 0.4]));
  // small pieces: closing never more than ~half the stroke width, and the margin wobble of a
  // letter cut on the line can't be so big that it bridges the letter's notches (E, M, W)
  // (a closing of radius r bridges gaps narrower than 2r, and the wobble narrows them from both
  // sides; the notches of an E are only ~0.7-0.8 of a stroke wide)
  if (Number.isFinite(featureMm)) {
    p.closeMm = Math.min(p.closeMm, Math.max(0.15, 0.25 * featureMm));
    p.unevenMm = Math.min(p.unevenMm, 0.08 * featureMm + mg);
    // cut ON the line (lettering): heavy display fonts have notches of only ~1/3 stroke (an
    // Archivo Black E at 8 mm: 0.6 mm); every tool simplifies further on its own
    if (mg < 0.5) p.closeMm = Math.min(p.closeMm, Math.max(0.12, 0.13 * featureMm));
  }
  if (fillHoles === true) p.keepHoleRadiusMm = Infinity;
  else if (fillHoles === false) p.keepHoleRadiusMm = 0;
  else if (!getCutTool(tool).canCutHoles) p.keepHoleRadiusMm = Math.max(p.keepHoleRadiusMm, 12);
  return p;
}

/** Knife 'auto' hole kid floor (inscribed diameter, mm) at LEVELS (amendment f): none below Kindergarten. */
export const KNIFE_HOLE_KID_FLOOR: Level7 = [Infinity, Infinity, 10, 4, 0, 0, 0];

/** Ladder value at the research index r (exact below Master; r = 1 maps to Master paper artist). */
const ladderOf = (r: Research): number => researchToLadder(asResearch(r));

/** Knife 'auto' hole size (inscribed diameter, mm): max(contract holeMm, kid floor) x physics. Infinity = none. */
export function knifeAutoHoleMm(r: Research, ladder = ladderOf(r), physics = beyondPhysicsScale(ladder)): number {
  const s = clamp01(ladder);
  // the floor is a step table (none / none / 10 / 4 / 0): no interpolation into Infinity
  const x = Math.min(0.75, s) * 8;
  const i = Math.min(5, Math.floor(x)), t = x - i;
  const a = KNIFE_HOLE_KID_FLOOR[i], b = KNIFE_HOLE_KID_FLOOR[i + 1];
  const floor = Number.isFinite(a) && Number.isFinite(b) ? lerp(a, b, t) : t > 0.999 ? b : a;
  if (!Number.isFinite(floor)) return Infinity;
  return Math.max(minFeatureMm('knife', r).holeMm, floor) * physics;
}

/**
 * Region parameters the non-scissors tools use (region.ts delegates here): the legacy parameters plus the
 * documented deltas (header). `opts.physics` (beyondPhysicsScale of the ladder value; region.ts may pass it) and
 * `opts.ladder` default to the values of a real hand at r (physics 1).
 */
export function toolRegionParams(tool: NonScissorsTool, skill: Research, roughness: number, marginMm: number, fillHoles: boolean | 'auto', featureMm = Infinity, opts: { ladder?: number; physics?: number } = {}): RegionParams {
  const p = legacyToolRegionParams(tool, skill, roughness, marginMm, fillHoles, featureMm);
  const r = asResearch(skill);
  const ladder = opts.ladder ?? ladderOf(r);
  const ps = opts.physics ?? beyondPhysicsScale(ladder);
  // (a) no 2D margin noise: the tools drift along the arc themselves (ArcDrift, x human)
  p.unevenMm = 0;
  p.unevenBias = 0;
  // physical detail limit: the closing bridges what the tool cannot get into; the top level gets into a bit more
  p.closeMm *= ps;
  if (tool === 'knife' && fillHoles === 'auto') {
    // (b) the hand decides which holes to bother with: none below the second level (amendment f)
    const d = knifeAutoHoleMm(r, ladder, ps);
    p.keepHoleRadiusMm = Number.isFinite(d) ? d / 2 : Infinity;
  }
  if (tool === 'laser') {
    // (c) a machine bridges nothing (the kerf widens gaps) and cuts holes down to its own minimum
    p.closeMm = 0.05;
    if (fillHoles === 'auto') p.keepHoleRadiusMm = (minFeatureMm('laser', r).holeMm * ps) / 2;
  }
  return p;
}

/**
 * The legacy margin wander of a tool (what regionParams used to put into the region as 2D fbm), so the tools can
 * keep the same amount along the arc: { unevenMm (amplitude), unevenWavelengthMm, unevenBias (mean extra margin as
 * a fraction of unevenMm) }.
 */
export function legacyWander(tool: NonScissorsTool, skill: Research, roughness: number, marginMm: number, featureMm = Infinity): { unevenMm: number; unevenWavelengthMm: number; unevenBias: number } {
  const p = legacyToolRegionParams(tool, skill, roughness, marginMm, 'auto', featureMm);
  return { unevenMm: p.unevenMm, unevenWavelengthMm: p.unevenWavelengthMm, unevenBias: p.unevenBias ?? 0 };
}

// ---------------------------------------------------------------------------------------------------------------
// Shared hand model
// ---------------------------------------------------------------------------------------------------------------

/** The skill scales of one cut: ladder s, research r, human h (mistakes x h), physics ps (limits x ps). */
export interface ToolSkill {
  s: number;
  r: Research;
  h: number;
  ps: number;
}
/** From a ToolContext (cut/index.ts fills ladder / human / physics; older callers: a real hand at r). */
export function toolSkill(ctx: Pick<ToolContext, 'skill' | 'ladder' | 'human' | 'physics'>): ToolSkill {
  const r = asResearch(Number.isFinite(ctx.skill) ? ctx.skill : 0.5);
  const s = clamp01(ctx.ladder ?? ladderOf(r));
  return { s, r, h: ctx.human ?? beyondHumanScale(s), ps: ctx.physics ?? beyondPhysicsScale(s) };
}

/** A table row by level: 'M' mistake rate / 'J' jitter x h, 'Q' quality toward `perfect`, 'P' physical x ps, 'F' fixed. */
export function row(k: ToolSkill, kind: 'M' | 'J' | 'Q' | 'P' | 'F', v: Level7, perfect = 1): number {
  const base = atLevel(k.s, v);
  switch (kind) {
    case 'M':
    case 'J':
      return base * k.h;
    case 'Q':
      return perfect - (perfect - base) * k.h;
    case 'P':
      return base * k.ps;
    default:
      return base;
  }
}

/** Standard normal from two hashed uniforms (deterministic). */
export function hashGauss(seed: number, k: number): number {
  const u = Math.max(1e-12, hashU01(seed, 2 * k));
  const v = hashU01(seed, 2 * k + 1);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Mean-reverting lateral drift along a closed path (Ornstein-Uhlenbeck in arc length): stationary sd `sigma`,
 * correlation length `ell`, sampled every `step` (all in the same unit, e.g. px). Noise per arc cell
 * (hash32(seed, cell)): the drift is anchored to arc length. The loop is closed by bridging the last
 * min(2 ell, L / 3) back to the start value. at(s) is periodic in L.
 */
export class ArcDrift {
  private x: Float64Array;
  private n: number;
  constructor(seed: number, readonly L: number, readonly sigma: number, ell: number, readonly step: number) {
    const n = Math.max(4, Math.ceil(L / Math.max(1e-6, step)));
    this.n = n;
    const x = new Float64Array(n + 1);
    if (sigma > 0 && L > 0) {
      const d = L / n;
      const rho = Math.exp(-d / Math.max(1e-6, ell));
      const k = sigma * Math.sqrt(1 - rho * rho);
      x[0] = sigma * hashGauss(seed, 0);
      for (let i = 1; i <= n; i++) x[i] = rho * x[i - 1] + k * hashGauss(seed, i);
      // close the loop: bridge the end back to the start
      const B = Math.min(2 * ell, L / 3);
      const jump = x[0] - x[n];
      for (let i = 0; i <= n; i++) {
        const a = i * d;
        if (a > L - B) x[i] += (jump * (a - (L - B))) / Math.max(1e-6, B);
      }
    }
    this.x = x;
  }
  /** Smooth (Catmull-Rom) between the OU samples: a hand path has no kinks at the sample spacing. */
  at(s: number): number {
    if (this.sigma <= 0) return 0;
    const n = this.n, x = this.x;
    let u = (s / this.L) * n;
    u = ((u % n) + n) % n;
    const i = Math.floor(u);
    const t = u - i;
    // x[n] == x[0] (closed): index modulo n
    const a = x[(i - 1 + n) % n], b = x[i % n], c = x[(i + 1) % n], d = x[(i + 2) % n];
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  }
}

/** One gross excursion (a wide spot, an inward wander, or a kid's lurch), anchored to a point of a region ring. */
export interface GrossEvent {
  /** Index in the rings passed to grossPool. */
  ring: number;
  /** Anchor on that ring (mask px) and its outward normal. */
  x: number;
  y: number;
  /** Amplitude (mm, > 0) and length along the outline (mm). */
  ampMm: number;
  lenMm: number;
  /** 'out' = into the waste (a wide spot), 'in' = into the paper, 'lurch' = a straight overshoot and back. */
  kind: 'out' | 'in' | 'lurch';
  shape: number;
}

/**
 * One gross-excursion pool per piece (design section 5.5, every tool): the rings whose own perimeter is at least
 * pi * crossover (15 mm) are concatenated in rank order (|area| desc, then perimeter); contract grossCandidates
 * (64) on the normalised total, kept when keepCandidate(u, grossCount(P, r, s) x kGross). Amplitude
 * bandMm x (size / 100)^.6 x (.4 + .6 shape), length 3-6 amplitudes. Types: out 60 %, in 25 %, lurch 15 %
 * (lurch only below .375; otherwise out). Splitting the outline into rings does not change the rate.
 */
export function grossPool(rings: readonly Ring[], pxPerMm: number, seed: number, k: ToolSkill, bandMm: number, sizeMm: number, kGross = 1): GrossEvent[] {
  const idx = rings.map((_, i) => i).filter((i) => perimeter(rings[i]) / pxPerMm >= Math.PI * 15 && rings[i].length >= 3);
  if (!idx.length || bandMm <= 0) return [];
  idx.sort((a, b) => {
    const da = area(rings[b]) - area(rings[a]);
    if (Math.abs(da) > 0.005 * Math.max(area(rings[a]), area(rings[b]))) return da;
    return perimeter(rings[b]) - perimeter(rings[a]);
  });
  const per = idx.map((i) => perimeter(rings[i]) / pxPerMm);
  const P = per.reduce((a, b) => a + b, 0);
  const count = grossCount(P, k.r, k.s) * kGross;
  if (count <= 0) return [];
  const pool = 64;
  const gseed = hash32(seed, 0x67726f73);
  const hb = bandMm * Math.pow(Math.max(1, sizeMm) / 100, 0.6);
  const out: GrossEvent[] = [];
  grossCandidates(gseed, pool).forEach((c, ci) => {
    if (!keepCandidate(c.u, count, pool)) return;
    // locate t on the concatenated outline
    let a = c.t * P, j = 0;
    while (j < per.length - 1 && a > per[j]) a -= per[j++];
    const ri = idx[j];
    const ring = rings[ri];
    const pt = pointAtArc(ring, (a / per[j]) * perimeter(ring));
    const amp = hb * (0.4 + 0.6 * c.shape);
    const u2 = hashU01(gseed, 1000 + ci);
    const u3 = hashU01(gseed, 2000 + ci);
    let kind: GrossEvent['kind'] = u2 < 0.6 ? 'out' : u2 < 0.85 ? 'in' : 'lurch';
    if (kind === 'lurch' && k.s >= 0.375) kind = 'out';
    out.push({ ring: ri, x: pt[0], y: pt[1], ampMm: amp, lenMm: amp * (3 + 3 * u3), kind, shape: c.shape });
  });
  return out;
}

/** Point at arc length `a` (px) along a closed ring from ring[0]. */
export function pointAtArc(ring: readonly Vec2[], a: number): Vec2 {
  const n = ring.length;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (acc + l >= a) {
      const t = l > 0 ? (a - acc) / l : 0;
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    }
    acc += l;
  }
  return ring[0];
}

/** Index of the vertex of `pts` nearest to (x, y). */
export function nearestVertex(pts: readonly Vec2[], x: number, y: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/**
 * Smooth gross bump profile along the arc: 1 at the centre, 0 beyond +-len/2 (raised cosine). `d` = arc distance
 * from the anchor (same unit as len).
 */
export const bumpProfile = (d: number, len: number): number => (Math.abs(d) >= len / 2 ? 0 : 0.5 + 0.5 * Math.cos((2 * Math.PI * d) / len));

/** Small-work caps (design section 5.9, every tool): lateral error |e| <= .35 x stroke (soft, tanh). */
export const LATERAL_CAP_FRAC = 0.35;
/** Every discrete event (slit, step, tag, bite, overcut, gross amplitude) <= .4 x the local stroke. */
export const EVENT_CAP_FRAC = 0.4;
export const softCap = (e: number, cap: number): number => (cap > 0 && Number.isFinite(cap) ? cap * Math.tanh(e / cap) : e);

/** Is this the outline of a hole (negative orientation)? */
export const isHoleRing = (r: readonly Vec2[]): boolean => signedArea(r) < 0;
