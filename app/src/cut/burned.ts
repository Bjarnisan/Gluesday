/**
 * Burned edges. Reference: references/04-burned-edges. Fire eats the paper from the edge: a
 * general retreat (stronger on convex parts that burn from two sides), irregular burned-away
 * scallops (concave arcs 3-15 mm meeting in outward cusps), fine crumbly roughness, and the
 * occasional small burn hole near the edge; at low skill, deep lumpy bites (20-60 mm across on a
 * page-size piece, scaled with the piece) where the flame dwelt. Computed on a distance field
 * (robust), then the crumbs are added along the contour. Renderer hints in meta: char rim and
 * scorch widths.
 *
 * Thin parts: anyone but a toddler (skill >= 0.15) blows the flame out before it eats through a
 * tree trunk or a letter stroke, so every burn depth is capped at a fraction of the LOCAL width
 * of the paper (ray-marched widths at the outline, carried into the grid by a nearest-seed
 * transform). Below 0.15 the caps relax and thin parts may burn through.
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
import { lap, lerp, now, type ToolContext } from './context';
import { ringHalfWidths, type InsideField } from './width';

export function burnedCut(rings: Ring[], ctx: ToolContext): CutResult {
  let tt = now();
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
  // (the widths only need the inside distances)
  const sdf = sdfFromCoverage(cov, gw, gh, 1, baseMm * mm > 2 * f ? 'inside' : 'both');
  tt = lap(tt, 'b.sdf');
  // openness: 0.5 on a straight edge, ~0.75 at a right-angle convex corner, more at thin tips
  const rad = Math.max(1, Math.round((3 * mm) / f));
  const blur = boxBlur(cov, gw, gh, rad);
  const seedN = hashSeed(ctx.seed, 'burnfield');
  const noiseWl = lerp(9, 16, sk) * mm;
  const noiseAmp = lerp(1.3, 0.35, sk) * rf * onLine * mm;
  const convexK = lerp(7, 3.5, sk) * onLine * mm;
  const maxDepth = baseMm * mm + noiseAmp * 1.6 + 0.5 * convexK; // px

  // ---- local width caps (fraction of the local width each side may lose)
  const capFrac = sk >= 0.15 ? 0.22 : lerp(0.4, 0.22, sk / 0.15);
  const infos: PathInfo[] = rings.map((ring) => analyze(ring, Math.max(1, 0.5 * mm)));
  const field: InsideField = { D: new Float32Array(n), gw, gh, gx0: g.gx0, gy0: g.gy0, cell: f };
  for (let i = 0; i < n; i++) field.D[i] = Math.max(-1, sdf[i]) * f;
  // widths matter up to where no cap binds: the general retreat (maxDepth / capFrac) and, for
  // the kid bites that are width limited (skill 0.15-0.5), the deepest bite / 0.3
  const sizeMaxMm = Math.min(b.maxX - b.minX, b.maxY - b.minY) / mm;
  const biteNeed = sk >= 0.15 && sk < 0.5 ? (0.13 * sizeMaxMm * mm) / 0.3 : 0;
  const holeNeed = ctx.marginMm >= 1 ? 2 * (baseMm * mm + 8 * mm) + 2 * mm : 0; // burn holes test
  const probe = 0.5 * Math.max(maxDepth / capFrac, biteNeed, holeNeed) + 2 * f;
  const widths: Float64Array[] = infos.map((info) => (info.n >= 8 ? ringHalfWidths(field, info.pts, info.nrm, info.spacing, probe, { minWinPx: 0.6 * mm, stride: 2 }) : new Float64Array(info.n).fill(probe)));
  for (const w of widths) for (let i = 0; i < w.length; i++) w[i] *= 2; // full widths
  let capCell: Float32Array | null = null;
  let near: Int32Array | null = null;
  // widths at the probe limit are "wide enough": no cap there
  const saturated = 2 * probe * 0.98;
  // skill >= 0.15: the scallop discs and kid bites must not eat a thin part from the SIDE either
  // (a disc placed at one outline point reaches neighbouring strokes of a letter), so the final
  // field is clamped to the caps everywhere (see below)
  const clampAll = sk >= 0.15;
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

  // ---- retreat field. Noise only where it can matter (within maxDepth of the edge); deeper
  // cells keep a safe lower bound (they are > 2 cells from the burned edge).
  const F = new Float32Array(n);
  const band = maxDepth / f + 2;
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const v = sdf[i];
      if (v < -1e5 || v < -2) {
        F[i] = v < -1e5 ? -1e5 : v;
        continue;
      }
      if (v > band) {
        F[i] = v - maxDepth / f;
        continue;
      }
      const px = g.gx0 + (x + 0.5) * f, py = g.gy0 + (y + 0.5) * f;
      const nz = fbm2D(px, py, seedN, noiseWl, 3, 0.5);
      const open = 1 - blur[i];
      let depth = baseMm * mm + Math.abs(nz) * noiseAmp * 1.6 + Math.max(0, open - 0.5) * convexK;
      if (near && capCell) {
        const s = near[i];
        if (s >= 0 && capCell[s] < depth) depth = capCell[s];
      }
      F[i] = v - depth / f;
    }
  tt = lap(tt, 'b.field');
  // burned-away scallops and burn holes: subtract discs
  const disc = (cx: number, cy: number, r: number) => {
    const x0 = Math.max(0, Math.floor((cx - r - g.gx0) / f) - 1), x1 = Math.min(gw - 1, Math.ceil((cx + r - g.gx0) / f) + 1);
    const y0 = Math.max(0, Math.floor((cy - r - g.gy0) / f) - 1), y1 = Math.min(gh - 1, Math.ceil((cy + r - g.gy0) / f) + 1);
    for (let y = y0; y <= y1; y++) {
      const py = g.gy0 + (y + 0.5) * f;
      for (let x = x0; x <= x1; x++) {
        const i = y * gw + x;
        if (F[i] <= -1e5) continue;
        const px = g.gx0 + (x + 0.5) * f;
        const d = (Math.hypot(px - cx, py - cy) - r) / f;
        if (d < F[i]) F[i] = d;
      }
    }
  };
  /** Smallest width over +-span px of outline around vertex k. */
  const minWidth = (ri: number, k: number, span: number): number => {
    const info = infos[ri], w = widths[ri];
    const h = Math.ceil(span / info.spacing);
    let m = Infinity;
    for (let d = -h; d <= h; d++) m = Math.min(m, w[(((k + d) % info.n) + info.n) % info.n]);
    return m;
  };
  const holeDiscs: [number, number, number][] = [];
  rings.forEach((ring, ri) => {
    const info = infos[ri];
    if (info.n < 8) return;
    const wv = widths[ri];
    let s = rng.range(0, 8) * mm;
    while (s < info.L) {
      const k = Math.min(info.n - 1, Math.floor(s / info.spacing));
      const q = info.pts[k], nn = info.nrm[k];
      if (rng.chance(lerp(0.8, 0.5, sk))) {
        const r = rng.range(1.8, 7.5) * lerp(1.15, 0.6, sk) * onLine * mm;
        const depth = Math.min(r * rng.range(0.15, 0.55) * lerp(1.2, 0.7, sk), capFrac * wv[k]);
        const off = r - depth - baseMm * mm;
        disc(q[0] + nn[0] * off, q[1] + nn[1] * off, r);
      }
      s += rng.range(4, 13) * lerp(0.85, 1.4, sk) * mm;
    }
    // Kids / clumsy (NOTES 04): the flame dwelt and ate DEEP BITES right next to barely-touched
    // stretches: 20-60 mm across on a page-size piece, proportionally smaller on small pieces.
    // Lumpy (noise-warped) big discs, depth capped by the piece size and (skill >= 0.15) by the
    // local width.
    if (signedArea(ring) > 0 && sk < 0.5 && onLine > 0.6) {
      const bb = bounds([ring]);
      const sizeMm = Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY) / mm;
      const pB = Math.pow(1 - sk / 0.5, 1.2) * rf;
      const bites = Math.floor((info.L / (260 * mm)) * pB + rng.float() * Math.min(1, pB));
      const seedB = hashSeed(ctx.seed, 'burnbite');
      for (let c = 0; c < bites; c++) {
        const k = Math.floor(rng.float() * info.n);
        const q = info.pts[k], nn = info.nrm[k];
        const chord = Math.min(70, Math.max(6, rng.range(0.11, 0.32) * sizeMm)) * mm;
        let depth = Math.min(chord * rng.range(0.15, 0.38), 0.13 * sizeMm * mm);
        if (sk >= 0.15) depth = Math.min(depth, 0.3 * minWidth(ri, k, chord * 0.6));
        if (depth < 0.4 * mm) continue;
        // circle through the two chord ends with sagitta `depth`
        const r = (chord * chord) / (8 * depth) + depth / 2;
        const off = r - depth - baseMm * mm;
        const cx = q[0] + nn[0] * off, cy = q[1] + nn[1] * off;
        const wl = Math.max(4 * mm, chord * 0.35);
        const warpAmp = depth * 0.45;
        // only the rim matters: cells well inside the bite are simply burned away, cells
        // farther out than the warp can reach are untouched (no noise there)
        const reach = r + warpAmp * 1.2 + 2 * f;
        const x0 = Math.max(0, Math.floor((cx - reach - g.gx0) / f)), x1 = Math.min(gw - 1, Math.ceil((cx + reach - g.gx0) / f));
        const y0 = Math.max(0, Math.floor((cy - reach - g.gy0) / f)), y1 = Math.min(gh - 1, Math.ceil((cy + reach - g.gy0) / f));
        const inner = r - warpAmp * 1.2 - 2 * f;
        for (let y = y0; y <= y1; y++) {
          const py = g.gy0 + (y + 0.5) * f;
          for (let x = x0; x <= x1; x++) {
            const i = y * gw + x;
            if (F[i] <= -1e5) continue;
            const px = g.gx0 + (x + 0.5) * f;
            const dc = Math.hypot(px - cx, py - cy);
            if (dc >= reach) continue;
            if (dc <= inner) {
              const d = (dc - r + warpAmp * 1.2) / f;
              if (d < F[i]) F[i] = d;
              continue;
            }
            if ((dc - r - warpAmp * 1.2) / f >= F[i]) continue;
            // lumpy rim: the fire front advanced unevenly (lobes of a few mm on the bay's edge)
            const warp = fbm2D(px, py, seedB + c, wl, 3, 0.55) * warpAmp;
            const d = (dc - r - warp) / f;
            if (d < F[i]) F[i] = d;
          }
        }
      }
    }
    if (signedArea(ring) > 0 && ctx.marginMm >= 1) {
      const holes = Math.floor((info.L / (100 * mm)) * lerp(1.6, 0.15, sk) * rf + rng.float() * 0.8);
      for (let h = 0; h < holes; h++) {
        const k = Math.floor(rng.float() * info.n);
        const q = info.pts[k], nn = info.nrm[k];
        const r = rng.range(0.5, 2.0) * mm;
        const inset = baseMm * mm + r + rng.range(1.5, 6) * mm;
        // never punch through a narrow part
        if (wv[k] < 2 * (inset + r) + 2 * mm) continue;
        holeDiscs.push([q[0] - nn[0] * inset, q[1] - nn[1] * inset, r]);
      }
    }
  });
  // no burn-through of thin parts (skill >= 0.15): whatever the retreat, scallops and bites did,
  // the paper keeps everything deeper than the cap of its nearest outline point
  if (clampAll && near && capCell) {
    // (the kid bites, skill < 0.5, are allowed 0.3 of the width: keep them as deep as designed)
    const clampK = sk < 0.5 ? 0.3 / capFrac : 1;
    for (let i = 0; i < n; i++) {
      const v = sdf[i];
      if (!(v > 0)) continue;
      const s = near[i];
      if (s < 0) continue;
      const lo = v - (clampK * capCell[s]) / f;
      if (F[i] < lo) F[i] = lo;
    }
  }
  // burn holes (inside the paper, away from narrow parts) last: the clamp would fill them
  for (const [hx, hy, hr] of holeDiscs) disc(hx, hy, hr);
  tt = lap(tt, 'b.bites');
  const raw = contourGrid(F, g, 0);
  const kept = filterRings(raw, mm, 3, 0.25, 0.3);
  tt = lap(tt, 'b.contour');
  // crumbly fine roughness along the burned contour
  kept.forEach((ring, ri) => {
    const isHole = signedArea(ring) < 0;
    const seed = hashSeed(ctx.seed, 'crumb', ri);
    const fine = Math.max(0.5, 0.05 * mm);
    const fr = resample(ring, fine);
    if (fr.length < 8) return;
    const info = analyzeRaw(fr, fine);
    const crumbs = new LoopFbm(seed, info.L, { wavelength: 1.6 * mm, minWavelength: 0.08 * mm, hurst: 0.55 });
    // (a 1.5 mm letter stroke can't lose 0.4 mm per side to crumbs)
    const amp = Math.min(lerp(0.3, 0.12, sk) * rf, 0.06 * (ctx.featureMm ?? Infinity)) * mm;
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
  lap(tt, 'b.crumbs');
  out.meta = {
    charWidthMm: lerp(1.3, 0.55, sk) * rf * (0.5 + 0.5 * onLine),
    scorchWidthMm: lerp(6, 2.5, sk) * rf * onLine,
    burnSeed: ctx.seed % 65536,
    edgeRoughMm: lerp(0.3, 0.12, sk) * rf,
  };
  return out;
}
