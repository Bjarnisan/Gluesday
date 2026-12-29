import { asResearch } from '../../model/skill';
import { describe, expect, it } from 'vitest';
import goldenJson from './regionGolden.json';
import { regionParams } from '../region';
import { ArcDrift, grossPool, knifeAutoHoleMm, legacyToolRegionParams, legacyWander, toolRegionParams, toolSkill, type NonScissorsTool } from '../toolRegion';
import { minFeatureMm } from '../scale';
import { circleRing, MM } from './fixtures';

/**
 * Golden snapshot of the pre-v2 regionParams for every non-scissors tool:
 * tools x 9 skills x roughness {0, 1} x margins {-2, 0, .4, 1, 2.5, 5} x fillHoles x featureMm {inf, 1.5, 4}.
 * legacyToolRegionParams must reproduce it exactly (the verbatim move). toolRegionParams = legacy + the
 * documented deltas (toolRegion.ts header), each checked here by its own rule; every other field is unchanged.
 */
interface Golden {
  tools: NonScissorsTool[];
  skills: number[];
  roughness: number[];
  margins: number[];
  fillHoles: (boolean | 'auto')[];
  featureMm: string[];
  keys: string[];
  rows: (number | string | null)[][];
}
const golden = goldenJson as unknown as Golden;
const feat = golden.featureMm.map(Number);

function decode(v: number | string | null): number | undefined {
  if (v === null) return undefined;
  return typeof v === 'string' ? Number(v) : v;
}
const same = (got: number | undefined, want: number | undefined) =>
  want === undefined ? got === undefined || got === 0 : got !== undefined && (got === want || Math.abs(got - want) <= 1e-12 * Math.max(1, Math.abs(want)));

interface Case {
  tool: NonScissorsTool;
  s: number;
  ro: number;
  m: number;
  fh: boolean | 'auto';
  fm: number;
  want: Record<string, number | undefined>;
}
function* cases(): Generator<Case> {
  let i = 0;
  for (const tool of golden.tools)
    for (const s of golden.skills)
      for (const ro of golden.roughness)
        for (const m of golden.margins)
          for (const fh of golden.fillHoles)
            for (const fm of feat) {
              const row = golden.rows[i++];
              const want: Record<string, number | undefined> = {};
              golden.keys.forEach((k, j) => (want[k] = decode(row[j])));
              yield { tool, s, ro, m, fh, fm, want };
            }
}

/** The documented, intended deltas of toolRegionParams vs the golden (physics 1: a real hand). */
function expected(c: Case): Record<string, number | undefined> {
  const w = { ...c.want };
  w.unevenMm = 0;
  w.unevenBias = 0;
  if (c.tool === 'knife' && c.fh === 'auto') {
    const d = knifeAutoHoleMm(asResearch(c.s));
    w.keepHoleRadiusMm = Number.isFinite(d) ? d / 2 : Infinity;
  }
  if (c.tool === 'laser') {
    w.closeMm = 0.05;
    if (c.fh === 'auto') w.keepHoleRadiusMm = minFeatureMm('laser', asResearch(c.s)).holeMm / 2;
  }
  return w;
}

function compare(fn: (c: Case) => object, want: (c: Case) => Record<string, number | undefined>): string[] {
  const bad: string[] = [];
  for (const c of cases()) {
    const p = fn(c) as Record<string, number | undefined>;
    const w = want(c);
    for (const k of golden.keys)
      if (!same(p[k], w[k]) && bad.length < 20) bad.push(`${c.tool} s${c.s} ro${c.ro} m${c.m} fill${c.fh} f${c.fm} ${k}: ${p[k]} != ${w[k]}`);
  }
  return bad;
}

describe('toolRegionParams (golden)', () => {
  it('has the full grid', () => {
    expect(golden.rows.length).toBe(golden.tools.length * golden.skills.length * golden.roughness.length * golden.margins.length * golden.fillHoles.length * feat.length);
  });
  it('legacyToolRegionParams reproduces the pre-v2 parameters exactly (verbatim move)', () => {
    expect(compare((c) => legacyToolRegionParams(c.tool, asResearch(c.s), c.ro, c.m, c.fh, c.fm), (c) => c.want)).toEqual([]);
  });
  it('legacyWander keeps the pre-v2 margin wander amounts for the tools to drift with', () => {
    const bad: string[] = [];
    for (const c of cases()) {
      if (c.fh !== 'auto') continue;
      const w = legacyWander(c.tool, asResearch(c.s), c.ro, c.m, c.fm);
      if (!same(w.unevenMm, c.want.unevenMm) || !same(w.unevenWavelengthMm, c.want.unevenWavelengthMm) || !same(w.unevenBias || undefined, c.want.unevenBias || undefined)) bad.push(`${c.tool} s${c.s} m${c.m}`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });
  it('toolRegionParams = golden plus only the documented deltas', () => {
    expect(compare((c) => toolRegionParams(c.tool, asResearch(c.s), c.ro, c.m, c.fh, c.fm), expected)).toEqual([]);
  });
  it('region.ts gives the non-scissors tools toolRegionParams (or, until it delegates, exactly the legacy values)', () => {
    // region.ts is owned by the scissors-plan role, which switches it to toolRegionParams; before that it must still
    // reproduce the legacy parameters exactly (no silent third variant)
    const delegated = regionParams('knife', asResearch(0), 0, 1, 'auto').unevenMm === 0;
    const want = delegated ? (c: Case) => toolRegionParams(c.tool, asResearch(c.s), c.ro, c.m, c.fh, c.fm) as unknown as Record<string, number | undefined> : (c: Case) => c.want;
    expect(compare((c) => regionParams(c.tool, asResearch(c.s), c.ro, c.m, c.fh, c.fm), want)).toEqual([]);
  });
});

describe('knife auto holes (amendment f)', () => {
  it('no holes below Kindergarten, a 10 mm floor at Kindergarten, 4 mm at .375, contract holeMm above', () => {
    expect(knifeAutoHoleMm(asResearch(0), 0, 1)).toBe(Infinity);
    expect(knifeAutoHoleMm(asResearch(0.125), 0.125, 1)).toBe(Infinity);
    expect(knifeAutoHoleMm(asResearch(0.25), 0.25, 1)).toBeCloseTo(10, 6);
    expect(knifeAutoHoleMm(asResearch(0.5), 0.375, 1)).toBeCloseTo(4, 6);
    expect(knifeAutoHoleMm(asResearch(0.75), 0.5, 1)).toBeCloseTo(minFeatureMm('knife', asResearch(0.75)).holeMm, 6);
    expect(knifeAutoHoleMm(asResearch(1), 1, 0.75)).toBeCloseTo(0.8 * 0.75, 6);
  });
});

describe('shared hand model', () => {
  it('toolSkill falls back to a real hand at r', () => {
    expect(toolSkill({ skill: asResearch(0.75) })).toMatchObject({ r: 0.75, h: 1, ps: 1 });
    const g = toolSkill({ skill: asResearch(1), ladder: 1, human: 0, physics: 0.75 });
    expect(g).toMatchObject({ s: 1, h: 0, ps: 0.75 });
  });

  it('ArcDrift: stationary sd and correlation length (OU), loop closed, deterministic', () => {
    for (const [sigma, ell] of [[1, 8], [0.2, 6], [0.07, 20]] as const) {
      const L = 4000;
      const d = new ArcDrift(1234, L, sigma, ell, 0.25);
      const xs: number[] = [];
      for (let a = 0; a < L; a += 0.25) xs.push(d.at(a));
      const n = xs.length;
      const mean = xs.reduce((s, v) => s + v, 0) / n;
      const sd = Math.sqrt(xs.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
      expect(sd / sigma).toBeGreaterThan(0.85);
      expect(sd / sigma).toBeLessThan(1.15);
      // acf half-length = ell ln 2 = .69 ell
      let half = 0;
      for (let lag = 1; lag < n / 4; lag++) {
        let c = 0;
        for (let i = 0; i + lag < n; i++) c += (xs[i] - mean) * (xs[i + lag] - mean);
        c /= (n - lag) * sd * sd;
        if (c < 0.5) {
          half = lag * 0.25;
          break;
        }
      }
      expect(half / (0.69 * ell)).toBeGreaterThan(0.75);
      expect(half / (0.69 * ell)).toBeLessThan(1.25);
      expect(Math.abs(d.at(0) - d.at(L))).toBeLessThan(1e-9);
      expect(new ArcDrift(1234, L, sigma, ell, 0.25).at(123.4)).toBe(d.at(123.4));
    }
  });

  it('grossPool: rate follows the contract, none at God-like, positions differ by seed', () => {
    const ring = circleRing(0, 0, (350 / (2 * Math.PI)) * MM, 720);
    const count = (s: number, r: number, h: number) => {
      let n = 0;
      for (let seed = 1; seed <= 200; seed++) n += grossPool([ring], MM, seed, { s, r: asResearch(r), h, ps: 1 }, 1, 100).length;
      return n / 200;
    };
    // contract: 5 per 100 mm at r 0 on a 350 mm outline = 17.5 (pool of 64)
    expect(count(0, 0, 1)).toBeGreaterThan(14);
    expect(count(0, 0, 1)).toBeLessThan(21);
    expect(count(0.75, 1, 1)).toBeLessThan(0.3);
    expect(count(1, 1, 0)).toBe(0);
    const a = grossPool([ring], MM, 1, { s: 0, r: asResearch(0), h: 1, ps: 1 }, 1, 100);
    const b = grossPool([ring], MM, 2, { s: 0, r: asResearch(0), h: 1, ps: 1 }, 1, 100);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });
});
