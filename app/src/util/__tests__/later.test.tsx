/** Parts of the page whose program is fetched after the first picture (util/later.tsx), and that the start does without them. */
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { later, laterCode, loadLater } from '../later';

describe('a part that comes later', () => {
  it('shows nothing until it is there, then itself at once, with no wait between', async () => {
    let asked = 0;
    const Window = later(async () => (asked++, (p: { name: string }) => <b>{p.name}</b>));
    expect(Window.there()).toBe(false);
    expect(asked).toBe(0);
    await Window.load();
    await Window.load();
    expect([asked, Window.there()]).toEqual([1, true]);
    expect(renderToString(<Window name="Export" />)).toBe('<b>Export</b>');
  });

  it('all are fetched one after the other in quiet moments; one that fails is asked for again', async () => {
    const log: string[] = [];
    let gone = true;
    const A = later(async () => (log.push('a'), () => null)), B = later(async () => { log.push('b'); if (gone) throw new Error('no helper'); return () => null; }), C = later(async () => (log.push('c'), () => null));
    await loadLater(async () => void log.push('quiet'));
    expect(log.join(' ')).toMatch(/quiet a quiet b quiet c$/);
    expect([A.there(), B.there(), C.there()]).toEqual([true, false, true]);
    gone = false;
    await B.load();
    expect(B.there()).toBe(true);
  });
});

describe('code that comes later', () => {
  it('is asked for once, also by several at a time, and with the parts of the page after the start', async () => {
    let asked = 0;
    const code = laterCode(async () => (asked++, { two: 2 }));
    expect(asked).toBe(0);
    await loadLater(async () => {});
    expect(asked).toBe(1);
    expect((await Promise.all([code(), code()])).map((m) => m.two)).toEqual([2, 2]);
    expect(asked).toBe(1);
  });

  it('what a hand reaches for first comes before the others', async () => {
    const log: string[] = [];
    later(async () => (log.push('window'), () => null));
    later(async () => (log.push('panel'), () => null), 'first');
    await loadLater(async () => {});
    expect(log).toEqual(['panel', 'window']);
  });
});

describe('what the first picture needs', () => {
  const files = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  /** Every file that is read before this one runs: along each import that is not only of types and not asked for later. */
  function neededBy(start: string): Map<string, string> {
    const by = new Map([[start, '']]), line = [start];
    const find = (from: string, to: string): string | undefined => {
      const at = new URL(to, `file://${from}`).pathname;
      return [at, `${at}.ts`, `${at}.tsx`, `${at}/index.ts`, `${at}/index.tsx`].find((f) => f in files);
    };
    for (const f of line)
      for (const m of files[f].matchAll(/^(?:import|export)\s+(?!type\b)(?:([^'"]*?)\s+from\s+)?['"](\.[^'"]+)['"]/gm)) {
        if (m[1] && /^\{[\s\S]*\}$/.test(m[1].trim()) && m[1].replace(/[{}\s]/g, '').split(',').filter(Boolean).every((n) => n.startsWith('type'))) continue;
        const g = find(f, m[2]);
        if (g && !by.has(g)) (by.set(g, f), line.push(g));
      }
    return by;
  }
  const roadIn = (by: Map<string, string>) => (f: string): string => { const r = [f]; while (by.get(r[0])) r.unshift(by.get(r[0])!); return r.join(' > '); };

  // (the size of the built files: tests/budget/first.mjs)
  it('the first page of a new browser is read without the card, the store, the kit or the drawing', () => {
    expect([...neededBy('/src/start.ts').keys()]).toEqual(['/src/start.ts', '/src/quick/firstView.ts']); // (it only asks which of the two to begin)
    const by = neededBy('/src/main.tsx'), road = roadIn(by);
    expect(by.has('/src/quick/AskPage.tsx')).toBe(true);
    const small = /^\/src\/(main\.tsx|diag\/(boot|install|log|session|startMark|buildInfo|rounding|still|stillDb|awake|plainError)\.ts|util\/random\.ts|fonts\/loadFonts\.ts|quick\/(AskPage\.tsx|view\.ts|firstView\.ts|text\.ts)|project\/lastCard\.ts|model\/skill\.ts|ui\/theme\/(dress|textures|themes)\.ts|ui\/kit\/(CutoutLetters\.tsx|paperGeometry\.ts))$/;
    expect([...by.keys()].filter((f) => !small.test(f)).map(road)).toEqual([]);
  });

  it('neither of the two a start can begin with does anything by being read: they share a built file, and the page was there twice', () => {
    for (const f of ['/src/main.tsx', '/src/program.tsx']) {
      expect(files[f], f).toMatch(/^export function run\(\): void \{$/m);
      expect(files[f].split('\n').filter((l) => /^\S.*(createRoot\(|\.render\()/.test(l)), f).toEqual([]);
    }
  });

  it('does not bring in the windows, the closed panes, what leaves and arrives, or the 3D scene', () => {
    const by = neededBy('/src/program.tsx'), road = roadIn(by);
    expect(by.size).toBeGreaterThan(500);
    const late = ['/src/ui/dialogs/NewProjectDialog.tsx', '/src/ui/dialogs/ExportDialog.tsx', '/src/ui/dialogs/AboutDialog.tsx', '/src/ui/ai/CuttingMat.tsx', '/src/ui/ai/GenerateDialog.tsx', '/src/ui/project/OpenProjectDialog.tsx', '/src/ui/panels/StylePanel.tsx', '/src/ui/panels/scene/ScenePanel.tsx', '/src/ui/panels/HistoryPanel.tsx', '/src/ui/ai/AssetsPanel.tsx', '/src/ui/references/ReferencesPanel.tsx', '/src/fx/overlay/DeleteFx.tsx', '/src/three/scene3d/build.ts', '/src/ui/pages/card3d/cardView.ts', '/src/raytrace/RayRenderer.ts',
      '/src/ui/panels/PropertiesPanel.tsx', '/src/ui/viewport/ContextMenu.tsx', '/src/ui/references/ReferenceLibrary.tsx', '/src/state/arrangeNow.ts', '/src/craftbox/sprites.ts', '/src/burn/work.ts', '/src/glitter/sim/runs.ts', '/src/glitter/sim2/liveRun.ts', '/src/build/inkRun.ts'];
    for (const f of late) {
      expect(f in files, f).toBe(true);
      expect(by.has(f) ? road(f) : 'later').toBe('later');
    }
  });
});
