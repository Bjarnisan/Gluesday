/**
 * Burned edges. Reference: references/04-burned-edges. Fire eats the paper from the edge: a
 * general retreat (stronger on convex parts that burn from two sides), irregular burned-away
 * scallops (concave arcs 3-15 mm meeting in outward cusps), fine crumbly roughness, and the
 * occasional small burn hole near the edge; at low skill, deep lumpy bites 20-55 mm across where
 * the flame dwelt. Computed on a distance field (robust), then the
 * crumbs are added along the contour. Renderer hints in meta: char rim and scorch widths.
 */
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, bounds, removeSelfIntersections, resample, signedArea, type Ring } from '../geometry/polygon';
import { boxBlur, rasterizeCoverage } from '../geometry/raster';
import { sdfFromCoverage } from '../geometry/edt';
import { fbm2D, LoopFbm, LoopNoise } from '../geometry/noise';
import { hashSeed, Rng } from '../util/random';
import { analyze, analyzeRaw } from './path';
import { contourGrid, filterRings, makeGrid } from './region';
import { lerp, type ToolContext } from './context';

export function burnedCut(rings: Ring[], ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const sk = ctx.skill;
  const rf = 0.6 + 0.8 * ctx.rough;
  const rng = new Rng(hashSeed(ctx.seed, 'burn'));
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  const b = bounds(rings);
  if (!isFinite(b.minX)) return out;
  const g = makeGrid({ x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY }, 2 * mm, lerp(0.3, 0.2, sk) * mm);
  const { gw, gh, f } = g;
  const n = gw * gh;
  const cov = rasterizeCoverage(rings, gw, gh, g.gx0, g.gy0, 1 / f);
  // burning right on the line (lettering): much gentler, or the glyphs burn away
  const onLine = Math.min(1, 0.3 + Math.max(0, ctx.marginMm) / 5);
  const baseMm = lerp(1.6, 0.5, sk) * rf * onLine;
  const sdf = sdfFromCoverage(cov, gw, gh, 1, baseMm * mm > 2 * f ? 'inside' : 'both');
  // openness: 0.5 on a straight edge, ~0.75 at a right-angle convex corner, more at thin tips
  const rad = Math.max(1, Math.round((3 * mm) / f));
  const blur = boxBlur(cov, gw, gh, rad);
  const seedN = hashSeed(ctx.seed, 'burnfield');
  const noiseWl = lerp(9, 16, sk) * mm;
  const noiseAmp = lerp(1.3, 0.35, sk) * rf * onLine * mm;
  const convexK = lerp(7, 3.5, sk) * onLine * mm;
  const F = new Float32Array(n);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const v = sdf[i];
      if (v < -1e5) {
        F[i] = -1e5;
        continue;
      }
      const px = g.gx0 + (x + 0.5) * f, py = g.gy0 + (y + 0.5) * f;
      const nz = fbm2D(px, py, seedN, noiseWl, 3, 0.5);
      const open = 1 - blur[i];
      const depth = baseMm * mm + Math.abs(nz) * noiseAmp * 1.6 + Math.max(0, open - 0.5) * convexK;
      F[i] = v - depth / f;
    }
  // burned-away scallops and burn holes: subtract discs
  const disc = (cx: number, cy: number, r: number) => {
    const x0 = Math.max(0, Math.floor((cx - r - g.gx0) / f) - 1), x1 = Math.min(gw - 1, Math.ceil((cx + r - g.gx0) / f) + 1);
    const y0 = Math.max(0, Math.floor((cy - r - g.gy0) / f) - 1), y1 = Math.min(gh - 1, Math.ceil((cy + r - g.gy0) / f) + 1);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = g.gx0 + (x + 0.5) * f, py = g.gy0 + (y + 0.5) * f;
        const d = (Math.hypot(px - cx, py - cy) - r) / f;
        const i = y * gw + x;
        if (d < F[i]) F[i] = d;
      }
  };
  for (const ring of rings) {
    const info = analyze(ring, Math.max(1, 0.5 * mm));
    if (info.n < 8) continue;
    let s = rng.range(0, 8) * mm;
    while (s < info.L) {
      const k = Math.min(info.n - 1, Math.floor(s / info.spacing));
      const q = info.pts[k], nn = info.nrm[k];
      if (rng.chance(lerp(0.8, 0.5, sk))) {
        const r = rng.range(1.8, 7.5) * lerp(1.15, 0.6, sk) * onLine * mm;
        const depth = r * rng.range(0.15, 0.55) * lerp(1.2, 0.7, sk);
        const off = r - depth - baseMm * mm;
        disc(q[0] + nn[0] * off, q[1] + nn[1] * off, r);
      }
      s += rng.range(4, 13) * lerp(0.85, 1.4, sk) * mm;
    }
    // Kids / clumsy (NOTES 04): the flame dwelt and ate DEEP BITES 20-60 mm across right next to
    // barely-touched stretches. Lumpy (noise-warped) big discs, depth capped by the piece size.
    if (signedArea(ring) > 0 && sk < 0.5 && onLine > 0.6) {
      const bb = bounds([ring]);
      const sizeMm = Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY) / mm;
      const pB = Math.pow(1 - sk / 0.5, 1.2) * rf;
      const bites = Math.floor((info.L / (260 * mm)) * pB + rng.float() * Math.min(1, pB));
      const seedB = hashSeed(ctx.seed, 'burnbite');
      for (let c = 0; c < bites; c++) {
        const k = Math.floor(rng.float() * info.n);
        const q = info.pts[k], nn = info.nrm[k];
        const chord = rng.range(20, 55) * Math.min(1, Math.max(0.35, sizeMm / 90)) * mm;
        const depth = Math.min(chord * rng.range(0.18, 0.4), 0.13 * sizeMm * mm);
        // circle through the two chord ends with sagitta `depth`
        const r = (chord * chord) / (8 * depth) + depth / 2;
        const off = r - depth - baseMm * mm;
        const cx = q[0] + nn[0] * off, cy = q[1] + nn[1] * off;
        const x0 = Math.max(0, Math.floor((cx - r * 1.4 - g.gx0) / f)), x1 = Math.min(gw - 1, Math.ceil((cx + r * 1.4 - g.gx0) / f));
        const y0 = Math.max(0, Math.floor((cy - r * 1.4 - g.gy0) / f)), y1 = Math.min(gh - 1, Math.ceil((cy + r * 1.4 - g.gy0) / f));
        const wl = Math.max(4 * mm, chord * 0.35);
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const px = g.gx0 + (x + 0.5) * f, py = g.gy0 + (y + 0.5) * f;
            // lumpy rim: the fire front advanced unevenly (lobes of a few mm on the bay's edge)
            const warp = fbm2D(px, py, seedB + c, wl, 3, 0.55) * depth * 0.45;
            const d = (Math.hypot(px - cx, py - cy) - r - warp) / f;
            const i = y * gw + x;
            if (d < F[i]) F[i] = d;
          }
      }
    }
    if (signedArea(ring) > 0 && ctx.marginMm >= 1) {
      const holes =Math.floor((info.L / (100 * mm)) * lerp(1.6, 0.15, sk) * rf + rng.float() * 0.8);
      for (let h = 0; h < holes; h++) {
        const k = Math.floor(rng.float() * info.n);
        const q = info.pts[k], nn = info.nrm[k];
        const r = rng.range(0.5, 2.0) * mm;
        const inset = baseMm * mm + r + rng.range(1.5, 6) * mm;
        disc(q[0] - nn[0] * inset, q[1] - nn[1] * inset, r);
      }
    }
  }
  const raw = contourGrid(F, g, 0);
  const kept = filterRings(raw, mm, 3, 0.25, 0.3);
  // crumbly fine roughness along the burned contour
  kept.forEach((ring, ri) => {
    const isHole = signedArea(ring) < 0;
    const seed = hashSeed(ctx.seed, 'crumb', ri);
    const fine = Math.max(0.5, 0.05 * mm);
    const fr = resample(ring, fine);
    if (fr.length < 8) return;
    const info = analyzeRaw(fr, fine);
    const crumbs = new LoopFbm(seed, info.L, { wavelength: 1.6 * mm, minWavelength: 0.08 * mm, hurst: 0.55 });
    const amp = lerp(0.3, 0.12, sk) * rf * mm;
    const flakes = new LoopNoise(seed ^ 0x7f4a7c15, info.L, 0.9 * mm);
    const pts: Vec2[] = new Array(info.n);
    for (let i = 0; i < info.n; i++) {
      const s = info.s[i];
      const q = info.pts[i], nn = info.nrm[i];
      const fl = flakes.at(s);
      // flakes broke off: occasional small inward bites
      const d = crumbs.at(s) * amp - Math.max(0, fl - 0.45) * 2.2 * amp;
      pts[i] = [q[0] + nn[0] * d, q[1] + nn[1] * d];
    }
    let res = removeSelfIntersections(pts);
    if (res.length < 3 || area(res) < 0.2 * mm * mm) return;
    const sa = signedArea(res);
    if (isHole ? sa > 0 : sa < 0) res = res.reverse();
    out.rings.push(res);
  });
  out.meta = {
    charWidthMm: lerp(1.3, 0.55, sk) * rf * (0.5 + 0.5 * onLine),
    scorchWidthMm: lerp(6, 2.5, sk) * rf * onLine,
    burnSeed: ctx.seed % 65536,
    edgeRoughMm: lerp(0.3, 0.12, sk) * rf,
  };
  return out;
}
