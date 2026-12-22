/**
 * Scissors v2 gates G2-G16 (the scissors v2 design notes (not in repo) sections 3, 8, 9, 10). Opt-in, like perf.test:
 *
 *   $env:CUT_GATES=1; npx vitest run src/cut/__tests__/gates.test.ts
 *
 * CUT_GATES_OUT=<file> writes every check (value, band, pass) as JSON; CUT_GATES_SEEDS=n (1-6, default 6) and
 * CUT_GATES_ONLY=G10,G11 narrow the run; CUT_GATES_SEED_SET=k (default 0) takes another set of six seeds, to see how much a
 * six-seed number varies by itself. The section 10.2 table is the spec; rows marked info are reported, not gated.
 * Every gate runs at the nine ladder points (Daycare 0 .. God-like 1) unless the design names fewer.
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { CutResult, PieceSource } from '../../build/types';
import type { CutToolId, Vec2 } from '../../model/types';
import type { Ring } from '../../geometry/polygon';
import { signedArea } from '../../geometry/polygon';
import { beyondPhysicsScale, ladderToResearch } from '../../model/skill';
import { LETTERING_READABLE_FROM } from '../../model/skillTasks';
import { cutPiece, lastCutTimings } from '../index';
import * as scaleMod from '../scale';
import { PK_CHORD, PK_V, type ScissorsPlan } from '../planTypes';
import {
  cornerClasses,
  cornerZones,
  devSeries,
  discFacets,
  edgeMetrics,
  eventRates,
  grossExcursions,
  hausdorffMm,
  holeMetrics,
  mean,
  notchFollow,
  planPoints,
  pooledFacetCv,
  quantile,
  subjectCorners,
  subjectPockets,
  tightChords,
  tightThirdRatio,
  validity,
  type EventCounts,
} from '../metrics';
import {
  fixture,
  hasCutDebug,
  holesOf,
  intendedFor,
  LADDER9,
  LEVEL_NAME,
  letteringPieces,
  measure,
  MM,
  outersOf,
  rotateRings,
  runCut,
  SEEDS6,
  subjectOf,
  tracedSubject,
  treePoly,
  type CutRun,
  type Fixture,
  type Row,
} from './gateFixtures';
import { lookFor, maskFromRings } from './fixtures';

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const RUN = env.CUT_GATES === '1';
const SEED_SET = Math.max(0, Math.floor(Number(env.CUT_GATES_SEED_SET ?? 0) || 0));
const SEEDS = SEEDS6.slice(0, Math.max(1, Math.min(6, Number(env.CUT_GATES_SEEDS ?? 6) || 6))).map((s) => s + 1000 * SEED_SET);
const ONLY = env.CUT_GATES_ONLY ? env.CUT_GATES_ONLY.split(',').map((s) => s.trim()) : null;
const on = (g: string) => RUN && (!ONLY || ONLY.includes(g));
const T = 900_000;

// ---------------------------------------------------------------------------------------------------------------
// Check collector
// ---------------------------------------------------------------------------------------------------------------

interface Check {
  gate: string;
  what: string;
  level?: number;
  value: number | string;
  band: string;
  pass: boolean;
  info?: boolean;
  note?: string;
}
const checks: Check[] = [];
const fmt = (v: number) => (Number.isFinite(v) ? (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3)) : String(v));
type Band = readonly [number, number] | null;

/** Records value against [lo, hi]; a null band is reported as info. */
function band(gate: string, what: string, level: number | undefined, value: number, b: Band, o: { info?: boolean; note?: string } = {}): boolean {
  if (!b) {
    checks.push({ gate, what, level, value: Number.isFinite(value) ? +fmt(value) : String(value), band: '-', pass: true, info: true, note: o.note });
    return true;
  }
  const pass = Number.isFinite(value) && value >= b[0] - 1e-9 && value <= b[1] + 1e-9;
  checks.push({ gate, what, level, value: Number.isFinite(value) ? +fmt(value) : String(value), band: `${fmt(b[0])}..${fmt(b[1])}`, pass: pass || !!o.info, info: o.info, note: o.note });
  return pass;
}
function truth(gate: string, what: string, level: number | undefined, ok: boolean, detail = '', o: { info?: boolean } = {}): boolean {
  checks.push({ gate, what, level, value: ok ? 'yes' : `no${detail ? ': ' + detail : ''}`, band: 'yes', pass: ok || !!o.info, info: o.info });
  return ok;
}
function failures(gate: string): string[] {
  return checks.filter((c) => c.gate === gate && !c.pass).map((c) => `${c.what}${c.level !== undefined ? ' @' + (LEVEL_NAME[c.level] ?? c.level) : ''}: ${c.value} (want ${c.band})${c.note ? ' ' + c.note : ''}`);
}
afterAll(async () => {
  if (!RUN) return;
  const summary: Record<string, { checks: number; failed: number; info: number }> = {};
  for (const c of checks) {
    const s = (summary[c.gate] ??= { checks: 0, failed: 0, info: 0 });
    s.checks++;
    if (c.info) s.info++;
    else if (!c.pass) s.failed++;
  }
  if (env.CUT_GATES_OUT) {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { writeFileSync(p: string, d: string): void };
    fs.writeFileSync(env.CUT_GATES_OUT, JSON.stringify({ when: new Date().toISOString(), hasCutDebug, seeds: SEEDS.length, summary, checks }, null, 1));
  }
  console.log('[gates] ' + Object.entries(summary).map(([g, s]) => `${g}: ${s.checks - s.info - s.failed}/${s.checks - s.info} pass (${s.info} info)`).join('; '));
});

// ---------------------------------------------------------------------------------------------------------------
// Shared measurement cache
// ---------------------------------------------------------------------------------------------------------------

interface M {
  row: Row;
  run: CutRun;
  fx: Fixture;
}
const cache = new Map<string, M>();
function m(name: string, tool: CutToolId, ladder: number, seed: number, extra: { roughness?: number; paper?: string; fillHoles?: boolean | 'auto'; rotDeg?: number; marginMm?: number; pxPerMm?: number } = {}): M {
  const key = `${name}|${tool}|${ladder}|${seed}|${JSON.stringify(extra)}`;
  let v = cache.get(key);
  if (!v) {
    v = measure(fixture(name, extra), tool, ladder, seed, extra);
    cache.set(key, v);
    if (cache.size > 1500) cache.delete(cache.keys().next().value as string);
  }
  return v;
}
const lvIndex = (s: number) => LADDER9.indexOf(s as (typeof LADDER9)[number]);
const avg = (xs: number[]) => {
  const f = xs.filter(Number.isFinite);
  return f.length ? f.reduce((a, b) => a + b, 0) / f.length : NaN;
};
const meta = (c: CutResult, k: string) => (c.meta && Number.isFinite(c.meta[k]) ? (c.meta[k] as number) : 0);
const perimeterMm = (c: CutResult, mm: number) => outersOf(c.rings).reduce((a, r) => a + ringLen(r), 0) / mm;
/**
 * Sides of a polygonal ring: corners turning >= 25 deg over +-.5 mm when the corners account for >= 80 % of the
 * ring's total turn (a polygon); Infinity for round or mixed rings.
 */
function polygonSides(r0: readonly Vec2[], mm: number): number {
  if (r0.length < 3) return Infinity;
  // densify to <= .1 mm (a designed triangle counter has 3 vertices)
  const r: Vec2[] = [];
  for (let i = 0; i < r0.length; i++) {
    const a = r0[i], b = r0[(i + 1) % r0.length];
    const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (0.1 * mm)));
    for (let j = 0; j < m; j++) r.push([a[0] + ((b[0] - a[0]) * j) / m, a[1] + ((b[1] - a[1]) * j) / m]);
  }
  const n = r.length;
  const L = ringLen(r);
  const k = Math.max(1, Math.round((0.5 * mm) / Math.max(1e-6, L / n)));
  const turnAt = (i: number) => {
    const a = r[(i - k + n) % n], c = r[i], b = r[(i + k) % n];
    return Math.atan2((c[0] - a[0]) * (b[1] - c[1]) - (c[1] - a[1]) * (b[0] - c[0]), (c[0] - a[0]) * (b[0] - c[0]) + (c[1] - a[1]) * (b[1] - c[1]));
  };
  const t = Array.from({ length: n }, (_v, i) => Math.abs(turnAt(i)));
  let corners = 0, inCorner = 0;
  for (let i = 0; i < n; i++) {
    const isPeak = t[i] >= (25 * Math.PI) / 180 && t[i] >= t[(i - 1 + n) % n] && t[i] > t[(i + 1) % n];
    if (isPeak) {
      corners++;
      inCorner += t[i];
    }
  }
  return corners >= 3 && inCorner >= 0.8 * 2 * Math.PI ? corners : Infinity;
}

function ringLen(r: readonly Vec2[]): number {
  let L = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    L += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  return L;
}
const polyLen = (p: readonly Vec2[]) => {
  let L = 0;
  for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return L;
};
/** Poisson 95 % interval of a count with mean lambda. */
function poissonBand(lambda: number): [number, number] {
  if (lambda <= 0) return [0, 0];
  let p = Math.exp(-lambda), cdf = p, k = 0, lo = -1;
  if (cdf >= 0.025) lo = 0;
  while (cdf < 0.975 && k < 10000) {
    k++;
    p *= lambda / k;
    cdf += p;
    if (lo < 0 && cdf >= 0.025) lo = k;
  }
  return [Math.max(0, lo), k];
}
const research = (s: number) => ladderToResearch(s);
/** Gross half band at the piece size (h_b at 100 mm x size^0.6), mm. */
function hb(tool: CutToolId, s: number, sizeMm: number): number {
  return scaleMod.grossHalfBandMm(tool === 'knife' ? 'knife' : 'scissors', research(s)) * scaleMod.grossAmplitudeScale(sizeMm) * (tool === 'knife' || tool === 'scissors' ? 1 : scaleMod.TOOL_FACTOR[tool].kDev);
}
function sizeOf(rings: readonly Ring[], mm: number): number {
  let best = 0;
  for (const r of outersOf(rings)) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    best = Math.max(best, Math.hypot(x1 - x0, y1 - y0));
  }
  return best / mm;
}
/** Gross excursions: debug 'gross' events when the tool reports them, else the metric (runs of |dev| >= .5 h_b). */
function grossOf(x: M, tool: CutToolId, s: number): { count: number; lengthMm: number; source: string } {
  const evs = x.run.events.filter((e) => e.kind === 'gross').length;
  const L = x.row.lengthMm;
  // with the debug hook the tool's own gross events are the truth (zero included: at the top of the ladder the
  // metric fallback would count ordinary wander as gross because the band h_b gets small)
  if (hasCutDebug) return { count: Math.max(evs, meta(x.run.cut, 'ev.gross')), lengthMm: L, source: 'events' };
  const { intended, opts } = intendedFor(tool, x.run, x.fx.src);
  if (!intended) return { count: NaN, lengthMm: L, source: 'none' };
  const ser = devSeries(x.run.cut, intended, x.fx.mm, { ...opts, events: [] });
  const g = grossExcursions(ser, 0.5 * hb(tool, s, sizeOf(intended.rings, x.fx.mm)));
  return { count: g.count, lengthMm: g.lengthMm, source: 'metric' };
}

// ---------------------------------------------------------------------------------------------------------------
// Section 10.2 table (G10): bands per ladder point [0 .. 1]; null = not gated
// ---------------------------------------------------------------------------------------------------------------

const I = Infinity;
const N = null;
/*
 * SMALL MISTAKES, DAYCARE TO WEEKEND CRAFTER: these bands follow the scissors as they are (the owner's decision, 22 Dec 2026), where
 * the older ones asked for more small mistakes than the scissors make. Only those entries were changed. Measured over 60 seeds: ten
 * sets of six (CUT_GATES_SEED_SET=0..9), mean and spread (standard deviation) of the six-seed number, at 0, .125, .25, .375, .5:
 *
 *   kinks per 100 mm    2.36 +- .33   2.40 +- .55   1.89 +- .39   .99 +- .34   .43 +- .22     (was from 5, 4, 4, 2, .5)
 *   tags per 100 mm     1.03 +- .06   1.06 +- .15    .91 +- .13   .30 +- .04   .23 +- .08     (was from 1.5, 1.2; the rest stays)
 *   chews per 100 mm     .71 +- .28    .57 +- .21    .31 +- .12                               (was from 1, .7, .4, no upper limit)
 *   chop share           .11 +- .06    .13 +- .06    .15 +- .07                               (was from .25, .2, .15)
 *   overcut share        .16 +- .08    .24 +- .09    .28 +- .10                               (was from .45, .4, .35)
 *   gross per 100 mm    1.55 +- .20   1.46 +- .17   1.45 +- .20                               (was from 3, 2.5, 1.5; owner, 22 Dec: "It is right as it is, change the check")
 *
 * A band is three spreads to each side (downwards as a ratio, so that it never reaches 0: a mistake that disappears always fails).
 * With the changed bands of tags and gross excursions a doubling or a halving fails in every one of the ten sets, and for kinks up to
 * .25 a doubling in 8 to 10 and a halving in 5 to 10. The rarer ones (chews, chops, overcuts, kinks from .375) are a handful of events
 * in six seeds: a trebling fails in 5 to 10 sets, a doubling in 2 to 5.
 */
const TABLE: Record<string, readonly Band[]> = {
  devRms: [[0.9, 2.2], [0.75, 1.8], [0.6, 1.4], [0.3, 0.7], [0.15, 0.33], [0.09, 0.2], [0.05, 0.12], [0.025, 0.07], [0, 0.02]],
  p95OverRms: [[1.6, 2.8], [1.6, 2.8], [1.6, 2.8], [1.6, 2.8], [1.6, 2.8], [1.6, 2.8], [1.6, 2.8], [1.6, 2.8], N],
  highPass: [N, N, N, N, [0.05, 0.2], [0.03, 0.12], [0.025, 0.07], [0.012, 0.04], [0, 0.012]],
  marginCv: [[0.35, 1.2], [0.3, 1.0], [0.2, 0.7], [0.1, 0.3], [0.05, 0.15], [0.03, 0.1], [0.015, 0.06], [0.008, 0.035], [0, 0.01]],
  acfHalf: [[6, 25], [5, 22], [5, 18], [3.5, 12], [2.3, 7.4], [2.5, 8], [3, 10], N, N],
  tightThird: [N, N, N, [1.2, 4], [1.3, 3.6], [1.2, 3], [1.1, 2.5], N, N],
  notchFollow: [[0, 0.35], [0, 0.4], [0, 0.5], [0.5, 0.85], [0.85, 1], [0.9, 1], [0.95, 1], [0.96, 1], [0.97, 1]],
  discFacets: [[8, 13], [8, 15], [9, 17], [13, 30], N, N, N, N, N],
  discFacetOverR: [[0.48, 0.87], [0.42, 0.8], [0.36, 0.7], N, N, N, N, N, N],
  discSagitta: [[0.02, 0.08], [0.02, 0.075], [0.015, 0.07], N, N, N, N, N, N],
  jointTurnP90: [[25, 50], [22, 46], [20, 42], [10, 28], [4, 14], [3, 12], [2, 10], N, N],
  kinks: [[1.5, 3.4], [1.2, 4.1], [1, 3.1], [0.33, 2.1], [0.08, 1.1], [0.4, 2.8], [0.3, 2.5], [0, 1.3], [0, 0]],
  tags: [[0.85, 1.25], [0.69, 1.55], [0.8, 2.5], [0.25, 0.9], [0.05, 0.7], [0, 0.35], [0, 0.15], [0, 0.08], [0, 0]],
  bites: [[2, 7], [1.6, 6], [1.2, 4.5], [0.3, 1.2], [0.2, 1.2], [0, 0.6], [0, 0.15], [0, 0.08], [0, 0]],
  chopShare: [[0.025, 0.29], [0.03, 0.33], [0.035, 0.35], [0.08, 0.25], [0, 0.1], [0, 0.05], [0, 0.03], [0, 0.015], [0, 0]],
  chopChord: [[2, 4], [1.8, 3.5], [1.4, 3], [0.9, 2.1], [0.4, 1.3], N, N, N, N],
  chopAsym: [[15, 28], [15, 28], [15, 28], [8, 20], [4, 12], N, N, N, N],
  overcutShare: [[0.03, 0.4], [0.08, 0.5], [0.08, 0.6], [0.22, 0.5], [0.1, 0.3], [0.06, 0.2], [0, 0.1], [0, 0.05], [0, 0]],
  overcutLen: [[2, 8], [2, 7], [2, 6], [0.8, 3], [0.2, 1.2], [0, 0.8], [0, 0.5], [0, 0.5], N],
  accidentalPerM: [[3, 5], [2.5, 4], [2, 3.5], [0.4, 1.2], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
  grossPer100: [[1, 2.2], [1, 2], [0.95, 2.1], [0.2, 1.2], [0.05, 0.5], [0, 0.3], [0, 0.1], [0, 0.05], [0, 0]],
  mitredShare: [[0.15, 0.35], [0.2, 0.4], [0.25, 0.45], [0.5, 0.7], [0.8, 1], [0.9, 1], [0.97, 1], [1, 1], [1, 1]],
  roundArcShare: [[0, 0.1], [0, 0.1], [0, 0.1], [0, 0.05], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
  chewPer100: [[0.22, 1.6], [0.19, 1.25], [0.07, 0.67], N, [0, 0.3], N, [0, 0.05], N, [0, 0]],
};
const tb = (row: string, s: number): Band => TABLE[row][lvIndex(s)] ?? null;

/** Concave V points of a run: plan V vertices when present, else the concave corners of the intended line. */
function concavePoints(x: M): Vec2[] {
  if (x.run.plan) return planPoints(x.run.plan.rings, [PK_V]);
  return subjectCorners(x.run.region ?? subjectOf(x.run, x.fx), x.fx.mm).filter((c) => !c.convex).map((c) => c.p);
}
function eventsOf(x: M): EventCounts {
  const subject = subjectOf(x.run, x.fx);
  const intended = x.run.plan ? x.run.plan.rings.map((p) => p.pts) : (x.run.region ?? subject);
  // the executed V bottom sits off the plan by the lateral error: a wider match radius at the low end
  const s = x.row.ladder;
  return eventRates(x.run.cut, x.fx.mm, { exclude: cornerZones(subject, intended, x.fx.marginMm, x.fx.mm), concave: concavePoints(x), concaveRadiusMm: s < 0.375 ? 3 : s < 0.5 ? 2 : 1.5 });
}

// ---------------------------------------------------------------------------------------------------------------
// G2 determinism, G3 validity
// ---------------------------------------------------------------------------------------------------------------

const ALL_TOOLS: CutToolId[] = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];
const sig = (c: CutResult) => JSON.stringify([c.rings, c.slits ?? [], c.creases ?? [], c.flaps ?? []]);

describe.skipIf(!RUN)('scissors v2 gates', () => {
  it.skipIf(!on('G2'))('G2 determinism: same input, same cut; no Math.random in cut/', async () => {
    for (const tool of ALL_TOOLS) {
      for (const name of tool === 'scissors' ? ['ornament60', 'holeCardTraced', 'photoSnowflake'] : ['tree80']) {
        for (const s of [0, 0.5, 1]) {
          const fx = fixture(name, { tool, ladder: s, seed: 101 });
          const a = sig(cutPiece(fx.src, fx.mm));
          // a different piece in between: no hidden state
          cutPiece(fixture('star50', { tool, ladder: 0.3, seed: 9 }).src, MM);
          const b = sig(cutPiece({ ...fx.src }, fx.mm));
          truth('G2', `${tool} ${name} repeatable`, s, a === b);
        }
      }
    }
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readdirSync(p: string): string[]; readFileSync(p: string, e: string): string };
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
    const dir = cwd + '/src/cut';
    const bad = fs.readdirSync(dir).filter((f) => f.endsWith('.ts') && /Math\.random\s*\(/.test(fs.readFileSync(`${dir}/${f}`, 'utf8')));
    truth('G2', 'no Math.random in src/cut/*.ts', undefined, bad.length === 0, bad.join(', '));
    expect(failures('G2')).toEqual([]);
  }, T);

  it.skipIf(!on('G3'))('G3 validity: every tool, every level', () => {
    const names = ['ornament60', 'tree80', 'discR20', 'square40', 'star50', 'holeCardTraced', 'holeCardDesigned', 'photoSnowflake'];
    for (const s of LADDER9) {
      for (const name of names)
        for (const seed of SEEDS.slice(0, 3)) {
          const x = m(name, 'scissors', s, seed);
          const v = validity(x.run.cut, x.fx.mm);
          truth('G3', `scissors ${name} s${seed} valid`, s, v.length === 0, v.slice(0, 3).join(' | '));
        }
      for (const tool of ALL_TOOLS.filter((t) => t !== 'scissors'))
        for (const name of ['tree80', 'ornament60', 'holeCardTraced']) {
          const x = m(name, tool, s, 101);
          const v = validity(x.run.cut, x.fx.mm, { minWallMm: tool === 'torn' || tool === 'burned' ? 0 : 0.25 });
          truth('G3', `${tool} ${name} valid`, s, v.length === 0, v.slice(0, 3).join(' | '));
        }
    }
    expect(failures('G3')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G4 rotation, G5 copies, G6 scale
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G4'))('G4 rotation 90 / 37 deg: statistics within 15 %, Master+ outline within .15 mm, same holes', () => {
    const seeds = SEEDS.slice(0, 3);
    for (const name of ['ornament60', 'tree80', 'holeCardTraced']) {
      for (const s of LADDER9) {
        const base = seeds.map((seed) => m(name, 'scissors', s, seed));
        for (const rot of [90, 37]) {
          const rx = seeds.map((seed) => m(name, 'scissors', s, seed, { rotDeg: rot }));
          for (const k of ['devRms', 'marginMean', 'marginSd'] as const) {
            const a = avg(base.map((x) => x.row[k])), b = avg(rx.map((x) => x.row[k]));
            const tol = Math.max(0.15 * Math.abs(a), 0.02);
            band('G4', `${name} ${k} rot${rot}`, s, b, [a - tol, a + tol]);
          }
          const ha = base.map((x) => x.row.holes).join(','), hr = rx.map((x) => x.row.holes).join(',');
          truth('G4', `${name} hole count rot${rot}`, s, ha === hr, `${ha} vs ${hr}`);
          if (s >= 0.75) {
            const W = base[0].fx.src.mask.width;
            const back = rotateRings(rx[0].run.cut.rings, -rot, W / 2, W / 2);
            band('G4', `${name} Hausdorff after rotating back rot${rot} (mm)`, s, hausdorffMm(back, base[0].run.cut.rings, base[0].fx.mm), [0, 0.15]);
          }
        }
      }
    }
    expect(failures('G4')).toEqual([]);
  }, T);

  it.skipIf(!on('G5'))('G5 copies: same holes and techniques, marks in different places', () => {
    for (const name of ['ornament60', 'holeCardTraced', 'holeCardDesigned', 'photoSnowflake']) {
      for (const s of LADDER9) {
        const xs = SEEDS.map((seed) => m(name, 'scissors', s, seed));
        const holes = xs.map((x) => x.row.holes);
        truth('G5', `${name} same hole count over copies`, s, holes.every((h) => h === holes[0]), holes.join(','));
        const tech = xs.map((x) => (x.run.plan ? x.run.plan.rings.filter((r) => r.hole).map((r) => `${r.hole!.rank}:${r.hole!.technique}`).sort().join(' ') : ''));
        truth('G5', `${name} same hole techniques over copies`, s, tech.every((t) => t === tech[0]), hasCutDebug ? '' : 'no plan', { info: !xs[0].run.plan });
        if (s < 1) {
          const distinct = new Set(xs.map((x) => sig(x.run.cut))).size;
          truth('G5', `${name} copies differ`, s, distinct === xs.length, `${distinct}/${xs.length} distinct`);
        }
      }
    }
    expect(failures('G5')).toEqual([]);
  }, T);

  it.skipIf(!on('G6'))('G6 scale: fine features stay in mm across mask resolution', () => {
    for (const s of [0, 0.25, 0.5, 0.75, 1]) {
      const hi = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'scissors', s, seed));
      const lo = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'scissors', s, seed, { pxPerMm: (200 / 25.4) }));
      for (const k of ['devRms', 'marginMean', 'kinksPer100'] as const) {
        const a = avg(hi.map((x) => x.row[k])), b = avg(lo.map((x) => x.row[k]));
        const tol = Math.max(0.25 * Math.abs(a), k === 'kinksPer100' ? 1 : 0.03);
        band('G6', `ornament ${k} 200 vs 300 dpi`, s, b, [a - tol, a + tol]);
      }
      truth('G6', 'ornament same holes 200 vs 300 dpi', s, hi.map((x) => x.row.holes).join() === lo.map((x) => x.row.holes).join());
    }
    expect(failures('G6')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G7 Master / God-like precision (scissors section 5.11, other tools section 9), G8 not a machine
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G7'))('G7 Master and God-like precision', () => {
    const rminGod = 1.69 * 1.3; // 1.3 Rmin ps at God-like
    for (const name of ['ornament60', 'discR20', 'ellipse60x30', 'square40', 'star50']) {
      const god = SEEDS.slice(0, 2).map((seed) => m(name, 'scissors', 1, seed));
      for (const x of god) {
        const { intended, opts } = intendedFor('scissors', x.run, x.fx.src);
        if (!intended) continue;
        const e = edgeMetrics(x.run.cut, intended, subjectOf(x.run, x.fx), x.fx.mm, { ...opts, excludeRadiusBelowMm: rminGod, marginMm: x.fx.marginMm });
        band('G7', `scissors ${name} God-like dev RMS (excl. chords)`, 1, e.dev.rms, [0, 0.02]);
        if (e.margin && x.fx.marginMm > 0) band('G7', `scissors ${name} God-like margin mean`, 1, e.margin.mean, [0.95 * x.fx.marginMm, 1.05 * x.fx.marginMm]);
        const ev = eventsOf(x);
        band('G7', `scissors ${name} God-like tags+bites+accidental`, 1, ev.tags + ev.bites + ev.slitsAccidental + ev.slitsOvercut, [0, 0]);
      }
      const mas = SEEDS.map((seed) => m(name, 'scissors', 0.75, seed));
      band('G7', `scissors ${name} Master dev p95`, 0.75, avg(mas.map((x) => x.row.devP95)), [0, 0.2]);
    }
    // other tools (section 9)
    const spec: Partial<Record<CutToolId, { god: [number, number]; master: [number, number] }>> = {
      knife: { god: [0.02, 0.05], master: [0.08, 0.2] },
      torn: { god: [0.1, 0.25], master: [0.3, 0.8] },
      burned: { god: [0.08, 0.2], master: [0.25, 0.6] },
    };
    for (const tool of Object.keys(spec) as CutToolId[]) {
      for (const [s, lim] of [[1, spec[tool]!.god], [0.75, spec[tool]!.master]] as const) {
        const xs = SEEDS.slice(0, 3).map((seed) => m('ornament60', tool, s, seed));
        band('G7', `${tool} dev mean`, s, avg(xs.map((x) => x.row.devMeanAbs)), [0, lim[0]]);
        band('G7', `${tool} dev p95`, s, avg(xs.map((x) => x.row.devP95)), [0, lim[1]]);
      }
    }
    {
      const mas = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'knife', 0.75, seed));
      band('G7', 'knife Master hand trace (high-pass RMS)', 0.75, avg(mas.map((x) => x.row.devHighPass)), [0.02, I]);
    }
    for (const [s, lim] of [[1, 0.1], [0.75, 0.25]] as const) {
      const xs = SEEDS.slice(0, 3).map((seed) => m('tree80', 'folded', s, seed));
      band('G7', 'folded polygon vs fold plan (max dev p95)', s, avg(xs.map((x) => x.row.devP95)), [0, lim], { info: !xs[0].run.intendedRings, note: xs[0].run.intendedRings ? '' : '(no fold plan exposed: measured against the region)' });
    }
    for (const s of [1]) {
      const xs = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'laser', s, seed));
      band('G7', 'laser God-like dev mean (subject + m - k/2)', s, avg(xs.map((x) => x.row.devMeanAbs)), [0, 0.03]);
    }
    expect(failures('G7')).toEqual([]);
  }, T);

  it.skipIf(!on('G8'))('G8 not a machine: a hand trace below God-like, chords and the sheared edge at God-like', () => {
    for (const s of [0.5, 0.625, 0.75]) {
      const xs = SEEDS.map((seed) => m('ornament60', 'scissors', s, seed));
      band('G8', 'scissors high-pass residual > 0 (no vector offset)', s, avg(xs.map((x) => x.row.devHighPass)), [0.02, I]);
      band('G8', 'scissors kinks per 100 mm > 0', s, avg(xs.map((x) => x.row.kinksPer100)), [0.2, I]);
    }
    for (const s of [0.875, 1]) {
      // tight curves: the snowflake arm tips and dots are tighter than the blade turns
      const xs = SEEDS.slice(0, 3).map((seed) => m('photoSnowflake', 'scissors', s, seed));
      const shares: number[] = [];
      for (const x of xs) {
        if (!x.run.plan) continue;
        const intended = { rings: x.run.plan.rings.map((p) => p.pts), plan: x.run.plan.rings };
        const ser = devSeries(x.run.cut, intended, x.fx.mm, { events: x.run.events });
        const tc = tightChords(ser, intended, 0.75 * scaleMod.minFeatureMm('scissors', research(s)).radiusMm * beyondPhysicsScale(s));
        if (tc.spans > 0) shares.push(tc.share);
      }
      band('G8', 'chords on curves tighter than the blade (share of spans)', s, avg(shares), [0.5, 1], { info: !hasCutDebug });
    }
    // the round-arc machine tell at convex corners, every level
    for (const s of LADDER9) {
      const cls = cornersAt(s);
      band('G8', 'smooth round arcs at convex corners (share)', s, cls.round, tb('roundArcShare', s));
    }
    expect(failures('G8')).toEqual([]);
  }, T);

  it.skipIf(!on('G9'))('G9 lateral process unit test present (snips.test.ts, section 5.2)', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { existsSync(p: string): boolean; readFileSync(p: string, e: string): string };
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
    const p = cwd + '/src/cut/__tests__/snips.test.ts';
    const has = fs.existsSync(p);
    truth('G9', 'snips.test.ts exists', undefined, has);
    if (has) {
      const t = fs.readFileSync(p, 'utf8');
      truth('G9', 'checks stationary RMS sqrt(se^2 + sw^2) on a 1000 mm straight plan', undefined, /1000/.test(t) && /(rms|RMS)/.test(t));
      truth('G9', 'checks acf half-length .69 l', undefined, /0?\.69/.test(t));
    }
    expect(failures('G9')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G10 scissors reference table (section 10.2)
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G10'))('G10 scissors reference table', () => {
    for (const s of LADDER9) {
      const orn = SEEDS.map((seed) => m('ornament60', 'scissors', s, seed));
      const rmsV = avg(orn.map((x) => x.row.devRms));
      band('G10', 'dev RMS (mm)', s, rmsV, tb('devRms', s));
      band('G10', 'p95 / RMS', s, avg(orn.map((x) => x.row.devP95 / x.row.devRms)), tb('p95OverRms', s));
      band('G10', 'high-pass residual (mm)', s, avg(orn.map((x) => x.row.devHighPass)), tb('highPass', s));
      band('G10', 'margin CV, outside edge', s, avg(orn.map((x) => x.row.marginCvOuter)), tb('marginCv', s));
      // (information only: this one mixes in the hole of the hanger loop, which has a border of 1 mm by design, the outside 2.5 mm; owner, 22 Dec)
      band('G10', 'margin CV, holes included', s, avg(orn.map((x) => x.row.marginCv)), tb('marginCv', s), { info: true });
      band('G10', 'margin acf half-length (mm)', s, avg(orn.map((x) => x.row.marginAcfHalfMm)), tb('acfHalf', s));
      band('G10', 'joint turn p90 (deg)', s, avg(orn.map((x) => x.row.turnP90)), tb('jointTurnP90', s));
      band('G10', 'kinks >= 8 deg per 100 mm', s, avg(orn.map((x) => x.row.kinksPer100)), tb('kinks', s));
      // events on printer paper (the fixtures' paper)
      const ev = orn.map(eventsOf);
      const Lsum = ev.reduce((a, e) => a + e.lengthMm, 0);
      // (the outline ruler sees only spikes that stand straight out, and a tag of an unpractised hand lies along the cut: it read 0
      // at every level while every tag was on the outline. Up to Weekend crafter the row counts the scissors' own record, below)
      const spikes = (100 * ev.reduce((a, e) => a + e.tags, 0)) / Lsum;
      if (s > 0.5) band('G10', 'tags per 100 mm', s, spikes, tb('tags', s));
      else band('G10', 'tags that stand straight out, per 100 mm (outline ruler)', s, spikes, null);
      band('G10', 'bites per 100 mm (with chews, printer)', s, (100 * ev.reduce((a, e) => a + e.bites, 0)) / Lsum, tb('bites', s));
      band('G10', 'chew notches per 100 mm (printer, meta ev.chew)', s, (100 * orn.reduce((a, x) => a + meta(x.run.cut, 'ev.chew'), 0)) / Lsum, tb('chewPer100', s), { info: !hasCutDebug });
      // cross-check against meta ev.* (within 30 %, informational per level; section 10.1)
      for (const [k, mk] of [['tags', 'ev.tornTag'], ['bites', 'ev.notch']] as const) {
        const a = ev.reduce((acc, e) => acc + e[k], 0), b = orn.reduce((acc, x) => acc + meta(x.run.cut, mk) + (k === 'bites' ? meta(x.run.cut, 'ev.chew') : meta(x.run.cut, 'ev.hangnail')), 0);
        band('G10', `${k}: metric vs meta ${mk}`, s, b > 0 ? a / b : a === 0 ? 1 : NaN, [0.7, 1.3], { info: true });
      }
      // tight third (ellipse 60 x 30, m 0)
      const ell = SEEDS.map((seed) => m('ellipse60x30', 'scissors', s, seed));
      band('G10', 'tight-third ratio (ellipse m0)', s, avg(ell.map((x) => {
        const { intended, opts } = intendedFor('scissors', x.run, x.fx.src);
        return intended ? tightThirdRatio(devSeries(x.run.cut, intended, x.fx.mm, opts), subjectOf(x.run, x.fx), x.fx.mm) : NaN;
      })), tb('tightThird', s));
      // notchFollow (tree 80, m 1.5)
      const tree = SEEDS.map((seed) => m('tree80', 'scissors', s, seed));
      band('G10', 'notchFollow (tree 80, m 1.5)', s, avg(tree.map((x) => notchFollow(x.run.cut, subjectPockets(subjectOf(x.run, x.fx), x.fx.marginMm, x.fx.mm), x.fx.mm).share)), tb('notchFollow', s));
      // disc R20, m 0
      const disc = SEEDS.map((seed) => m('discR20', 'scissors', s, seed));
      const df = disc.map((x) => discFacets(outersOf(x.run.cut.rings).sort((a, b) => signedArea(b) - signedArea(a))[0], x.fx.mm, 20));
      band('G10', 'disc R20 facets per circle', s, avg(df.map((d) => d.facets)), tb('discFacets', s));
      band('G10', 'disc R20 facet / R', s, avg(df.map((d) => d.facetOverR)), tb('discFacetOverR', s));
      band('G10', 'disc R20 sagitta / len', s, avg(df.map((d) => d.sagittaOverLen)), tb('discSagitta', s));
      if (s <= 0.25) {
        band('G10', 'disc R20 median margin (convex run, m 0)', s, avg(disc.map((x) => marginP(x, 0.5))), [0, 1.2]);
        band('G10', 'disc R20 margin p05', s, avg(disc.map((x) => marginP(x, 0.05))), [-1.8, I]);
        const flaps = tree.flatMap((x) => chordSpansMm(x.run.plan));
        band('G10', 'bridged flaps on tree 80 (median chord mm)', s, flaps.length ? quantile(flaps, 0.5) : NaN, s === 0 ? [5, 15] : s === 0.125 ? [4, 14] : [3, 12], { info: !hasCutDebug });
      }
      // corners (40 mm squares + tree 80): chop share, chord, asymmetry; mitred share; round arcs (G8)
      const cls = cornersAt(s);
      band('G10', 'chop share (40 mm squares)', s, cls.chopShareSquares, tb('chopShare', s));
      band('G10', 'chop chord (mm)', s, cls.chopChord, tb('chopChord', s), { info: cls.chops < 3, note: `(${cls.chops} chops)` });
      band('G10', 'chop asymmetry (deg)', s, cls.chopAsym, tb('chopAsym', s), { info: cls.chops < 3, note: `(${cls.chops} chops)` });
      band('G10', 'mitred share, convex subject corners', s, cls.mitred, tb('mitredShare', s));
      band('G10', 'smooth round arcs at convex corners', s, cls.round, tb('roundArcShare', s));
      // concave corners: overcuts (tree + star)
      const conc = [...tree, ...SEEDS.map((seed) => m('star50', 'scissors', s, seed))];
      let nV = 0, nOver = 0;
      const lens: number[] = [];
      for (const x of conc) {
        const e = eventsOf(x);
        nV += concavePoints(x).length;
        nOver += e.slitsOvercut;
        lens.push(...e.overcutLenMm);
      }
      band('G10', 'concave overcut share', s, nV ? nOver / nV : NaN, tb('overcutShare', s));
      if (s < 1) band('G10', 'overcut length (mm, mean)', s, lens.length ? mean(lens) : 0, lens.length ? tb('overcutLen', s) : [0, I], { note: `(${lens.length} overcuts)` });
      else band('G10', 'overcuts at God-like', s, lens.length, [0, 0]);
      // accidental slits per m and gross excursions per 100 mm over ornament + tree + square + disc (6-seed aggregate)
      const pool = [...orn, ...tree, ...disc, ...SEEDS.map((seed) => m('square40', 'scissors', s, seed))];
      let acc = 0, Lm = 0, gross = 0, Lg = 0, gEv = 0, tagEv = 0;
      for (const x of pool) {
        const e = eventsOf(x);
        acc += e.slitsAccidental;
        tagEv += meta(x.run.cut, 'ev.hangnail') + meta(x.run.cut, 'ev.tornTag');
        Lm += perimeterMm(x.run.cut, x.fx.mm) / 1000;
        const g = grossOf(x, 'scissors', s);
        gross += g.count;
        Lg += g.lengthMm;
        gEv += x.run.events.filter((v) => v.kind === 'gross').length;
      }
      band('G10', 'accidental slits per m', s, acc / Lm, tb('accidentalPerM', s));
      if (s <= 0.5) band('G10', 'tags per 100 mm', s, tagEv / (10 * Lm), tb('tags', s), { info: !hasCutDebug, note: `(${tagEv} in ${(1000 * Lm).toFixed(0)} mm)` });
      // the reference rate is per 100 mm on a 350 mm outline: these outlines are shorter, so scale to 350 mm (count ~ P^.4)
      const P = Lg / pool.length;
      const to350 = Math.pow(P / 350, 0.6);
      band('G10', 'gross excursions per 100 mm (>= .5 h_b, at 350 mm)', s, (100 * gross * to350) / Lg, tb('grossPer100', s), { note: `(${gross} in ${Lg.toFixed(0)} mm; ${gEv} gross events)` });
    }
    expect(failures('G10')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G11 holes (section 10.3)
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G11'))('G11 holes: the hole-ladder card', () => {
    const autoDesigned: Record<number, number> = { 0: I, 0.125: I, 0.25: 23, 0.375: 13.8, 0.5: 9.2, 0.625: 6.9, 0.75: 4.6, 1: 3.5 };
    const autoTraced: Record<number, number> = { 0: I, 0.125: I, 0.25: 32, 0.375: 23, 0.5: 13.8, 0.625: 9.2, 0.75: 6.9, 1: 4.6 };
    const cutoutTraced: Record<number, number> = { 0: 6.9, 0.125: 6.9, 0.25: 4.6, 0.375: 3.5, 0.5: 0, 0.625: 0, 0.75: 0, 1: 0 };
    const tech: Record<string, number> = { pierce: 0, slit: 0, fold: 0 };
    const techWant: Record<number, [number, number, number]> = { 0: [0, 0.9, 0.1], 0.125: [0, 0.9, 0.1], 0.25: [0, 0.8, 0.2], 0.375: [0.25, 0.45, 0.3], 0.5: [0.8, 0.05, 0.15], 0.625: [0.9, 0, 0.1], 0.75: [0.97, 0, 0.03], 1: [1, 0, 0] };
    for (const s of LADDER9) {
      if (!(s in autoDesigned)) continue;
      const rmin = scaleMod.minFeatureMm('scissors', research(s)).radiusMm * beyondPhysicsScale(s);
      tech.pierce = tech.slit = tech.fold = 0;
      const facets = new Map<string, number[][]>();
      for (const [name, mode, min] of [
        ['holeCardDesigned', 'auto', autoDesigned[s]],
        ['holeCardTraced', 'auto', autoTraced[s]],
        ['holeCardTraced', false, cutoutTraced[s]],
        ['holeCardDesigned', false, 0],
        ['holeCardDesigned', true, I],
      ] as const) {
        for (const seed of SEEDS) {
          const x = m(name, 'scissors', s, seed, { fillHoles: mode });
          const subjHoles = holesOf(x.fx.subject);
          const planned = x.run.plan ? x.run.plan.rings.filter((r) => r.hole).map((r) => r.pts) : undefined;
          const hm = holeMetrics(x.run.cut, subjHoles, x.fx.mm, planned);
          // match by size: subject holes in the same order as holesMm (both by placement); use area to map
          const got = hm.map((h) => ({ D: 2 * Math.sqrt(h.subjectAreaMm2 / Math.PI), cut: h.cut, h }));
          const okSet = got.every((g) => g.cut === (g.D + 0.3 >= min));
          const label = mode === 'auto' ? "'auto'" : mode === false ? "'Cut out'" : "'Leave'";
          truth('G11', `${label} ${name.replace('holeCard', '').toLowerCase()} cuts holes >= ${Number.isFinite(min) ? min : 'none'}`, s, okSet, got.map((g) => `${g.D.toFixed(1)}:${g.cut ? 'cut' : '-'}`).join(' '));
          const minArea = s >= 0.5 ? 0.85 : 0.6;
          for (const g of got)
            if (g.cut) {
              band('G11', `hole area kept (${label} ${name})`, s, g.h.areaRatio, [minArea, I]);
              if (g.D < 2 * rmin && g.h.facets >= 3) {
                const D = g.D.toFixed(1);
                facets.set(D, [...(facets.get(D) ?? []), g.h.facetsMm]);
              }
            }
          if (x.run.plan)
            for (const r of x.run.plan.rings)
              if (r.hole) tech[r.hole.technique]++;
          // fold holes carry a crease
          const folds = x.run.plan ? x.run.plan.rings.filter((r) => r.hole?.technique === 'fold').length : 0;
          if (folds) band('G11', 'creases >= fold holes', s, (x.run.cut.creases?.length ?? 0) - folds, [0, I]);
        }
      }
      // per level and size, over all seeds and settings: a single hole has too few facets to tell
      for (const [D, f] of facets) band('G11', `hole facet-length CV, pooled (D ${D} < 2 Rmin)`, s, pooledFacetCv(f), [0.2, I], { note: `(${f.length} holes)` });
      const nT = tech.pierce + tech.slit + tech.fold;
      if (nT >= 40) {
        const w = techWant[s];
        band('G11', `technique share pierce (${nT} holes)`, s, tech.pierce / nT, [w[0] - 0.15, w[0] + 0.15]);
        band('G11', `technique share slit (${nT} holes)`, s, tech.slit / nT, [w[1] - 0.15, w[1] + 0.15]);
        band('G11', `technique share fold (${nT} holes)`, s, tech.fold / nT, [w[2] - 0.15, w[2] + 0.15]);
      } else band('G11', 'technique shares (needs >= 40 planned holes)', s, nT, null);
    }
    expect(failures('G11')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G12 lettering (section 10.4)
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G12'))("G12 lettering: 'Cut out' fonts open every counter from the level where letters must be readable", async () => {
    for (const font of ['snip-block', 'kinder-wobble']) {
      for (const text of ['MERRY XMAS', 'ABDOPQR']) {
        for (const cap of [8, 12, 16, 20]) {
          for (const s of LADDER9) {
            const pieces = await letteringPieces(text, cap, font, 'scissors', s);
            let counters = 0, open = 0, small = 0, few = 0, invalid = 0, bigSlit = 0;
            const minArea = s >= 0.5 ? 0.85 : 0.6;
            const notes: string[] = [];
            for (const p of pieces) {
              const run = runCut(p, MM);
              const subject = p.outline && p.outline.length ? p.outline : tracedSubject(p.mask);
              const subjHoles = holesOf(subject).filter((h) => Math.abs(signedArea(h)) / (MM * MM) >= 0.5);
              const planned = run.plan ? run.plan.rings.filter((r) => r.hole).map((r) => r.pts) : undefined;
              const hm = holeMetrics(run.cut, subjHoles, MM, planned);
              for (const h of hm) {
                counters++;
                if (h.cut) open++;
                else notes.push(`${p.key} closed`);
                if (h.cut && h.areaRatio < minArea) {
                  small++;
                  notes.push(`${p.key} area ${h.areaRatio.toFixed(2)}`);
                }
                // a polygonal counter (the triangle of an A) is cut in as many straight snips as it has sides: the
                // >= 5 facets rule is for round counters (fixer: 3-4 facets on 'A' was correct geometry)
                const hs = subjHoles[hm.indexOf(h)];
                const need = hs ? Math.min(5, polygonSides(hs, MM)) : 5;
                if (h.cut && h.facets < need) {
                  few++;
                  notes.push(`${p.key} ${h.facets} facets`);
                }
              }
              const v = validity(run.cut, MM);
              if (v.length) {
                invalid++;
                notes.push(`${p.key}: ${v[0]}`);
              }
              // max non-access slit <= .5 x the stroke (stroke ~ 2A/P of the subject)
              const A = subject.reduce((a, r) => a + signedArea(r), 0), P = subject.reduce((a, r) => a + ringLen(r), 0);
              const stroke = P > 0 ? (2 * A) / P : I;
              for (const sl of run.cut.slits ?? []) {
                const len = polyLen(sl.points);
                const access = isAccess(sl.points, run.cut);
                if (!access && len > 0.5 * stroke) {
                  bigSlit++;
                  notes.push(`${p.key} slit ${(len / MM).toFixed(2)} mm > .5 stroke ${(stroke / MM).toFixed(2)}`);
                }
                if (access && sl.widthPx > 0.12 * MM) notes.push(`${p.key} access slit not hairline`);
              }
            }
            const id = `${font} '${text}' ${cap} mm`;
            // (a small child leaves counters in, on purpose: plan.ts letterSkip; below that level the count is only reported)
            truth('G12', `${id}: every counter open`, s, open === counters, `${open}/${counters} ${notes.slice(0, 3).join('; ')}`, { info: s < LETTERING_READABLE_FROM });
            truth('G12', `${id}: counter area >= ${minArea}`, s, small === 0, notes.filter((n) => n.includes('area')).slice(0, 3).join('; '));
            truth('G12', `${id}: counters >= 5 facets`, s, few === 0, notes.filter((n) => n.includes('facets')).slice(0, 3).join('; '));
            truth('G12', `${id}: valid (no ring-ring overlap, slits at the edge)`, s, invalid === 0, notes.filter((n) => n.includes(':')).slice(0, 2).join('; '));
            truth('G12', `${id}: slits <= .5 stroke`, s, bigSlit === 0, notes.filter((n) => n.includes('slit')).slice(0, 2).join('; '));
          }
        }
      }
    }
    expect(failures('G12')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G13 laser setup (section 9.7)
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G13'))('G13 laser: setup table and an exact God-like', () => {
    const kerf = [0.42, 0.386, 0.352, 0.285, 0.217, 0.184, 0.15, 0.131, 0.112];
    const reg = [2.5, 1.8, 1.23, 0.47, 0.107, 0.044, 0.03, 0.026, 0.022];
    const inc = [1.5, 1.15, 0.84, 0.38, 0.09, 0.02, 0, 0, 0];
    for (const s of LADDER9) {
      const i = lvIndex(s);
      // the design table is for cardstock (kerf0 .15 mm; the fixtures' printer paper is .12)
      const xs = SEEDS.map((seed) => m('ornament60', 'laser', s, seed, { paper: 'cardstock' }));
      const k = avg(xs.map((x) => meta(x.run.cut, 'kerfMm')));
      band('G13', 'kerf (meta kerfMm, mm)', s, k, [kerf[i] * 0.9, kerf[i] * 1.1]);
      const r = avg(xs.map((x) => meta(x.run.cut, 'registrationMm')));
      band('G13', 'registration (meta registrationMm, mm)', s, r, [0.5 * reg[i] - 1e-3, reg[i] + 1e-3]);
      const L = xs.reduce((a, x) => a + perimeterMm(x.run.cut, x.fx.mm), 0);
      const n = xs.reduce((a, x) => a + meta(x.run.cut, 'laserIncomplete'), 0);
      const pb = poissonBand((inc[i] * L) / 100);
      band('G13', 'incomplete cuts (count over the seeds)', s, n, inc[i] === 0 ? [0, 0] : pb);
      if (s >= 0.75) band('G13', 'second pass (count)', s, xs.reduce((a, x) => a + meta(x.run.cut, 'laserSecondPass'), 0), [0, 0]);
    }
    const god = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'laser', 1, seed));
    for (const x of god) {
      const { intended, opts } = intendedFor('laser', x.run, x.fx.src);
      if (!intended) continue;
      // registration is a translation of the whole sheet: God-like registration .022 mm is part of the dev budget
      const e = edgeMetrics(x.run.cut, intended, subjectOf(x.run, x.fx), x.fx.mm, opts);
      band('G13', 'God-like dev mean (subject + m - k/2)', 1, e.dev.meanAbs, [0, 0.03]);
      band('G13', 'God-like dev max', 1, e.dev.max, [0, 0.1]);
    }
    expect(failures('G13')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G14 comparable tools (section 3)
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G14'))('G14 comparable tools: one curve, documented factors; edge evenness', () => {
    const hand: CutToolId[] = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle'];
    for (const tool of hand) {
      const f = scaleMod.TOOL_FACTOR[tool];
      for (const s of [0, 0.25, 0.5, 0.75]) {
        const curve = scaleMod.sharedCurve(s);
        const xs = SEEDS.map((seed) => m('ornament60', tool, s, seed));
        const ratio = avg(xs.map((x) => x.row.devRms)) / f.kDev / curve.devRmsMm;
        band('G14', `${tool} dev RMS / k_dev / curve`, s, ratio, [0.65, 1.5], { note: `(k_dev ${f.kDev}, vs ${xs[0].row.intended})` });
        let count = 0, L = 0;
        for (const x of xs) {
          const g = grossOf(x, tool, s);
          count += g.count;
          L += g.lengthMm;
        }
        const P = L / xs.length;
        const lambda = xs.length * scaleMod.grossCount(P, research(s), s) * f.kGross;
        band('G14', `${tool} gross count over ${xs.length} seeds (Poisson 95 %)`, s, count, poissonBand(lambda), { note: `(expected ${lambda.toFixed(1)})` });
      }
      // edge evenness: Daycare >= 2.5x Master, Kindergarten >= 2x Master, God-like <= .5x Master (torn, burned .8x)
      const ev = (s: number) => {
        const xs = SEEDS.slice(0, 3).map((seed) => m('ornament60', tool, s, seed));
        return { rough: avg(xs.map((x) => x.row.roughP95)), blotch: avg(xs.map((x) => x.row.blotchiness)) };
      };
      const d = ev(0), k = ev(0.25), ms = ev(0.75), g = ev(1);
      const godF = tool === 'torn' || tool === 'burned' ? 0.8 : 0.5;
      const abs = (a: { rough: number; blotch: number }, b: { rough: number; blotch: number }, key: 'rough' | 'blotch') =>
        ({ note: `(${a[key].toFixed(key === 'rough' ? 4 : 2)}${key === 'rough' ? ' mm' : ''} vs Master ${b[key].toFixed(key === 'rough' ? 4 : 2)})` });
      band('G14', `${tool} local roughness p95: Daycare / Master`, 0, d.rough / ms.rough, [2.5, I], abs(d, ms, 'rough'));
      band('G14', `${tool} blotchiness: Daycare / Master`, 0, d.blotch / ms.blotch, [2.5, I], abs(d, ms, 'blotch'));
      band('G14', `${tool} local roughness p95: Kindergarten / Master`, 0.25, k.rough / ms.rough, [2, I], abs(k, ms, 'rough'));
      band('G14', `${tool} blotchiness: Kindergarten / Master`, 0.25, k.blotch / ms.blotch, [2, I], abs(k, ms, 'blotch'));
      band('G14', `${tool} local roughness p95: God-like / Master`, 1, g.rough / ms.rough, [0, godF], abs(g, ms, 'rough'));
      band('G14', `${tool} blotchiness: God-like / Master`, 1, g.blotch / ms.blotch, [0, godF], abs(g, ms, 'blotch'));
    }
    expect(failures('G14')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G15 roughness and blade sharpness (sections 2.2, 2.3)
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G15'))('G15 roughness and blade', () => {
    for (const s of [0, 0.25, 0.5, 0.75]) {
      const r0 = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'scissors', s, seed, { roughness: 0 }));
      const r1 = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'scissors', s, seed, { roughness: 1 }));
      band('G15', 'scissors dev RMS rough 1 / rough 0 (rf 1.4 / .6)', s, avg(r1.map((x) => x.row.devHighPass)) / avg(r0.map((x) => x.row.devHighPass)), [1.4, I]);
    }
    {
      const a = sig(m('ornament60', 'scissors', 1, 101, { roughness: 0 }).run.cut), b = sig(m('ornament60', 'scissors', 1, 101, { roughness: 1 }).run.cut);
      truth('G15', 'God-like: roughness has no geometric effect', 1, a === b);
    }
    for (const s of [0, 0.25]) {
      const per100 = (paper: string) => {
        const xs = SEEDS.slice(0, 3).map((seed) => m('ornament60', 'scissors', s, seed, { paper }));
        const L = xs.reduce((a, x) => a + x.row.lengthMm, 0);
        return { chew: (100 * xs.reduce((a, x) => a + meta(x.run.cut, 'ev.chew'), 0)) / L, lips: xs.reduce((a, x) => a + (x.run.cut.flaps?.length ?? 0), 0) };
      };
      const news = per100('newspaper'), card = per100('cardstock');
      band('G15', 'dull blade: chews newspaper - cardstock per 100 mm', s, news.chew - card.chew, [1e-6, I], { info: !hasCutDebug });
      band('G15', 'dull blade: folded-over lips on newspaper (count, 3 seeds)', s, news.lips, [1, I], { info: !hasCutDebug });
    }
    for (const s of [0.75]) {
      const xs = SEEDS.map((seed) => m('ornament60', 'scissors', s, seed));
      const L = xs.reduce((a, x) => a + x.row.lengthMm, 0);
      band('G15', 'Master: chews per 100 mm (fresh blade)', s, (100 * xs.reduce((a, x) => a + meta(x.run.cut, 'ev.chew'), 0)) / L, [0, 0.05]);
    }
    expect(failures('G15')).toEqual([]);
  }, T);

  // -------------------------------------------------------------------------------------------------------------
  // G16 performance (section 8; old numbers: verify step 0 baselines, design G16)
  // -------------------------------------------------------------------------------------------------------------

  it.skipIf(!on('G16'))('G16 performance', async () => {
    const best = (fn: () => void, reps = 7) => {
      fn();
      let b = Infinity;
      for (let i = 0; i < reps; i++) {
        const t0 = performance.now();
        fn();
        b = Math.min(b, performance.now() - t0);
      }
      return b;
    };
    // tree 170 mm (perf.test): old .05 = 50 ms, 1 = 91 ms (research 1 = ladder .75; God-like is new)
    const t170 = tree170Src();
    for (const [s, old] of [[0.05, 50], [0.75, 91], [1, 91]] as const) {
      const src = { ...t170, look: { ...t170.look, cut: { ...t170.look.cut, skill: s } } };
      const ms = best(() => cutPiece(src, MM));
      band('G16', `tree 170 mm scissors (ms, <= 1.3 x old ${old})`, s, ms, [0, 1.3 * old]);
      // plan stage = the planner's 'p.*' step timings (p.holes = hole detection); best of 5 per key
      const tm: Record<string, number> = {};
      for (let i = 0; i < 5; i++) {
        runCut(src, MM, false);
        for (const [k, v] of Object.entries(lastCutTimings as Record<string, number>)) tm[k] = Math.min(tm[k] ?? Infinity, v);
      }
      const pk = Object.keys(tm).filter((k) => k.startsWith('p.') || k === 'plan');
      if (pk.length) {
        const plan = pk.reduce((a, k) => a + tm[k], 0);
        band('G16', 'plan stage on tree 170 (ms)', s, plan, [0, 4], { note: pk.map((k) => `${k} ${tm[k].toFixed(1)}`).join(', ') });
      }
      const hk = 'p.holes' in tm ? 'p.holes' : 'holes' in tm ? 'holes' : null;
      if (hk) band('G16', 'hole detection on tree 170 (ms)', s, tm[hk], [0, 2]);
    }
    // MERRY XMAS 20 mm <= 120 ms (all letters)
    for (const s of [0.25, 0.5, 0.75]) {
      const pieces = await letteringPieces('MERRY XMAS', 20, 'snip-block', 'scissors', s);
      const ms = best(() => {
        for (const p of pieces) cutPiece(p, MM);
      }, 3);
      band('G16', "'MERRY XMAS' 20 mm, all letters (ms)", s, ms, [0, 120]);
    }
    // 'Cut out' on the photo snowflake at Kindergarten / Master: <= 1.3 x old (node baselines, step 0: 25.1 / 37.9 ms)
    for (const [s, old] of [[0.25, 25.1], [0.75, 37.9]] as const) {
      const f = fixture('photoSnowflake', { tool: 'scissors', ladder: s, seed: 1, fillHoles: false });
      band('G16', `photo snowflake 'Cut out' (ms, <= 1.3 x old ${old})`, s, best(() => cutPiece(f.src, MM)), [0, 1.3 * old]);
    }
    for (const [s, old] of [[0.25, 30.9], [0.75, 41.9]] as const) {
      const f = fixture('holeCardTraced', { tool: 'scissors', ladder: s, seed: 1, fillHoles: false });
      band('G16', `hole card traced 'Cut out' (ms, <= 1.3 x old ${old})`, s, best(() => cutPiece(f.src, MM)), [0, 1.3 * old], { info: true });
      // local hole grids: <= .2 ms per hole on average (p.holeGrids / holes the plan cut)
      let grids = Infinity;
      for (let i = 0; i < 3; i++) {
        runCut(f.src, f.mm, false);
        const g = (lastCutTimings as Record<string, number>)['p.holeGrids'];
        if (Number.isFinite(g)) grids = Math.min(grids, g);
      }
      const nHoles = cutPiece(f.src, f.mm).rings.filter((r) => signedArea(r) < 0).length;
      if (Number.isFinite(grids) && nHoles > 0) band('G16', `local hole grids per hole, hole card 'Cut out' (ms, ${nHoles} holes)`, s, grids / nHoles, [0, 0.2]);
    }
    expect(failures('G16')).toEqual([]);
  }, T);
});

// ---------------------------------------------------------------------------------------------------------------
// helpers used above
// ---------------------------------------------------------------------------------------------------------------

/** Margin quantile (mm) of a run against its subject. */
function marginP(x: M, q: number): number {
  const subject = subjectOf(x.run, x.fx);
  const { intended } = intendedFor('scissors', x.run, x.fx.src);
  const e = edgeMetrics(x.run.cut, intended ?? { rings: subject }, subject, x.fx.mm, { marginMm: x.fx.marginMm });
  if (!e.margin) return NaN;
  return q <= 0.05 ? e.margin.p05 : q >= 0.95 ? e.margin.p95 : e.margin.p50;
}

/** Chord spans of a plan (mm between the ends of each PK_CHORD run). */
function chordSpansMm(plan: ScissorsPlan | undefined): number[] {
  if (!plan) return [];
  const out: number[] = [];
  for (const r of plan.rings) {
    const n = r.pts.length;
    let i = 0;
    while (i < n && r.kind[i] === PK_CHORD) i++;
    if (i === n) continue;
    for (let k = 0; k < n; k++) {
      const a = (i + k) % n;
      if (r.kind[a] !== PK_CHORD || r.kind[(a - 1 + n) % n] === PK_CHORD) continue;
      let b = a;
      while (r.kind[(b + 1) % n] === PK_CHORD && (b + 1) % n !== a) b = (b + 1) % n;
      const p = r.pts[(a - 1 + n) % n], q = r.pts[(b + 1) % n];
      out.push(Math.hypot(q[0] - p[0], q[1] - p[1]) / MM);
    }
  }
  return out;
}

/** Corner classes over 40 mm squares and the tree's convex tips at a level (all seeds). */
function cornersAt(s: number): { chopShareSquares: number; chopChord: number; chopAsym: number; mitred: number; round: number; chops: number } {
  let sq = 0, sqChop = 0, all = 0, mitred = 0, round = 0;
  const chords: number[] = [], asym: number[] = [];
  for (const name of ['square40', 'tree80']) {
    for (const seed of SEEDS) {
      const x = m(name, 'scissors', s, seed);
      const subject = subjectOf(x.run, x.fx);
      const corners = subjectCorners(subject, x.fx.mm).filter((c) => c.convex);
      const cls = cornerClasses(x.run.cut, corners, x.fx.marginMm, research(s), x.fx.mm);
      for (const c of cls) {
        all++;
        if (c.cls === 'mitre' || c.cls === 'flat') mitred++;
        if (c.cls === 'round') round++;
        if (name === 'square40') {
          sq++;
          if (c.cls === 'chop') {
            sqChop++;
            if (c.chordMm !== undefined) chords.push(c.chordMm);
            if (c.asymDeg !== undefined) asym.push(c.asymDeg);
          }
        }
      }
    }
  }
  return {
    chopShareSquares: sq ? sqChop / sq : NaN,
    chopChord: chords.length ? quantile(chords, 0.5) : NaN,
    chopAsym: asym.length ? quantile(asym, 0.5) : NaN,
    mitred: all ? mitred / all : NaN,
    round: all ? round / all : NaN,
    chops: sqChop,
  };
}

/** A slit whose two ends touch two different rings (an access slit). */
function isAccess(points: readonly Vec2[], cut: CutResult): boolean {
  if (points.length < 2) return false;
  const near = (p: Vec2) => {
    let best = -1, bd = Infinity;
    cut.rings.forEach((r, ri) => {
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
        if (d < bd) {
          bd = d;
          best = ri;
        }
      }
    });
    return bd <= 0.2 * MM ? best : -1;
  };
  const a = near(points[0]), b = near(points[points.length - 1]);
  return a >= 0 && b >= 0 && a !== b;
}

/** perf.test's 170 mm tree (scissors, m 2.5, roughness .2, fillHoles 'auto'). */
function tree170Src(): PieceSource {
  const pts = treePoly(170);
  const W = Math.ceil(170 * MM);
  const mask = maskFromRings([pts], W, W);
  return { key: 'main', mask, originX: -W / 2, originY: -W / 2, fill: { kind: 'color', color: '#2f8f46' }, look: lookFor('scissors', 0.5, { roughness: 0.2, fillHoles: 'auto', seed: 7 }), elevationMm: 0, seed: 1, marginMm: 2.5 };
}
