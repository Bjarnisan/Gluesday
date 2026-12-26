/**
 * Burned edges. Reference: references/04-burned-edges; scissors v2 design section 9 (burned). Fire eats the paper
 * from the edge: a general retreat (stronger on convex parts that burn from two sides), irregular burned-away
 * scallops (concave arcs 3-15 mm meeting in outward cusps), fine crumbly roughness and, at the low end, over-burned
 * bites, flare-ups into the subject, deep lumpy dwell bites and burn-through holes. Computed on a distance field
 * (robust), then the crumbs are added along the contour. Renderer hints in meta: char rim and scorch widths.
 *
 * Across the ladder: the HAND part (x beyondHumanScale) is the wavy line, the bites, flare-ups, holes and the
 * gross wanders; a skilled burner also COMPENSATES the mean retreat (Daycare none, Master / God-like all of it) so
 * the burned edge lands on the line. The PHYSICS part (x beyondPhysicsScale) is the crumbly roughness and a
 * shallow scallop floor. God-like: no bites, no burn-through, the low-passed edge within .08 mm (mean) of the line.
 *
 * Thin parts: anyone but a Daycare hand (ladder >= .15) blows the flame out before it eats through a tree trunk or a
 * letter stroke, so every burn depth is capped at a fraction of the LOCAL width of the paper (ray-marched widths at
 * the outline, carried into the grid by a nearest-seed transform). Below that the caps relax and thin parts may
 * burn through.
 */
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, bounds, removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import { boxBlur, rasterizeCoverage } from '../geometry/raster';
import { nearestSeed, sdfFromCoverage } from '../geometry/edt';
import { fbm2D, LoopFbm, LoopNoise } from '../geometry/noise';
import { hashSeed, Rng } from '../util/random';
import { analyze, analyzeRaw, type PathInfo } from './path';
import { contourGrid, filterRings, makeGrid } from './region';
import { lap, now, type ToolContext } from './context';
import { ringHalfWidths, type InsideField } from './width';
import { grossHalfBandMm, TOOL_FACTOR, roughFactor, wanderGain, type Level7 } from './scale';
import { grossPool, legacyWander, row, toolSkill } from './toolRegion';
import { eatenField, eatenMostMm } from './eaten';

/** Burned tables by level (LEVELS 0 .. .75). */
export const BURN = {
  retreatMm: [1.6, 1.45, 1.3, 1.0, 0.75, 0.6, 0.5] as Level7, // F (mean burn retreat)
  compensate: [0, 0.2, 0.4, 0.7, 0.85, 0.95, 1] as Level7, // Q (share of the mean retreat compensated)
  noiseMm: [2.6, 2.0, 1.5, 0.95, 0.7, 0.4, 0.2] as Level7, // J (wavy line)
  noiseWlMm: [9, 10, 11, 13, 14, 15, 16] as Level7, // F
  unevenMm: [3.2, 2.6, 2.0, 1.2, 0.75, 0.35, 0.15] as Level7, // J (signed wander, the old region unevenness)
  convexMm: [7, 6.4, 5.8, 5, 4.2, 3.8, 3.5] as Level7, // J (convex parts burn from two sides; floor x physics)
  scallop: [0.8, 0.75, 0.7, 0.6, 0.55, 0.5, 0.5] as Level7, // F (share of positions with a scallop)
  scallopDepth: [1.2, 1.1, 1.0, 0.85, 0.75, 0.7, 0.7] as Level7, // J (depth factor)
  scallopSize: [1.15, 1.05, 0.95, 0.8, 0.7, 0.65, 0.6] as Level7, // F
  scallopGap: [0.85, 0.95, 1.05, 1.2, 1.3, 1.35, 1.4] as Level7, // F
  dwellPer260: [1, 0.8, 0.6, 0.25, 0, 0, 0] as Level7, // M (deep lumpy dwell bites)
  bitePer100: [3.5, 2.8, 2.0, 0.9, 0.35, 0.15, 0.1] as Level7, // M (over-burned bites)
  biteMaxMm: [6, 5.2, 4.4, 3, 1.8, 1.1, 0.9] as Level7, // J
  flarePer100: [0.75, 0.6, 0.45, 0.2, 0.05, 0, 0] as Level7, // M (flare-ups eating the subject)
  throughPerPiece: [2, 1.5, 1, 0.4, 0.15, 0.05, 0] as Level7, // M (burn-through holes)
  holesPer100: [1.6, 1.3, 1.0, 0.6, 0.35, 0.2, 0.15] as Level7, // M (small burn holes near the edge, margin >= 1)
  crumbMm: [0.3, 0.27, 0.24, 0.19, 0.15, 0.13, 0.12] as Level7, // P
  charMm: [1.3, 1.2, 1.1, 0.9, 0.75, 0.65, 0.55] as Level7, // F
  scorchMm: [6, 5.4, 4.8, 3.9, 3.2, 2.8, 2.5] as Level7, // F
  charWidthCv: [0.5, 0.45, 0.4, 0.3, 0.2, 0.12, 0.08] as Level7, // J (char rim width wander; 0 at God-like)
  charIntensityCv: [0.55, 0.5, 0.44, 0.33, 0.22, 0.14, 0.09] as Level7, // J (blotchy darkness of the char; 0 at God-like)
};

/**
 * The char rim data a renderer can read: per-position width and intensity multipliers along `lengthMm` of burned
 * edge, 1 = the even char. Width and intensity wander with the given coefficients of variation (both 0 at God-like
 * through beyondHumanScale, so the profile is exactly constant there).
 */
export function charProfile(seed: number, lengthMm: number, widthCv: number, intensityCv: number, stepMm = 1): { width: Float32Array; intensity: Float32Array } {
  const n = Math.max(1, Math.ceil(lengthMm / stepMm));
  const width = new Float32Array(n).fill(1);
  const intensity = new Float32Array(n).fill(1);
  if (widthCv <= 0 && intensityCv <= 0) return { width, intensity };
  const rng = new Rng(hashSeed(seed, 'charprofile'));
  // smooth wander: linear blend between random knots 4-9 mm apart (unit-variance uniform knots)
  const knots = (cv: number) => {
    const out = new Float32Array(n);
    if (cv <= 0) return out.fill(1);
    let a = rng.range(-1, 1) * Math.sqrt(3), bb = rng.range(-1, 1) * Math.sqrt(3);
    let left = 0, span = Math.max(1, Math.round(rng.range(4, 9) / stepMm));
    for (let i = 0; i < n; i++) {
      if (left >= span) { a = bb; bb = rng.range(-1, 1) * Math.sqrt(3); left = 0; span = Math.max(1, Math.round(rng.range(4, 9) / stepMm)); }
      const t = left++ / span;
      out[i] = Math.max(0.1, 1 + cv * (a + (bb - a) * t));
    }
    return out;
  };
  width.set(knots(widthCv));
  intensity.set(knots(intensityCv));
  return { width, intensity };
}
/** Expected |fbm2D| (3 octaves, gain .5): the mean of the noise retreat term, for the compensation. */
const MEAN_ABS_FBM = 0.28;

export function burnedCut(rings: Ring[], ctx: ToolContext): CutResult {
  let tt = now();
  const mm = ctx.pxPerMm;
  const k = toolSkill(ctx);
  const { s, h, ps } = k;
  const rf = roughFactor(ctx.rough);
  const J = (v: Level7) => row(k, 'J', v) * rf;
  const M = (v: Level7) => row(k, 'M', v) * rf;
  const F = (v: Level7) => row(k, 'F', v);
  const rng = new Rng(hashSeed(ctx.seed, 'burn'));
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  const b = bounds(rings);
  if (!isFinite(b.minX)) return out;
  const ev = (kind: string, q: Vec2, spanMm?: number) => {
    if (!ctx.debug) return;
    const e: { kind: string; x: number; y: number; spanMm?: number } = { kind, x: q[0], y: q[1] };
    if (spanMm !== undefined) e.spanMm = spanMm;
    ctx.debug.events.push(e);
  };
  // burning right on the line (lettering): much gentler, or the glyphs burn away
  const onLine = Math.min(1, 0.3 + Math.max(0, ctx.marginMm) / 5);
  const baseMm = F(BURN.retreatMm) * rf * onLine;
  const noiseWl = F(BURN.noiseWlMm) * mm;
  const noiseAmp = J(BURN.noiseMm) * onLine * mm;
  const convexK = Math.max(J(BURN.convexMm), 0.5 * ps) * onLine * mm;
  // the legacy region wander (signed) now lives here, x human
  const lw = legacyWander('burned', k.r, ctx.rough, ctx.marginMm, ctx.featureMm ?? Infinity);
  lw.unevenMm *= wanderGain(ctx.rough); // SKL-70
  const unevenAmp = J(BURN.unevenMm) * onLine * mm;
  const unevenBias = lw.unevenBias * lw.unevenMm * h * mm;
  // the retreat a skilled burner compensates (the edge lands on the line)
  const comp = row(k, 'Q', BURN.compensate, 1) * (baseMm * mm + MEAN_ABS_FBM * noiseAmp * 1.6);
  const grow = comp + unevenBias + 1.2 * unevenAmp;
  const g = makeGrid({ x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY }, 2 * mm + grow, (0.3 - 0.1 * Math.min(1, s / 0.75)) * mm);
  const { gw, gh, f } = g;
  const n = gw * gh;
  const cov = rasterizeCoverage(rings, gw, gh, g.gx0, g.gy0, 1 / f);
  // (the widths only need the inside distances; growing outward needs both sides)
  const sdf = sdfFromCoverage(cov, gw, gh, 1, grow > 0.5 * f || baseMm * mm <= 2 * f ? 'both' : 'inside');
  tt = lap(tt, 'b.sdf');
  // openness: 0.5 on a straight edge, ~0.75 at a right-angle convex corner, more at thin tips
  const rad = Math.max(1, Math.round((3 * mm) / f));
  const blur = boxBlur(cov, gw, gh, rad);
  const seedN = hashSeed(ctx.seed, 'burnfield');
  const seedU = hashSeed(ctx.seed, 'burnwander');
  // (lit on purpose, and made since fire eats unevenly: cut/eaten.ts)
  const eat = ctx.eaten ? eatenField(ctx.ladder ?? ctx.skill, ctx.seed, ctx.held) : null;
  const eatMost = eat ? eatenMostMm(ctx.ladder ?? ctx.skill, ctx.held) * mm : 0;
  const maxDepth = baseMm * mm + noiseAmp * 1.6 + 0.5 * convexK + eatMost; // px
  const size = ctx.sizeMm ?? 100;

  // ---- local width caps (fraction of the local width each side may lose)
  const capFrac = s >= 0.15 ? 0.22 : 0.4 + (0.22 - 0.4) * (s / 0.15);
  const infos: PathInfo[] = rings.map((ring) => analyze(ring, Math.max(1, 0.5 * mm)));
  const field: InsideField = { D: new Float32Array(n), gw, gh, gx0: g.gx0, gy0: g.gy0, cell: f };
  for (let i = 0; i < n; i++) field.D[i] = Math.max(-1, sdf[i]) * f;
  // widths matter up to where no cap binds: the general retreat (maxDepth / capFrac) and the deepest bite / 0.3
  const sizeMaxMm = Math.min(b.maxX - b.minX, b.maxY - b.minY) / mm;
  const biteNeed = s >= 0.15 ? Math.max(M(BURN.dwellPer260) > 0 ? (0.13 * sizeMaxMm * mm) / 0.3 : 0, (J(BURN.biteMaxMm) * mm) / 0.3) : 0;
  const holeNeed = 2 * (baseMm * mm + 8 * mm) + 2 * mm; // burn holes test
  const probe = 0.5 * Math.max(maxDepth / capFrac, biteNeed, holeNeed) + 2 * f;
  const widths: Float64Array[] = infos.map((info) => (info.n >= 8 ? ringHalfWidths(field, info.pts, info.nrm, info.spacing, probe, { minWinPx: 0.6 * mm, stride: 2 }) : new Float64Array(info.n).fill(probe)));
  for (const w of widths) for (let i = 0; i < w.length; i++) w[i] *= 2; // full widths
  let capCell: Float32Array | null = null;
  let near: Int32Array | null = null;
  // widths at the probe limit are "wide enough": no cap there
  const saturated = 2 * probe * 0.98;
  // ladder >= .15: the scallop discs and bites must not eat a thin part from the SIDE either (a disc placed at
  // one outline point reaches neighbouring strokes of a letter), so the final field is clamped to the caps
  const clampAll = s >= 0.15;
  {
    let needed = false;
    for (const w of widths) for (let i = 0; i < w.length && !needed; i++) if (capFrac * w[i] < maxDepth || (clampAll && w[i] < saturated)) needed = true;
    if (needed) {
      const seed = new Uint8Array(n);
      capCell = new Float32Array(n).fill(Infinity);
      infos.forEach((info, ri) => {
        const w = widths[ri];
        for (let i = 0; i < info.n; i++) {
          const cx = Math.floor((info.pts[i][0] - g.gx0) / f), cy = Math.floor((info.pts[i][1] - g.gy0) / f);
          if (cx < 0 || cy < 0 || cx >= gw || cy >= gh) continue;
          const c = cy * gw + cx;
          seed[c] = 1;
          const cap = w[i] < saturated ? capFrac * w[i] : Infinity;
          if (cap < capCell![c]) capCell![c] = cap;
        }
      });
      near = nearestSeed(seed, gw, gh);
    }
  }
  tt = lap(tt, 'b.widths');

  // gross wanders of the piece's pool: the flame ran on (in) or the burner stopped early (out)
  const gross = grossPool(rings, mm, hashSeed(ctx.seed, 'burn-gross'), k, grossHalfBandMm('burned', k.r) * onLine, size, TOOL_FACTOR.burned.kGross);
  for (const q of gross) ev('gross', [q.x, q.y], q.lenMm);

  // ---- retreat field. Noise only where it can matter (within maxDepth of the edge); deeper cells keep a safe
  // lower bound (they are > 2 cells from the burned edge).
  const Fd = new Float32Array(n);
  const band = maxDepth / f + 2;
  const outBand = -(2 + grow / f);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const v = sdf[i];
      if (v < -1e5 || v < outBand) {
        Fd[i] = v < -1e5 ? -1e5 : v;
        continue;
      }
      if (v > band) {
        Fd[i] = v - maxDepth / f;
        continue;
      }
      const px = g.gx0 + (x + 0.5) * f, py = g.gy0 + (y + 0.5) * f;
      const nz = noiseAmp > 0 ? fbm2D(px, py, seedN, noiseWl, 3, 0.5) : 0;
      const open = 1 - blur[i];
      let depth = baseMm * mm + Math.abs(nz) * noiseAmp * 1.6 + Math.max(0, open - 0.5) * convexK;
      if (eat) depth += eat(px / mm, py / mm) * mm;
      if (near && capCell && v >= 0) {
        const sd = near[i];
        if (sd >= 0 && capCell[sd] < depth) depth = capCell[sd];
      }
      let wander = comp + unevenBias;
      if (unevenAmp > 0) wander += 2 * fbm2D(px, py, seedU, 22 * mm, 3, 0.5) * unevenAmp;
      for (const q of gross) {
        const d = Math.hypot(px - q.x, py - q.y);
        const L = q.lenMm * mm;
        if (d < L / 2) wander += (q.kind === 'in' ? -1 : 1) * q.ampMm * mm * (0.5 + 0.5 * Math.cos((2 * Math.PI * d) / L));
      }
      Fd[i] = v - (depth - wander) / f;
    }
  tt = lap(tt, 'b.field');
  // burned-away scallops, bites and holes: subtract discs
  const disc = (cx: number, cy: number, r: number) => {
    const x0 = Math.max(0, Math.floor((cx - r - g.gx0) / f) - 1), x1 = Math.min(gw - 1, Math.ceil((cx + r - g.gx0) / f) + 1);
    const y0 = Math.max(0, Math.floor((cy - r - g.gy0) / f) - 1), y1 = Math.min(gh - 1, Math.ceil((cy + r - g.gy0) / f) + 1);
    for (let y = y0; y <= y1; y++) {
      const py = g.gy0 + (y + 0.5) * f;
      for (let x = x0; x <= x1; x++) {
        const i = y * gw + x;
        if (Fd[i] <= -1e5) continue;
        const px = g.gx0 + (x + 0.5) * f;
        const d = (Math.hypot(px - cx, py - cy) - r) / f;
        if (d < Fd[i]) Fd[i] = d;
      }
    }
  };
  /** Smallest width over +-span px of outline around vertex k. */
  const minWidth = (ri: number, kk: number, span: number): number => {
    const info = infos[ri], w = widths[ri];
    const hh = Math.ceil(span / info.spacing);
    let m = Infinity;
    for (let d = -hh; d <= hh; d++) m = Math.min(m, w[(((kk + d) % info.n) + info.n) % info.n]);
    return m;
  };
  /** A bite of chord c and depth d at outline vertex kk (circle through the chord ends with sagitta d), from the burned edge. */
  const biteAt = (ri: number, kk: number, chord: number, depth: number, from: number) => {
    const info = infos[ri];
    const q = info.pts[kk], nn = info.nrm[kk];
    const r = (chord * chord) / (8 * depth) + depth / 2;
    const off = r - depth - from;
    disc(q[0] + nn[0] * off, q[1] + nn[1] * off, r);
  };
  const holeDiscs: [number, number, number][] = [];
  const edgeAt = baseMm * mm - comp; // where the burned edge sits (inward of the region), on average
  const scDepthK = J(BURN.scallopDepth) / rf; // (J includes rf; depth factor without it)
  rings.forEach((ring, ri) => {
    const info = infos[ri];
    if (info.n < 8) return;
    const wv = widths[ri];
    let sArc = rng.range(0, 8) * mm;
    while (sArc < info.L) {
      const kk = Math.min(info.n - 1, Math.floor(sArc / info.spacing));
      const q = info.pts[kk], nn = info.nrm[kk];
      if (rng.chance(F(BURN.scallop))) {
        const r = rng.range(1.8, 7.5) * F(BURN.scallopSize) * onLine * mm;
        // hand depth (x human) plus a shallow physical floor (x physics)
        const depth = Math.min(r * rng.range(0.15, 0.55) * scDepthK * rf + 0.06 * ps * mm, capFrac * wv[kk]);
        const off = r - depth - edgeAt;
        disc(q[0] + nn[0] * off, q[1] + nn[1] * off, r);
      }
      sArc += rng.range(4, 13) * F(BURN.scallopGap) * mm;
    }
    const outer = signedArea(ring) > 0;
    // over-burned bites (2-6 mm deep at the low end), never through a narrow part (ladder >= .15)
    const pBite = M(BURN.bitePer100);
    const bMax = J(BURN.biteMaxMm) * onLine;
    if (outer && pBite > 0 && bMax > 0.2) {
      const cnt = Math.floor((info.L / (100 * mm)) * pBite + rng.float());
      for (let c = 0; c < cnt; c++) {
        const kk = Math.floor(rng.float() * info.n);
        let depth = rng.range(0.35, 1) * bMax * mm;
        const chord = depth * rng.range(1.6, 3.2);
        if (clampAll) depth = Math.min(depth, 0.3 * minWidth(ri, kk, chord * 0.6));
        if (depth < 0.2 * mm) continue;
        biteAt(ri, kk, chord, depth, edgeAt);
        ev('bite', info.pts[kk]);
      }
    }
    // flare-ups: the flame flared and ate into the subject (margin + .5-2.5 mm deep, 6-12 mm across)
    const pFlare = M(BURN.flarePer100);
    if (outer && pFlare > 0) {
      const cnt = Math.floor((info.L / (100 * mm)) * pFlare + rng.float());
      for (let c = 0; c < cnt; c++) {
        const kk = Math.floor(rng.float() * info.n);
        const chord = rng.range(6, 12) * mm;
        let depth = (Math.max(0, ctx.marginMm) + rng.range(0.5, 2.5)) * mm - edgeAt;
        if (clampAll) depth = Math.min(depth, 0.3 * minWidth(ri, kk, chord * 0.6));
        if (depth < 0.3 * mm) continue;
        biteAt(ri, kk, chord, depth, edgeAt);
        ev('flare', info.pts[kk], chord / mm);
      }
    }
    // Kids / clumsy (NOTES 04): the flame dwelt and ate DEEP BITES right next to barely-touched stretches: 20-60 mm
    // across on a page-size piece, proportionally smaller on small pieces. Lumpy (noise-warped) big discs, depth
    // capped by the piece size and (ladder >= .15) by the local width.
    const pB = M(BURN.dwellPer260);
    if (outer && pB > 0 && onLine > 0.6) {
      const bb = bounds([ring]);
      const sizeMm = Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY) / mm;
      const bites = Math.floor((info.L / (260 * mm)) * pB + rng.float() * Math.min(1, pB));
      const seedB = hashSeed(ctx.seed, 'burnbite');
      for (let c = 0; c < bites; c++) {
        const kk = Math.floor(rng.float() * info.n);
        const q = info.pts[kk], nn = info.nrm[kk];
        const chord = Math.min(70, Math.max(6, rng.range(0.11, 0.32) * sizeMm)) * mm;
        let depth = Math.min(chord * rng.range(0.15, 0.38), 0.13 * sizeMm * mm);
        if (clampAll) depth = Math.min(depth, 0.3 * minWidth(ri, kk, chord * 0.6));
        if (depth < 0.4 * mm) continue;
        ev('dwell', q, chord / mm);
        const r = (chord * chord) / (8 * depth) + depth / 2;
        const off = r - depth - edgeAt;
        const cx = q[0] + nn[0] * off, cy = q[1] + nn[1] * off;
        const wl = Math.max(4 * mm, chord * 0.35);
        const warpAmp = depth * 0.45;
        // only the rim matters: cells well inside the bite are simply burned away, cells farther out than the warp
        // can reach are untouched (no noise there)
        const reach = r + warpAmp * 1.2 + 2 * f;
        const x0 = Math.max(0, Math.floor((cx - reach - g.gx0) / f)), x1 = Math.min(gw - 1, Math.ceil((cx + reach - g.gx0) / f));
        const y0 = Math.max(0, Math.floor((cy - reach - g.gy0) / f)), y1 = Math.min(gh - 1, Math.ceil((cy + reach - g.gy0) / f));
        const inner = r - warpAmp * 1.2 - 2 * f;
        for (let y = y0; y <= y1; y++) {
          const py = g.gy0 + (y + 0.5) * f;
          for (let x = x0; x <= x1; x++) {
            const i = y * gw + x;
            if (Fd[i] <= -1e5) continue;
            const px = g.gx0 + (x + 0.5) * f;
            const dc = Math.hypot(px - cx, py - cy);
            if (dc >= reach) continue;
            if (dc <= inner) {
              const d = (dc - r + warpAmp * 1.2) / f;
              if (d < Fd[i]) Fd[i] = d;
              continue;
            }
            if ((dc - r - warpAmp * 1.2) / f >= Fd[i]) continue;
            // lumpy rim: the fire front advanced unevenly (lobes of a few mm on the bay's edge)
            const warp = fbm2D(px, py, seedB + c, wl, 3, 0.55) * warpAmp;
            const d = (dc - r - warp) / f;
            if (d < Fd[i]) Fd[i] = d;
          }
        }
      }
    }
    if (outer) {
      // small burn holes near the edge (in the margin), never through a narrow part
      if (ctx.marginMm >= 1) {
        const holes = Math.floor((info.L / (100 * mm)) * M(BURN.holesPer100) + rng.float() * 0.8 * Math.min(1, h + 0.25));
        for (let hh = 0; hh < holes; hh++) {
          const kk = Math.floor(rng.float() * info.n);
          const q = info.pts[kk], nn = info.nrm[kk];
          const r = rng.range(0.5, 2.0) * mm;
          const inset = edgeAt + r + rng.range(1.5, 6) * mm;
          if (wv[kk] < 2 * (inset + r) + 2 * mm) continue;
          holeDiscs.push([q[0] - nn[0] * inset, q[1] - nn[1] * inset, r]);
          ev('hole', q);
        }
      }
      // burn-through holes (low end): the flame went through the paper further in, >= 1.5 mm, never in a stroke
      // narrower than 3x the hole
      const through = M(BURN.throughPerPiece) * (ri === 0 ? 1 : 0);
      if (through > 0) {
        const cnt = Math.floor(through + rng.float());
        for (let c = 0; c < cnt; c++) {
          const kk = Math.floor(rng.float() * info.n);
          const q = info.pts[kk], nn = info.nrm[kk];
          const r = rng.range(0.75, 1.6) * mm;
          const inset = edgeAt + r + rng.range(2, 8) * mm;
          if (wv[kk] < 2 * inset + 6 * r) continue;
          holeDiscs.push([q[0] - nn[0] * inset, q[1] - nn[1] * inset, r]);
          ev('through', [q[0] - nn[0] * inset, q[1] - nn[1] * inset]);
        }
      }
    }
  });
  // no burn-through of thin parts (ladder >= .15): whatever the retreat, scallops and bites did, the paper keeps
  // everything deeper than the cap of its nearest outline point
  if (clampAll && near && capCell) {
    // (the bites are allowed 0.3 of the width: keep them as deep as designed)
    const clampK = 0.3 / capFrac;
    for (let i = 0; i < n; i++) {
      const v = sdf[i];
      if (!(v > 0)) continue;
      const sd = near[i];
      if (sd < 0) continue;
      const lo = v - (clampK * capCell[sd]) / f;
      if (Fd[i] < lo) Fd[i] = lo;
    }
  }
  // burn holes (inside the paper, away from narrow parts) last: the clamp would fill them
  for (const [hx, hy, hr] of holeDiscs) disc(hx, hy, hr);
  tt = lap(tt, 'b.bites');
  const raw = contourGrid(Fd, g, 0);
  const kept = filterRings(raw, mm, 3, 0.25, 0.3);
  tt = lap(tt, 'b.contour');
  // crumbly fine roughness along the burned contour (physics, x physics)
  const crumbMm = row(k, 'P', BURN.crumbMm) * rf;
  kept.forEach((ring, ri) => {
    const isHole = signedArea(ring) < 0;
    const seed = hashSeed(ctx.seed, 'crumb', ri);
    const fine = Math.max(0.5, 0.05 * mm);
    const fr = resample(ring, fine);
    if (fr.length < 8) return;
    const info = analyzeRaw(fr, fine);
    const crumbs = new LoopFbm(seed, info.L, { wavelength: 1.6 * mm, minWavelength: 0.08 * mm, hurst: 0.55 });
    // (a 1.5 mm letter stroke can't lose 0.4 mm per side to crumbs)
    const amp = Math.min(crumbMm, 0.06 * (ctx.featureMm ?? Infinity)) * mm;
    const flakes = new LoopNoise(seed ^ 0x7f4a7c15, info.L, 0.9 * mm);
    const pts: Vec2[] = new Array(info.n);
    for (let i = 0; i < info.n; i++) {
      const sa = info.s[i];
      const q = info.pts[i], nn = info.nrm[i];
      const fl = flakes.at(sa);
      // flakes broke off: occasional small inward bites
      const d = crumbs.at(sa) * amp - Math.max(0, fl - 0.45) * 2.2 * amp;
      pts[i] = [q[0] + nn[0] * d, q[1] + nn[1] * d];
    }
    let res = removeSelfIntersections(pts);
    if (res.length < 3 || area(res) < 0.2 * mm * mm) return;
    const sa = signedArea(res);
    if (isHole ? sa > 0 : sa < 0) res = res.reverse();
    out.rings.push(res);
  });
  lap(tt, 'b.crumbs');
  out.meta = {
    charWidthMm: F(BURN.charMm) * rf * (0.5 + 0.5 * onLine),
    scorchWidthMm: F(BURN.scorchMm) * rf * onLine,
    charWidthCv: J(BURN.charWidthCv),
    charIntensityCv: J(BURN.charIntensityCv),
    burnSeed: ctx.seed % 65536,
    edgeRoughMm: crumbMm,
  };
  return out;
}

