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
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {}, prefetchCapturePrograms: () => () => {}, primeGlitter: () => {} } }));
vi.mock('../../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});
// the reference library comes from the backend: a small one with real photos and renders
vi.mock('../../references/library', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../references/library')>();
  const categories = m.normalizeLibrary({
    categories: [
      { slug: 'torn', title: 'Torn paper', notes_md: 'How a tear looks.', images: [{ file: 'a.jpg', title: 'A tear', capture: 'photo', source_page: 'https://example.org' }, { file: 'b.jpg', title: 'A render', capture: 'render' }] },
      { slug: 'glue', title: 'Glue', images: [{ file: 'c.jpg', title: 'Glue stick', capture: 'scan' }] },
    ],
  });
  return { ...m, useLibrary: () => [{ status: 'ok' as const, categories }, () => {}] };
});

import { TARGETS, targetFor } from '../budgets';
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
/** `LEVEL_COUNTS=1 npx vitest run --silent=false <this file>` prints Simple of All per surface, `LEVEL_COUNTS=labels` also what each one shows at Simple. */
const countsMode = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.LEVEL_COUNTS;
const counts: string[] = [];
const report = (msg: string) => {
  if (WARN_MODE) warnings.push(msg);
};

afterAll(() => {
  if (countsMode) console.info(counts.join('\n'));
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
    for (const state of [{ name: '', render: fx.render }, ...(fx.also ?? [])]) {
      it(`surface ${fx.id}${state.name ? ` ${state.name}` : ''}: coverage, order, empty sections, budgets, disabled-by-hidden, chip vs fold, stranded settings`, () => {
        const render = (level: 'simple' | 'all') => renderToStaticMarkup(<LevelOverride level={level}>{state.render()}</LevelOverride>);
        let findings: Finding[];
        try {
          const r = analyzeSurface(fx, { simple: render('simple'), all: render('all') }, state.name === '');
          findings = r.findings;
          counts.push(`${fx.id}${state.name ? ` (${state.name})` : ''}: ${r.simpleCount} of ${r.allCount}, ceiling ${targetFor(fx.id)?.simple}`);
          if (countsMode === 'labels') counts.push(...r.simpleLabels.map((l) => `    ${l.slice(0, 90)}`));
        } catch (e) {
          findings = [{ surface: fx.id, rule: 'render', message: `could not render: ${(e as Error).message}` }];
        }
        const lines = findings.map((f) => `${f.surface} [${f.rule}] ${f.message}`);
        if (WARN_MODE) lines.forEach(report);
        else expect(lines).toEqual([]);
      });
    }
  }

  it('declarations: nothing that was rendered above is missing a level or an id (a warning now)', () => {
    const missing = missingDeclarations();
    if (!WARN_MODE) expect(missing).toEqual([]);
    else if (missing.length) report(`${missing.length} missing declaration(s): ${missing.slice(0, 12).join(' ; ')}${missing.length > 12 ? ' ...' : ''}`);
    resetDeclarationWarnings({ echo: false });
    expect(true).toBe(true);
  });
});
