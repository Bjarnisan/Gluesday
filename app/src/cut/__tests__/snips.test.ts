import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../model/types';
import { getPaperType } from '../../model/papers';
import { hasSelfIntersections, signedArea, type Ring } from '../../geometry/polygon';
import { Rng } from '../../util/random';
import { hash32, hashU01, LEVELS, ladderToResearch, beyondHumanScale, beyondPhysicsScale } from '../scale';
import { lateralSeries, snipParams, type SnipParams } from '../snips';
import { planFromRings, scissorsCutPlan, type PlanFromRingsOptions } from '../scissors';
import type { ToolContext } from '../context';
import type { CutResult } from '../../build/types';
import { circleRing, lookFor, MM, starRing, treeRing } from './fixtures';

const paramsAt = (s: number, rough = 0.5): SnipParams =>
  snipParams({ ladder: s, r: ladderToResearch(s), human: beyondHumanScale(s), physics: beyondPhysicsScale(s), rough, paper: 'printer', thicknessMm: 0.1 });

/** Pooled RMS and autocorrelation half-length (mm) of zero-mean series sampled every `step` mm. */
function stats(series: Float64Array[], step: number): { rms: number; half: number } {
  let s0 = 0, n0 = 0;
  for (const x of series) for (let i = 0; i < x.length; i++) {
    s0 += x[i] * x[i];
    n0++;
  }
  const var0 = s0 / n0;
  let prev = 1;
  for (let lag = 1; lag < 2000; lag++) {
    let s = 0, n = 0;
    for (const x of series) for (let i = 0; i + lag < x.length; i++) {
      s += x[i] * x[i + lag];
      n++;
    }
    const acf = s / n / var0;
    if (acf < 0.5) return { rms: Math.sqrt(var0), half: (lag - 1 + (prev - 0.5) / (prev - acf)) * step };
    prev = acf;
  }
  return { rms: Math.sqrt(var0), half: Infinity };
}

describe('G9 lateral process: stationary RMS and correlation length at every level', () => {
  const SEEDS = 24;
  const run = (p: SnipParams, regrips: boolean) => {
    const xs: Float64Array[] = [], tot: Float64Array[] = [];
    let step = 0.25;
    for (let k = 0; k < SEEDS; k++) {
      const seed = hash32(911, k);
      const rg: number[] = [];
      if (regrips) for (let a = p.G * (0.7 + 0.6 * hashU01(seed, 1)), i = 2; a < 1000; a += p.G * (0.7 + 0.6 * hashU01(seed, i++))) rg.push(a);
      const ls = lateralSeries({ lengthMm: 1000, seed, sigmaE: p.sigmaE, ell: p.ell, sigmaW: p.sigmaW, lambdaW: 1.5 + 3.5 * hashU01(seed, 0x77), sigmaR: regrips ? p.sigmaR : 0, meanGapMm: p.G, regrips: rg, closed: false });
      step = ls.step;
      xs.push(ls.x);
      tot.push(ls.x.map((v, i) => v + ls.w[i]));
    }
    return { x: stats(xs, step), total: stats(tot, step) };
  };

  for (const s of LEVELS) {
    it(`level ${s}: events off`, () => {
      const p = paramsAt(s);
      const m = run(p, false);
      const want = Math.sqrt(p.sigmaE * p.sigmaE + p.sigmaW * p.sigmaW);
      expect(m.total.rms / want).toBeGreaterThan(0.9);
      expect(m.total.rms / want).toBeLessThan(1.1);
      // the drift's correlation half-length (the wobble is a separate, short-wavelength term)
      expect(m.x.half / (0.693 * p.ell)).toBeGreaterThan(0.8);
      expect(m.x.half / (0.693 * p.ell)).toBeLessThan(1.2);
    });
    it(`level ${s}: regrip jumps keep the drift RMS at sigma_e`, () => {
      const p = paramsAt(s);
      const m = run(p, true);
      expect(m.x.rms / p.sigmaE).toBeGreaterThan(0.9);
      expect(m.x.rms / p.sigmaE).toBeLessThan(1.1);
    });
  }

  it('God-like: no lateral error at all', () => {
    const p = paramsAt(1);
    expect(p.sigmaE).toBe(0);
    expect(p.sigmaW).toBe(0);
    expect(p.sigmaR).toBe(0);
    const ls = lateralSeries({ lengthMm: 200, seed: 3, sigmaE: p.sigmaE, ell: p.ell, sigmaW: p.sigmaW, lambdaW: 3, sigmaR: p.sigmaR, meanGapMm: p.G, regrips: [50, 100], closed: true });
    expect(ls.x.every((v) => v === 0) && ls.w.every((v) => v === 0)).toBe(true);
  });

  it('closed loops close without a step', () => {
    const p = paramsAt(0);
    for (let k = 0; k < 6; k++) {
      const ls = lateralSeries({ lengthMm: 137.3, seed: 40 + k, sigmaE: p.sigmaE, ell: p.ell, sigmaW: p.sigmaW, lambdaW: 2.5, sigmaR: p.sigmaR, meanGapMm: p.G, regrips: [30, 61, 90], closed: true, startArcMm: 12 });
      const n = ls.n;
      expect(Math.abs(ls.x[n] - ls.x[0])).toBeLessThan(1e-9);
      expect(Math.abs(ls.w[n] - ls.w[0])).toBeLessThan(0.02);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Ring executor on hand-built plans
// ---------------------------------------------------------------------------------------------------------------

function ctxFor(ladder: number, seed = 7, paper = 'printer', rough = 0.5): ToolContext {
  const look = lookFor('scissors', ladder);
  look.paper.type = paper as typeof look.paper.type;
  return { pxPerMm: MM, skill: ladderToResearch(ladder), ladder, human: beyondHumanScale(ladder), physics: beyondPhysicsScale(ladder), rough, marginMm: 0, seed, rng: new Rng(seed), paper: getPaperType(paper as typeof look.paper.type), look, debug: { events: [] } };
}

function cutRings(rings: Vec2[][], ladder: number, seed = 7, o: Partial<PlanFromRingsOptions> = {}, paper = 'printer'): { cut: CutResult; ctx: ToolContext; plan: ReturnType<typeof planFromRings> } {
  const plan = planFromRings(rings, { pxPerMm: MM, ladder, marginMm: 2, ...o });
  const ctx = ctxFor(ladder, seed, paper);
  return { cut: scissorsCutPlan(plan, ctx), ctx, plan };
}

/** Signed distance (mm, + toward the waste) of every cut vertex to the nearest plan ring segment. */
function devMm(cut: readonly Ring[], plan: readonly Ring[]): number[] {
  const out: number[] = [];
  for (const r of cut)
    for (const q of r) {
      let bd = Infinity, bs = 0;
      for (const pr of plan) {
        const m = pr.length;
        for (let j = 0; j < m; j++) {
          const a = pr[j], b = pr[(j + 1) % m];
          const sx = b[0] - a[0], sy = b[1] - a[1];
          const l2 = sx * sx + sy * sy || 1;
          const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * sx + (q[1] - a[1]) * sy) / l2));
          const px = a[0] + sx * t, py = a[1] + sy * t;
          const d = Math.hypot(q[0] - px, q[1] - py);
          if (d < bd) {
            bd = d;
            const l = Math.sqrt(l2);
            bs = Math.sign((q[0] - px) * (sy / l) + (q[1] - py) * (-sx / l)) || 1;
          }
        }
      }
      out.push((bs * bd) / MM);
    }
  return out;
}

const MISTAKES = ['chop', 'round', 'tornTag', 'overcut', 'undershoot', 'hangnail', 'notch', 'chew', 'overshoot', 'accidental', 'gross', 'lip', 'lurch', 'tornStretch'];
const mistakes = (meta: Record<string, number> | undefined): number => MISTAKES.reduce((s, k) => s + (meta?.['ev.' + k] ?? 0), 0);
const disc = (rMm: number): Vec2[] => circleRing(60 * MM, 60 * MM, rMm * MM, 720);
const star = (): Vec2[] => starRing(60 * MM, 60 * MM, 40 * MM, 17 * MM);
const tree = (): Vec2[] => treeRing(80 * MM, 10 * MM, 10 * MM);

describe('scissors executor', () => {
  it('is deterministic', () => {
    const a = cutRings([star()], 0.1, 11).cut;
    const b = cutRings([star()], 0.1, 11).cut;
    expect(JSON.stringify(a.rings)).toBe(JSON.stringify(b.rings));
    expect(JSON.stringify(a.slits)).toBe(JSON.stringify(b.slits));
    expect(a.meta).toEqual(b.meta);
  });

  it('gives valid rings at every level', () => {
    for (const s of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1])
      for (const shape of [disc(20), star(), tree()]) {
        const { cut } = cutRings([shape], s, 3);
        expect(cut.rings.length).toBe(1);
        const r = cut.rings[0];
        expect(r.length).toBeGreaterThan(3);
        expect(signedArea(r)).toBeGreaterThan(0);
        expect(hasSelfIntersections(r)).toBe(false);
        for (const sl of cut.slits) for (const q of sl.points) expect(Number.isFinite(q[0]) && Number.isFinite(q[1])).toBe(true);
      }
  });

  it('God-like: no mistakes, no jitter, on the plan line away from chords', () => {
    for (const shape of [disc(20), star(), tree()]) {
      const { cut, plan } = cutRings([shape], 1, 5);
      expect(mistakes(cut.meta)).toBe(0);
      expect(cut.meta?.['ev.jog']).toBe(0);
      expect(cut.slits.length).toBe(0);
      expect(cut.flaps.length).toBe(0);
      const d = devMm(cut.rings, plan.rings.map((R) => R.pts)).map(Math.abs).sort((x, y) => x - y);
      expect(d[Math.floor(d.length * 0.5)]).toBeLessThan(0.02);
    }
    const { cut, plan } = cutRings([disc(20)], 1, 5);
    const d = devMm(cut.rings, plan.rings.map((R) => R.pts)).map(Math.abs);
    expect(Math.max(...d)).toBeLessThan(0.05);
  });

  it('Master: a measured hand trace, close to the plan, almost no mistakes', () => {
    let n = 0, sum = 0, mist = 0, per = 0;
    const all: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const { cut, plan } = cutRings([disc(30)], 0.75, seed);
      const d = devMm(cut.rings, plan.rings.map((R) => R.pts)).map(Math.abs);
      for (const v of d) all.push(v);
      sum += d.reduce((a, b) => a + b, 0);
      n += d.length;
      mist += mistakes(cut.meta);
      per += plan.perimeterMm;
    }
    all.sort((a, b) => a - b);
    expect(sum / n).toBeLessThan(0.1);
    expect(sum / n).toBeGreaterThan(0.015); // not a machine offset
    expect(all[Math.floor(all.length * 0.95)]).toBeLessThan(0.25);
    expect((mist / per) * 100).toBeLessThanOrEqual(0.2);
  });

  it('Daycare: big, slow wander, snips and restarts, accidental snips', () => {
    let devSum = 0, n = 0, snips = 0, per = 0, acc = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { cut, plan } = cutRings([tree()], 0, seed);
      const d = devMm(cut.rings, plan.rings.map((R) => R.pts));
      devSum += d.reduce((a, b) => a + b * b, 0);
      n += d.length;
      snips += cut.meta?.['ev.snips'] ?? 0;
      acc += cut.meta?.['ev.accidental'] ?? 0;
      per += plan.perimeterMm;
    }
    const rms = Math.sqrt(devSum / n);
    expect(rms).toBeGreaterThan(0.5);
    expect(rms).toBeLessThan(3);
    expect((snips / per) * 100).toBeGreaterThan(8);
    expect(acc).toBeGreaterThan(0);
  });

  it('blade dullness: Daycare chews and lips on printer paper, none at God-like', () => {
    let chews = 0, lips = 0, per = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { cut, plan } = cutRings([disc(40)], 0, seed);
      chews += cut.meta?.['ev.chew'] ?? 0;
      lips += cut.meta?.['ev.lip'] ?? 0;
      per += plan.perimeterMm;
    }
    expect((chews / per) * 100).toBeGreaterThanOrEqual(1);
    expect((lips / per) * 300).toBeGreaterThanOrEqual(1);
    let mChews = 0, mPer = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { cut, plan } = cutRings([disc(40)], 0.75, seed);
      mChews += cut.meta?.['ev.chew'] ?? 0;
      mPer += plan.perimeterMm;
    }
    expect((mChews / mPer) * 100).toBeLessThanOrEqual(0.05);
  });

  it('reports events to the debug sink and meta', () => {
    const { cut, ctx } = cutRings([tree()], 0.1, 2);
    expect(ctx.debug!.events.length).toBeGreaterThan(0);
    expect(cut.meta?.ladder).toBeCloseTo(0.1);
    expect(cut.meta?.['ev.snips']).toBeGreaterThan(0);
    expect(cut.meta?.['ev.restart']).toBeGreaterThan(0);
  });

  it('keeps lettering-size strokes: events and drift capped by the stroke', () => {
    // a 2 mm bar at m 0, small work
    const bar: Vec2[] = [[20 * MM, 20 * MM], [60 * MM, 20 * MM], [60 * MM, 22 * MM], [20 * MM, 22 * MM]];
    for (const s of [0, 0.25, 0.5]) {
      const { cut, plan } = cutRings([bar], s, 4, { marginMm: 0, smallWork: true, featureMm: 2, designed: true });
      expect(cut.rings.length).toBe(1);
      const d = devMm(cut.rings, plan.rings.map((R) => R.pts));
      // never more than .4 x stroke into the paper
      expect(Math.min(...d)).toBeGreaterThan(-0.8 - 1e-6);
      for (const sl of cut.slits) {
        const p0 = sl.points[0], p1 = sl.points[sl.points.length - 1];
        expect(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / MM).toBeLessThanOrEqual(0.8 + 1e-6);
      }
    }
  });
});
