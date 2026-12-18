/**
 * The level coverage runner (docs/SIMPLE_INTERFACE.md section 12, amendment A1): the lane-A half of the coverage test.
 *
 * Each surface's own lane writes ONE fixture file `surfaces/<surface>.tsx` exporting `surface: SurfaceFixture` (or
 * `surfaces: SurfaceFixture[]`, e.g. the Properties panel once per kind of piece). This runner finds them, renders each one
 * at All and at Simple as static markup (inside a LevelOverride) and applies the rules of coverageKit.ts.
 *
 * WARN MODE: until the last surface has landed a finding is a console warning and the test passes. The step that makes
 * `level` and `id` required also sets WARN_MODE to false (and budgets.ts BUDGET_MODE to 'fail'): from then on every finding,
 * every missing declaration and every surface of budgets.ts without a fixture fails the build.
 *
 * Common mocks of the panel tests (engine, builder, ai actions, a store hook that reads the current state because zustand
 * renders its INITIAL state on the server) are installed here, once, for every fixture below.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    },
    configurable: true,
    writable: true,
  });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {} } }));
vi.mock('../../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { BUDGET_MODE, TARGETS } from '../budgets';
import { LevelOverride } from '../useInterfaceLevel';
import { missingDeclarations, resetDeclarationWarnings } from '../warn';
import { analyzeSurface, renderToStaticMarkup, type Finding, type SurfaceFixture } from './coverageKit';

/** Warnings now; flip to false together with the required `level` and `id` (see the header). */
const WARN_MODE = true;

const modules = import.meta.glob<{ surface?: SurfaceFixture; surfaces?: SurfaceFixture[] }>('./surfaces/*.tsx', { eager: true });

/** The real surfaces: every `surfaces/<name>.tsx` not starting with "_". */
const fixtures: SurfaceFixture[] = Object.entries(modules)
  .filter(([path]) => !/\/_[^/]*$/.test(path))
  .flatMap(([, m]) => [...(m.surface ? [m.surface] : []), ...(m.surfaces ?? [])]);

const warnings: string[] = [];
const report = (msg: string) => {
  if (WARN_MODE) warnings.push(msg);
};

afterAll(() => {
  if (warnings.length) console.warn(`[level coverage] ${warnings.length} finding(s) (warn mode):\n  - ${warnings.join('\n  - ')}`);
});

describe('level coverage runner', () => {
  it('finds the fixtures of the surfaces that have landed (none is required while the sweep is going on)', () => {
    const ids = fixtures.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length); // one fixture per surface
    for (const id of ids) expect(TARGETS.map((t) => t.surface), `fixture "${id}" is not a surface of budgets.ts`).toContain(id);
  });

  it('every surface of budgets.ts has a fixture (a warning now, a failure once the last surface has landed)', () => {
    const have = new Set(fixtures.map((f) => f.id));
    const missing = TARGETS.filter((t) => !have.has(t.surface)).map((t) => t.surface);
    if (!WARN_MODE) expect(missing).toEqual([]);
    else if (missing.length) report(`no fixture yet for: ${missing.join(', ')}`);
    expect(Array.isArray(missing)).toBe(true);
  });

  for (const fx of fixtures) {
    it(`surface ${fx.id}: coverage, order, empty sections, budgets, disabled-by-hidden, chip vs fold`, () => {
      const render = (level: 'simple' | 'all') => renderToStaticMarkup(<LevelOverride level={level}>{fx.render()}</LevelOverride>);
      let findings: Finding[];
      try {
        const r = analyzeSurface(fx, { simple: render('simple'), all: render('all') });
        findings = r.findings;
      } catch (e) {
        findings = [{ surface: fx.id, rule: 'render', message: `could not render: ${(e as Error).message}` }];
      }
      const line = (f: Finding) => `${f.surface} [${f.rule}] ${f.message}`;
      // budgets are a warning until budgets.ts BUDGET_MODE says 'fail', whatever the runner's own mode
      const soft = findings.filter((f) => f.rule === 'budget' && BUDGET_MODE === 'warn');
      const hard = findings.filter((f) => !soft.includes(f));
      if (WARN_MODE) findings.map(line).forEach(report);
      else {
        soft.map(line).forEach(report);
        expect(hard.map(line)).toEqual([]);
      }
      expect(Array.isArray(findings)).toBe(true);
    });
  }

  it('declarations: nothing that was rendered above is missing a level or an id (a warning now)', () => {
    const missing = missingDeclarations();
    if (!WARN_MODE) expect(missing).toEqual([]);
    else if (missing.length) report(`${missing.length} missing declaration(s): ${missing.slice(0, 12).join(' ; ')}${missing.length > 12 ? ' ...' : ''}`);
    resetDeclarationWarnings({ echo: false });
    expect(true).toBe(true);
  });
});
