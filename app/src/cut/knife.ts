/**
 * Craft knife (X-Acto) on a cutting mat. Reference: references/02-knife-cuts.
 * Precise and close to the subject, long straight drags, crisp mitred corners. At concave
 * corners the blade overruns: hair-thin slits continue both edge lines past the corner
 * (0.3-1 mm for pros, up to ~3 mm for beginners). Beginners cut curves as polygons, wobble
 * slightly and sometimes cut twice next to the first cut, leaving a hair-thin sliver line.
 */
import type { Vec2 } from '../model/types';
import type { Ring } from '../geometry/polygon';
import { analyze } from './path';
import { strokeCut, type StrokeParams, type StrokeCutResult } from './strokes';
import { lerp, type ToolContext } from './context';
import { hashSeed } from '../util/random';

export function knifeParams(skill: number, rough: number, mm: number, marginMm: number): StrokeParams {
  const sk = skill;
  const rf = 0.6 + 0.8 * rough;
  return {
    spacingPx: Math.max(0.5, 0.08 * mm),
    lenMin: lerp(3, 14, sk) * mm,
    lenMax: lerp(7, 30, sk) * mm,
    maxTurn: (lerp(26, 9, sk) * Math.PI) / 180,
    steer: lerp(0.45, 0.985, Math.pow(sk, 0.7)),
    endErrPx: lerp(0.14, 0.008, sk) * rf * mm,
    endErrRho: 0.5,
    stepPx: lerp(0.22, 0.025, sk) * rf * mm,
    stepProb: lerp(0.55, 0.12, sk),
    bowPx: lerp(0.07, 0.004, sk) * rf * mm,
    wobblePx: lerp(0.3, 0.01, Math.pow(sk, 0.8)) * rf * mm,
    wobbleWavelengthPx: lerp(10, 26, sk) * mm,
    biteProb: 0,
    biteDepthPx: [0, 0],
    jagProb: lerp(0.08, 0, sk),
    jagHeightPx: [0.05 * mm, 0.2 * mm],
    overshootProb: lerp(0.6, 0.2, sk),
    overshootLenPx: [lerp(0.3, 0.1, sk) * mm, lerp(1.4, 0.4, sk) * mm],
    convex: { chamferProb: lerp(0.06, 0, sk), chamferPx: [0.1 * mm, 0.4 * mm], spikeProb: lerp(0.22, 0.03, sk), spikePx: [0.1 * mm, lerp(0.5, 0.25, sk) * mm] },
    concave: {
      slitInProb: 0.04 + 0.76 * Math.pow(1 - sk, 1.3),
      slitOutProb: 0.03 + 0.55 * Math.pow(1 - sk, 1.3),
      slitLenPx: [lerp(1.0, 0.15, sk) * mm, lerp(5.0, 0.5, sk) * mm],
      notchProb: 0,
      notchPx: [0, 0],
      filletProb: lerp(0.08, 0, sk),
      filletPx: [0.2 * mm, 0.6 * mm],
    },
    // references/02 skill table: undercut tears frequent for novices (0.5-1 mm), occasional for
    // intermediates (0.2-0.5 mm), rare for experts
    undercut: { prob: 0.3 * (1 - sk) * (1 - sk), lenPx: [lerp(0.5, 0.2, sk) * mm, lerp(2, 0.5, sk) * mm], fibrePx: lerp(0.12, 0.05, sk) * mm },
    slitWidthPx: lerp(0.06, 0.035, sk) * mm,
    cornerWindowPx: Math.max(2.2 * Math.max(marginMm, 0.2) + 0.6, 1.2) * mm,
    cornerThreshold: (28 * Math.PI) / 180,
    miterProb: lerp(0.8, 1, sk),
    miterLimitPx: (2 * Math.max(marginMm, 0.2) + 1.5) * mm,
    miterArcMaxPx: (1.6 * Math.max(marginMm, 0) + 0.5) * mm,
    miterTipRadiusPx: (Math.max(marginMm, 0) + 0.25) * mm,
    // a knife follows the line closely at every skill: nothing ends up more than ~0.75 mm outside
    // the aimed path (wobble, steps, spikes and undercut nubs all fit well inside that)
    maxOutPx: 0.75 * mm,
  };
}

export function knifeCut(ring: Ring, ctx: ToolContext): StrokeCutResult {
  const mm = ctx.pxPerMm;
  const seed = hashSeed(ctx.seed, 'knife', ring.length);
  const res = strokeCut(ring, { ...knifeParams(ctx.skill, ctx.rough, mm, ctx.marginMm), halfWidthAt: ctx.halfWidthAt }, ctx.rng, seed);
  // double-cut slivers: a second pass of the blade right next to the first one
  const rng = ctx.rng;
  const p = lerp(0.3, 0.015, ctx.skill) * (0.6 + 0.8 * ctx.rough);
  const info = analyze(res.ring, 0.25 * mm);
  const count = Math.floor((info.L / (60 * mm)) * p * 1.5 + rng.float() * p * 2);
  for (let c = 0; c < count; c++) {
    const len = rng.range(3, 12) * mm;
    const steps = Math.max(4, Math.round(len / info.spacing));
    const k0 = Math.floor(rng.float() * info.n);
    const h = rng.range(0.08, 0.3) * mm;
    const pts: Vec2[] = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const k = (k0 + s) % info.n;
      const q = info.pts[k], nn = info.nrm[k];
      const off = h * Math.pow(Math.sin(Math.PI * t), 0.6);
      pts.push([q[0] - nn[0] * off, q[1] - nn[1] * off]);
    }
    res.slits.push({ points: pts, widthPx: 0.03 * mm });
  }
  // ruler slips (beginners): the blade jumps off the ruler and scores a straight line into the
  // piece at a shallow angle, not through the paper -> a faint crease-like groove
  const sk = ctx.skill;
  if (sk < 0.6) {
    const pr = Math.pow(1 - sk / 0.6, 1.5) * (0.6 + 0.8 * ctx.rough);
    // NOTES: about 1 slip per 10-20 straight cuts for a novice (a tree has ~15)
    const slips = Math.floor((info.L / (350 * mm)) * pr + rng.float() * pr * 0.9);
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
    }
  }
  return res;
}
