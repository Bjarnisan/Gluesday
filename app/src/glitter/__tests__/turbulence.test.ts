/**
 * The turbulent blow (owner request, 19 Dec 2026: more turbulence so the glitter is not blown in a straight line and gets
 * everywhere). sim/turbulence.ts and its use in sim/blow.ts; docs/GLITTER.md 1.5.
 *
 * What is pinned: turbulence 0 is the old straight blow byte for byte (the golden hashes in blowDirection.test.ts run with
 * turbulence: 0); the default breath really scatters (sideways spread several times wider, flakes leave by other edges too)
 * but still clears most of the glitter; every blow is deterministic and slice-independent; no flake is ever lost or invented,
 * in any of the eight directions.
 */
import { describe, expect, it } from 'vitest';
import { cloneDeposit, COUNT_MASK, COUNT_SHIFT, encodeDeposit, type Deposit } from '../deposit/format';
import { BLOW_DIRS, BlowJob, type Strength } from '../sim/blow';
import { blowNow } from '../sim/run';
import { DEFAULT_TURBULENCE, EDDY_MM, eddy, turbulenceOf, turbulentFlight } from '../sim/turbulence';
import { bareField, depositCounts, fx, pourAlong, sameBytes } from './simHelpers';

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);

/** A strip of loose gold glitter poured on a bare A6 card. */
function strip(seed = 3) {
  const f = bareField();
  return { f, deposit: pourAlong(f, seed, [[52, 100], [52, 130]], { amount: 3, stream: 8 }).deposit };
}

function blowWith(turbulence: number | undefined, seed: number, opts: { strength?: Strength; skill?: number; dirDeg?: number } = {}) {
  const { f, deposit } = strip(3);
  return blowNow(cloneDeposit(deposit), f, { seed, strength: opts.strength ?? 'normal', effects: fx(opts.skill ?? 0.5), turbulence, dirDeg: opts.dirDeg });
}

/** Standard deviation (mm) of the loose flakes along x, and how many there are. */
function spreadX(d: Deposit): { sx: number; n: number } {
  let n = 0;
  let s = 0;
  let ss = 0;
  for (const l of d.lattices) {
    for (let j = 0; j < l.h; j++) {
      for (let i = 0; i < l.w; i++) {
        const c = (l.data[j * l.w + i] & COUNT_MASK) >> COUNT_SHIFT;
        if (!c) continue;
        const x = (i + 0.5) * l.pitchMm;
        n += c;
        s += c * x;
        ss += c * x * x;
      }
    }
  }
  return n ? { sx: Math.sqrt(Math.max(0, ss / n - (s / n) ** 2)), n } : { sx: 0, n: 0 };
}

describe('the eddy field', () => {
  it('is deterministic, always within -1..1, and different for another station or field', () => {
    for (let k = 0; k < 200; k++) {
      const x = (k * 7.31) % 105;
      const y = (k * 3.77) % 148;
      const a = eddy(5, x, y, 2, 0);
      expect(a).toBe(eddy(5, x, y, 2, 0));
      expect(Math.abs(a)).toBeLessThanOrEqual(1);
    }
    let sameStation = 0;
    let sameField = 0;
    for (let k = 0; k < 50; k++) {
      if (eddy(5, 10 + k, 20, 2, 0) === eddy(5, 10 + k, 20, 3, 0)) sameStation++;
      if (eddy(5, 10 + k, 20, 2, 0) === eddy(5, 10 + k, 20, 2, 1)) sameField++;
    }
    expect(sameStation).toBeLessThan(3);
    expect(sameField).toBeLessThan(3);
  });

  it('is smooth: a small step changes it a little, and flakes a few mm apart feel nearly the same push', () => {
    let worst = 0;
    for (let k = 0; k < 400; k++) {
      const x = (k * 5.13) % 100;
      const y = (k * 2.91) % 140;
      worst = Math.max(worst, Math.abs(eddy(9, x, y, 1, 0) - eddy(9, x + 0.5, y, 1, 0)));
    }
    expect(worst).toBeLessThan(0.15); // 0.5 mm is 1/32 of an eddy
    // and it does vary over an eddy's size (it is not a constant)
    const vals = Array.from({ length: 40 }, (_, k) => eddy(9, k * (EDDY_MM / 4), 30, 1, 0));
    expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(0.5);
  });
});

describe('turbulentFlight', () => {
  const dirs: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [Math.SQRT1_2, -Math.SQRT1_2]];

  it('at turbulence 0 the heading is kept and the hop is the plain one', () => {
    for (const [ux, uy] of dirs) {
      const f = turbulentFlight(1, 30, 40, 3, 12345, ux, uy, 0);
      expect(f.ux).toBeCloseTo(ux, 12);
      expect(f.uy).toBeCloseTo(uy, 12);
      expect(f.len).toBeCloseTo(1, 12);
    }
  });

  it('always gives a unit heading and a hop of at least a quarter, whatever the numbers', () => {
    for (let k = 0; k < 500; k++) {
      const [ux, uy] = dirs[k % dirs.length];
      const f = turbulentFlight(k, (k * 3.1) % 105, (k * 1.7) % 148, k % 24, (k * 2654435761) >>> 0, ux, uy, (k % 11) / 10);
      expect(Math.hypot(f.ux, f.uy)).toBeCloseTo(1, 9);
      expect(f.len).toBeGreaterThanOrEqual(0.25);
      expect(Number.isFinite(f.len)).toBe(true);
    }
    expect(turbulentFlight(1, 1, 1, 1, 1, 0, -1, NaN).len).toBeGreaterThanOrEqual(0.25);
  });

  it('at the default the headings fan out (not a straight line) yet every flake still goes the wind\'s way and the wind wins on average', () => {
    const dots: number[] = [];
    for (let k = 0; k < 2000; k++) {
      const f = turbulentFlight(7, (k * 4.7) % 105, (k * 2.3) % 148, k % 12, (Math.imul(k + 1, 2654435761) >>> 0), 0, -1, DEFAULT_TURBULENCE);
      dots.push(-f.uy); // along the wind (up the card)
    }
    const fwd = dots.filter((d) => d > 0).length / dots.length;
    const spreadDots = Math.max(...dots) - Math.min(...dots);
    expect(fwd).toBe(1); // the along-wind push never drops to nothing at the default, so no flake is blown back
    expect(spreadDots).toBeGreaterThan(0.5); // ...but the headings are far from one straight line
    expect(mean(dots)).toBeGreaterThan(0.7); // the wind still wins on average
  });

  it('turbulenceOf: missing = the default, NaN = 0, clamped to 0..1', () => {
    expect(turbulenceOf({})).toBe(DEFAULT_TURBULENCE);
    expect(turbulenceOf({ turbulence: 0 })).toBe(0);
    expect(turbulenceOf({ turbulence: 5 })).toBe(1);
    expect(turbulenceOf({ turbulence: -2 })).toBe(0);
    expect(turbulenceOf({ turbulence: NaN })).toBe(0);
  });
});

// heavy sims: the default 5 s timeout flakes when the whole suite runs in parallel (seen 20 Dec)
describe('the blow with turbulence', { timeout: 40000 }, () => {
  const seeds = [1, 2, 3, 4, 5, 6];

  it('scatters: the loose glitter ends up much wider than the straight blow leaves it, and it grows with the turbulence', () => {
    const sx = (t: number) => mean(seeds.map((s) => spreadX(blowWith(t, s).deposit).sx));
    const s0 = sx(0);
    const s35 = sx(0.35);
    const s70 = sx(DEFAULT_TURBULENCE);
    const s100 = sx(1);
    expect(s0).toBeLessThan(8); // the old blow leaves a narrow streak
    expect(s70).toBeGreaterThan(2.5 * s0);
    expect(s35).toBeGreaterThan(1.5 * s0);
    expect(s35).toBeLessThan(s70);
    expect(s70).toBeLessThan(s100 + 1e-9);
  });

  it('still clears most of the glitter (the blow keeps its job), but leaves more behind than the straight blow', () => {
    const kept = (t: number) => mean(seeds.map((s) => {
      const b = blowWith(t, s);
      return spreadX(b.deposit).n / Math.max(1, b.stats.looseAtStart);
    }));
    const straight = kept(0);
    const rough = kept(DEFAULT_TURBULENCE);
    expect(straight).toBeLessThan(0.2);
    expect(rough).toBeGreaterThan(straight);
    expect(rough).toBeLessThan(0.6);
  });

  it('flakes leave by the other edges too (not only the top) when the breath is rough, and only by the top when it is straight', () => {
    const share = (t: number) => mean(seeds.map((s) => {
      const ex = blowWith(t, s, { strength: 'hard' }).stats.exits;
      const all = ex.top + ex.left + ex.right + ex.bottom;
      return (ex.left + ex.right + ex.bottom) / Math.max(1, all);
    }));
    expect(share(0)).toBe(0);
    expect(share(1)).toBeGreaterThan(0.02);
    expect(share(1)).toBeGreaterThan(share(DEFAULT_TURBULENCE) - 1e-9);
  });

  it('the scatter depends on the strength of the breath: a harder blow throws flakes further sideways than a gentle one (never a straight line)', () => {
    const sx = (st: 'gentle' | 'normal' | 'hard') => mean(seeds.map((s) => spreadX(blowWith(DEFAULT_TURBULENCE, s, { strength: st }).deposit).sx));
    const straight = mean(seeds.map((s) => spreadX(blowWith(0, s, { strength: 'normal' }).deposit).sx));
    const g = sx('gentle');
    const n = sx('normal');
    expect(n).toBeGreaterThan(g);
    expect(n).toBeGreaterThan(2 * straight);
  });

  it('every blow is deterministic, and a run cut into slices of any size gives the same bytes', () => {
    const { f, deposit } = strip(3);
    const params = { seed: 11, strength: 'normal' as const, effects: fx(0.5), dirDeg: 0 };
    const whole = encodeDeposit(blowNow(cloneDeposit(deposit), f, params).deposit);
    expect(sameBytes(whole, encodeDeposit(blowNow(cloneDeposit(deposit), f, params).deposit))).toBe(true);
    for (const slice of [1, 7, 200]) {
      const job = new BlowJob(cloneDeposit(deposit), f, params);
      let guard = 0;
      while (!job.step(slice) && guard++ < 1_000_000);
      expect(sameBytes(whole, encodeDeposit(job.deposit)), `slice ${slice}`).toBe(true);
    }
    // another seed gives another scattering
    expect(sameBytes(whole, encodeDeposit(blowNow(cloneDeposit(deposit), f, { ...params, seed: 12 }).deposit))).toBe(false);
  });

  it('no flake is lost or invented in any of the eight directions, at every roughness and strength', () => {
    const { f, deposit } = strip(3);
    const c0 = depositCounts(deposit);
    let runs = 0;
    for (const dirDeg of BLOW_DIRS) {
      for (const turbulence of [0.35, DEFAULT_TURBULENCE, 1]) {
        for (const strength of ['gentle', 'normal', 'hard'] as const) {
          const b = blowNow(cloneDeposit(deposit), f, { seed: 40 + runs, strength, effects: fx(0.5), turbulence, dirDeg });
          const c1 = depositCounts(b.deposit);
          const s = b.stats;
          expect(c1.loose + s.stuck + s.windward + s.lee + s.offCard + s.dropped, `dir ${dirDeg} turbulence ${turbulence} ${strength}`).toBe(c0.loose + s.loosened + s.stripped);
          runs++;
        }
      }
    }
    expect(runs).toBe(72);
  });

  it('a hop that curls back into the slot it left does not erase the flake (the count is read again, not written back stale)', () => {
    // very rough, hard breath on a small heap: many short hops, some landing back where they started
    const f = bareField();
    for (let seed = 1; seed <= 30; seed++) {
      const p = pourAlong(f, seed, [[50, 70], [52, 72]], { amount: 4, stream: 3, size: 'chunky' });
      const c0 = depositCounts(p.deposit);
      const b = blowNow(cloneDeposit(p.deposit), f, { seed: 100 + seed, strength: 'gentle', effects: fx(0.5), turbulence: 1 });
      const c1 = depositCounts(b.deposit);
      const s = b.stats;
      expect(c1.loose + s.stuck + s.windward + s.lee + s.offCard + s.dropped, `seed ${seed}`).toBe(c0.loose + s.loosened + s.stripped);
    }
  });
});
