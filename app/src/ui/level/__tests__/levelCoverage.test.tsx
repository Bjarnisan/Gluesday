/**
 * The level coverage runner (docs/SIMPLE_INTERFACE.md section 12, amendment A1): the lane-A half of the coverage test.
 *
 * Each surface's own lane writes ONE fixture file `surfaces/<surface>.tsx` exporting `surface: SurfaceFixture` (or
 * `surfaces: SurfaceFixture[]`, e.g. the Properties panel once per kind of piece). This runner finds them, renders each one
 * at All and at Simple as static markup (inside a LevelOverride) and applies the rules of coverageKit.ts.
 *
 * A GATE since 21 Dec 2026: every finding, every missing declaration and every surface of budgets.ts without a fixture fails.
 * When it fails, change the surface (declare the control, or move it behind the chip), not the ceiling: a ceiling goes up only
 * with the owner's OK. Surfaces waiting for that OK are listed in budgets.ts (`awaitingOwner`) and printed with LEVEL_COUNTS=1.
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

const modules = import.meta.glob<{ surface?: SurfaceFixture; surfaces?: SurfaceFixture[] }>('./surfaces/*.tsx', { eager: true });

/** The real surfaces: every `surfaces/<name>.tsx` not starting with "_". */
const fixtures: SurfaceFixture[] = Object.entries(modules)
  .filter(([path]) => !/\/_[^/]*$/.test(path))
  .flatMap(([, m]) => [...(m.surface ? [m.surface] : []), ...(m.surfaces ?? [])]);

/** `LEVEL_COUNTS=1 npx vitest run --silent=false <this file>` prints Simple of All per surface, `LEVEL_COUNTS=labels` also what each one shows at Simple. */
const countsMode = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.LEVEL_COUNTS;
const counts: string[] = [];

afterAll(() => {
  if (countsMode) {
    console.info(counts.join('\n'));
    for (const t of TARGETS) if (t.awaitingOwner) console.info(`${t.surface} is over its ceiling and waits for the owner: ${t.awaitingOwner.count} of ${t.simple}, ${t.awaitingOwner.why}`);
  }
});

describe('level coverage runner', () => {
  it('every fixture is a surface of budgets.ts, once', () => {
    const ids = fixtures.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length); // one fixture per surface
    for (const id of ids) expect(TARGETS.map((t) => t.surface), `fixture "${id}" is not a surface of budgets.ts`).toContain(id);
  });

  it('every surface of budgets.ts has a fixture', () => {
    const have = new Set(fixtures.map((f) => f.id));
    expect(TARGETS.filter((t) => !have.has(t.surface)).map((t) => t.surface)).toEqual([]);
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
        expect(findings.map((f) => `${f.surface} [${f.rule}] ${f.message}`)).toEqual([]);
      });
    }
  }

  it('declarations: nothing that was rendered above is missing a level or an id', () => {
    const missing = missingDeclarations();
    resetDeclarationWarnings({ echo: false });
    expect(missing).toEqual([]);
  });
});
