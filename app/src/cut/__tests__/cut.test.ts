import { describe, expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import { cutPiece } from '..';
import { area, hasSelfIntersections, perimeter, pointInRing, signedArea } from '../../geometry/polygon';
import { circleRing, lookFor, maskFromRings, MM, source, starRing, TOOLS, treeRing, treeSource } from './fixtures';
import type { Vec2 } from '../../model/types';

const SKILLS = [0.05, 0.5, 1];

function disc(rMm: number, marginPadMm = 25) {
  const r = rMm * MM;
  const W = Math.ceil(2 * (r + marginPadMm * MM));
  return { mask: maskFromRings([circleRing(W / 2, W / 2, r)], W, W), W, r };
}

describe('cutPiece', () => {
  it('is deterministic per seed and changes with the seed', () => {
    for (const tool of TOOLS)
      for (const skill of SKILLS) {
        const a = cutPiece(treeSource(40, lookFor(tool, skill)), MM);
        const b = cutPiece(treeSource(40, lookFor(tool, skill)), MM);
        expect(JSON.stringify(a)).toBe(JSON.stringify(b));
        if (tool !== 'laser') {
          const c = cutPiece(treeSource(40, lookFor(tool, skill, { seed: 99 })), MM);
          expect(JSON.stringify(c.rings)).not.toBe(JSON.stringify(a.rings));
        }
      }
  }, 60000);

  it('produces valid, positively oriented, non self-intersecting outlines', () => {
    const problems: string[] = [];
    for (const tool of TOOLS)
      for (const skill of SKILLS)
        for (const seed of [1, 2, 3]) {
          const src = treeSource(45, lookFor(tool, skill, { seed }));
          const cut = cutPiece(src, MM);
          if (!cut.rings.length) {
            problems.push(`${tool}@${skill}#${seed}: no rings`);
            continue;
          }
          const outer = cut.rings.reduce((m, r) => (area(r) > area(m) ? r : m));
          if (signedArea(outer) <= 0) problems.push(`${tool}@${skill}#${seed}: outer ring not positive`);
          for (const r of cut.rings) {
            if (r.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) problems.push(`${tool}@${skill}#${seed}: NaN`);
            if (hasSelfIntersections(r)) problems.push(`${tool}@${skill}#${seed}: self-intersection (${r.length} verts)`);
          }
          for (const s of cut.slits) {
            expect(s.points.length).toBeGreaterThanOrEqual(2);
            expect(s.widthPx).toBeGreaterThan(0);
          }
        }
    expect(problems).toEqual([]);
  }, 120000);

  it('laser follows the margin offset of a disc to within 1 % area', () => {
    const { mask, r } = disc(15);
    const cut = cutPiece(source(mask, lookFor('laser', 1)), MM);
    expect(cut.rings.length).toBe(1);
    const R = r + 0.3 * MM;
    expect(Math.abs(area(cut.rings[0]) / (Math.PI * R * R) - 1)).toBeLessThan(0.01);
  });

  it('pro scissors keep the requested average margin', () => {
    const { mask, r } = disc(20);
    for (const marginMm of [1, 2.5, 5]) {
      const cut = cutPiece(source(mask, lookFor('scissors', 1, { marginMm })), MM);
      const R = r + marginMm * MM;
      // faceted strokes cut slightly inside a circle; allow a few %
      expect(Math.abs(area(cut.rings[0]) / (Math.PI * R * R) - 1)).toBeLessThan(0.05);
    }
  });

  it('a negative margin cuts inside the outline by that much (laser, pro knife and scissors)', () => {
    const { mask, r } = disc(20);
    for (const marginMm of [-1, -2, -4]) {
      const R = r + marginMm * MM;
      const laser = cutPiece(source(mask, lookFor('laser', 1, { marginMm })), MM);
      expect(laser.rings.length).toBe(1);
      expect(Math.abs(area(laser.rings[0]) / (Math.PI * R * R) - 1)).toBeLessThan(0.015);
      for (const tool of ['knife', 'scissors'] as const) {
        const cut = cutPiece(source(mask, lookFor(tool, 1, { marginMm })), MM);
        expect(Math.abs(area(cut.rings[0]) / (Math.PI * R * R) - 1)).toBeLessThan(0.06);
      }
    }
  });

  it('every tool cuts smaller as the margin goes below zero, with valid outlines', () => {
    const { mask, r } = disc(20);
    const subj = Math.PI * r * r;
    const problems: string[] = [];
    for (const tool of TOOLS)
      for (const skill of SKILLS) {
        const outer = (marginMm: number) => {
          const cut = cutPiece(source(mask, lookFor(tool, skill, { marginMm, seed: 5 })), MM);
          for (const ring of cut.rings) if (hasSelfIntersections(ring)) problems.push(`${tool}@${skill} m${marginMm}: self-intersection`);
          return cut.rings.filter((x) => signedArea(x) > 0).reduce((a, x) => a + area(x), 0);
        };
        const a0 = outer(0), a1 = outer(-1.5), a3 = outer(-3);
        if (!(a3 < subj)) problems.push(`${tool}@${skill}: -3 mm not inside the subject (${(a3 / subj).toFixed(3)})`);
        if (!(a3 < a1 && a1 < a0)) problems.push(`${tool}@${skill}: not shrinking (${(a0 / subj).toFixed(3)} ${(a1 / subj).toFixed(3)} ${(a3 / subj).toFixed(3)})`);
      }
    expect(problems).toEqual([]);
  }, 120000);

  it('a margin deeper than the subject is wide leaves nothing to cut, without errors', () => {
    const { mask } = disc(3);
    for (const tool of TOOLS) {
      const cut = cutPiece(source(mask, lookFor(tool, 0.8, { marginMm: -5 })), MM);
      expect(cut.rings.length).toBe(0);
    }
    // clamped at the slider's minimum (-5 mm), finite values only
    const { mask: big, r } = disc(15);
    const deep = cutPiece(source(big, lookFor('laser', 1, { marginMm: -40 })), MM);
    const R = r - 5 * MM;
    expect(Math.abs(area(deep.rings[0]) / (Math.PI * R * R) - 1)).toBeLessThan(0.02);
    const nan = cutPiece(source(big, lookFor('laser', 1, { marginMm: Number.NaN })), MM);
    expect(Math.abs(area(nan.rings[0]) / (Math.PI * r * r) - 1)).toBeLessThan(0.02);
  });

  it('a margin above the maximum is clamped to +12 mm (CUT-032)', () => {
    const { mask, r } = disc(10, 30);
    const wide = cutPiece(source(mask, lookFor('laser', 1, { marginMm: 40 })), MM);
    const R = r + 12 * MM;
    expect(Math.abs(area(wide.rings[0]) / (Math.PI * R * R) - 1)).toBeLessThan(0.02);
  });

  it('kids leave a wider, uneven margin; pros an even one', () => {
    const { mask, W } = disc(20);
    const c = W / 2;
    const spread = (skill: number) => {
      const cut = cutPiece(source(mask, lookFor('scissors', skill, { marginMm: 4 })), MM);
      const ring = cut.rings[0];
      // radial distance of the outline by angle sector
      const sectors = new Array(36).fill(0).map(() => [] as number[]);
      for (const [x, y] of ring) {
        const a = Math.atan2(y - c, x - c) + Math.PI;
        sectors[Math.min(35, Math.floor((a / (2 * Math.PI)) * 36))].push(Math.hypot(x - c, y - c));
      }
      const means = sectors.filter((s) => s.length).map((s) => s.reduce((a, b) => a + b, 0) / s.length);
      const avg = means.reduce((a, b) => a + b, 0) / means.length;
      return Math.sqrt(means.reduce((a, b) => a + (b - avg) * (b - avg), 0) / means.length) / MM;
    };
    const kid = spread(0.05), pro = spread(1);
    expect(kid).toBeGreaterThan(0.6);
    expect(pro).toBeLessThan(0.35);
    expect(kid).toBeGreaterThan(pro * 3);
  });

  it('applies the hole rules', () => {
    // ring (R 25 mm) with a 24 mm hole (radius 12 mm)
    const R = 25 * MM, r = 12 * MM, W = Math.ceil(2 * R + 40 * MM);
    const outer = circleRing(W / 2, W / 2, R);
    const inner = circleRing(W / 2, W / 2, r).reverse();
    const mask = maskFromRings([outer, inner], W, W);
    const holes = (tool: 'knife' | 'scissors' | 'laser', fillHoles: boolean | 'auto', skill = 0.8) =>
      cutPiece(source(mask, lookFor(tool, skill, { fillHoles })), MM).rings.filter((x) => signedArea(x) < 0).length;
    expect(holes('knife', 'auto')).toBe(1);
    expect(holes('laser', 'auto')).toBe(1);
    // scissors v2: a skilled hand cuts the holes it would bother with in 'auto' (24 mm >> D_auto ~4 mm traced x1.3 at .8)
    expect(holes('scissors', 'auto')).toBe(1);
    // ... and below Kindergarten nobody bothers ('auto' cuts no holes at Daycare)
    expect(holes('scissors', 'auto', 0)).toBe(0);
    expect(holes('scissors', false)).toBe(1);
    expect(holes('knife', true)).toBe(0);
    expect(holes('scissors', true)).toBe(0);
  });

  it('merges nearby islands and keeps far ones', () => {
    const W = Math.ceil(120 * MM), H = Math.ceil(60 * MM);
    const r = 10 * MM;
    const near = maskFromRings([circleRing(30 * MM, 30 * MM, r), circleRing(30 * MM + 2 * r + 1.5 * MM, 30 * MM, r)], W, H);
    const far = maskFromRings([circleRing(25 * MM, 30 * MM, r), circleRing(95 * MM, 30 * MM, r)], W, H);
    const outers = (m: typeof near) => cutPiece(source(m, lookFor('scissors', 0.8)), MM).rings.filter((x) => signedArea(x) > 0).length;
    expect(outers(near)).toBe(1);
    expect(outers(far)).toBe(2);
  });

  it('drops tiny specks', () => {
    const W = Math.ceil(80 * MM);
    const mask = maskFromRings([circleRing(W / 2, W / 2, 15 * MM), circleRing(10 * MM, 10 * MM, 0.4 * MM)], W, W);
    const cut = cutPiece(source(mask, lookFor('knife', 1)), MM);
    expect(cut.rings.filter((x) => signedArea(x) > 0).length).toBe(1);
  });

  it('cuts lettering with zero margin (src.marginMm = 0)', () => {
    const W = Math.ceil(60 * MM);
    const star: Vec2[] = starRing(W / 2, W / 2, 22 * MM, 10 * MM);
    const mask = maskFromRings([star], W, W);
    const subj = area(star);
    for (const tool of ['knife', 'laser', 'scissors'] as const) {
      const cut = cutPiece(source(mask, lookFor(tool, 1), { marginMm: 0 }), MM);
      const ratio = area(cut.rings[0]) / subj;
      expect(ratio).toBeGreaterThan(0.95);
      expect(ratio).toBeLessThan(1.06);
    }
    // a clumsy cutter wobbles in and out but stays near the glyph
    const kid = cutPiece(source(mask, lookFor('scissors', 0.05), { marginMm: 0 }), MM);
    const kr = area(kid.rings[0]) / subj;
    expect(kr).toBeGreaterThan(0.85);
    expect(kr).toBeLessThan(1.25);
  });

  it('adds tool specific details', () => {
    const tree = (tool: (typeof TOOLS)[number], skill: number) => cutPiece(treeSource(50, lookFor(tool, skill)), MM);
    // scissors at low skill: snip slits at concave corners
    expect(tree('scissors', 0.1).slits.length).toBeGreaterThan(0);
    // knife: overrun slits at the concave notches
    expect(tree('knife', 0.6).slits.length).toBeGreaterThan(0);
    // folded: straight edges and creases
    const f = tree('folded', 0.5);
    expect(f.creases.length).toBeGreaterThanOrEqual(4);
    expect(f.meta?.foldedEdges).toBe(1);
    // torn: meta for the renderer (white fibrous core)
    const t = tree('torn', 0.5);
    expect(t.meta?.coreWidthMm).toBeGreaterThan(0);
    // burned: char meta
    expect(tree('burned', 0.5).meta?.charWidthMm).toBeGreaterThan(0);
  });

  it('slits run from the edge into the paper', () => {
    const bad: string[] = [];
    let total = 0;
    for (const [tool, skill] of [
      ['scissors', 0.05],
      ['scissors', 0.3],
      ['knife', 0.1],
      ['pinking', 0.2],
      ['deckle', 0.2],
    ] as const)
      for (const seed of [1, 2, 3]) {
        const cut = cutPiece(treeSource(60, lookFor(tool, skill, { seed, marginMm: 3 })), MM);
        const outer = cut.rings.reduce((m, r) => (area(r) > area(m) ? r : m));
        for (const s of cut.slits) {
          total++;
          const tip = s.points[s.points.length - 1];
          // the tip is inside the paper, and the slit starts at (or just outside) the edge
          if (!pointInRing(tip[0], tip[1], outer)) bad.push(`${tool}@${skill}#${seed} tip outside`);
        }
      }
    expect(total).toBeGreaterThan(20);
    // a few may end in a neighbouring notch; nearly all must point into the paper
    expect(bad.length / total).toBeLessThan(0.05);
  });

  it('works at the low resolutions of the AI cut preview', () => {
    for (const ppm of [1.2, 3]) {
      const S = Math.round(60 * ppm), pad = Math.round(S * 0.25), W = S + 2 * pad;
      const mask = maskFromRings([treeRing(S, pad, pad)], W, W);
      for (const tool of TOOLS)
        for (const skill of [0.05, 0.6]) {
          const cut = cutPiece(source(mask, lookFor(tool, skill)), ppm);
          expect(cut.rings.length, `${tool}@${skill} ppm ${ppm}`).toBeGreaterThan(0);
          for (const r of cut.rings) expect(r.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).toBe(true);
          const outer = cut.rings.reduce((m, r) => (area(r) > area(m) ? r : m));
          // the outline still encloses roughly the subject (60 mm tree, ~1/3 of its box)
          expect(area(outer) / (S * S), `${tool}@${skill} ppm ${ppm}`).toBeGreaterThan(0.25);
        }
    }
  }, 60000);

  it('is no long work at the low resolutions of the AI cut preview', async () => {
    // (the rounds of its loops for each place of the picture, not milliseconds: util/__tests__/workOf.ts; 30 to 121 when written)
    await counted(() => import('..'), (m, workOf) => {
      for (const ppm of [1.2, 3]) {
        const S = Math.round(60 * ppm), pad = Math.round(S * 0.25), W = S + 2 * pad, mask = maskFromRings([treeRing(S, pad, pad)], W, W);
        for (const tool of TOOLS)
          for (const skill of [0.05, 0.6]) {
            const src = source(mask, lookFor(tool, skill)), work = workOf(() => m.cutPiece(src, ppm));
            expect(work / (W * W), `${tool}@${skill} ppm ${ppm}`).toBeLessThan(240);
          }
      }
    });
  }, 60000);

  it('pinking teeth have a ~4-5 mm period', () => {
    const { mask } = disc(20);
    const cut = cutPiece(source(mask, lookFor('pinking', 1)), MM);
    const ring = cut.rings[0];
    // count local maxima of radial distance
    let cx = 0, cy = 0;
    for (const p of ring) {
      cx += p[0];
      cy += p[1];
    }
    cx /= ring.length;
    cy /= ring.length;
    const rad = ring.map((p) => Math.hypot(p[0] - cx, p[1] - cy));
    const n = rad.length;
    // smooth a little, then count peaks with hysteresis 0.3 mm
    let peaks = 0, rising = true, ext = rad[0];
    for (let i = 1; i < n * 1.02; i++) {
      const v = rad[i % n];
      if (rising) {
        if (v > ext) ext = v;
        else if (ext - v > 0.3 * MM) {
          peaks++;
          rising = false;
          ext = v;
        }
      } else if (v < ext) ext = v;
      else if (v - ext > 0.3 * MM) {
        rising = true;
        ext = v;
      }
    }
    // period along the baseline (the zig-zag itself is longer than the line it follows)
    const meanR = rad.reduce((a, b) => a + b, 0) / n;
    const period = (2 * Math.PI * meanR) / MM / peaks;
    expect(perimeter(ring) / MM / peaks).toBeGreaterThan(period);
    expect(period).toBeGreaterThan(3.6);
    expect(period).toBeLessThan(6);
  });
});
