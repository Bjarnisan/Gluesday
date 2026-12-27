/**
 * The status bar, the menus' focus handling and the plain-words sweep over the AI, dialog, project, reference,
 * log, theme and menu UI files.
 * - the status bar has no zoom group (one zoom control: the viewport's), only the message is a live
 *   region, and the AI tooltip names parts in plain words (no model names, no start.bat);
 * - menus take the focus when they open (a sheet that mounts hidden tries again two frames later),
 *   Up from the sheet goes to the last item, Escape gives the focus back to the menu title;
 * - the reference library takes, traps and returns the focus; hints show on keyboard focus;
 * - no "start.bat" and no "kid-craft" in those UI files.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data };
});

const ai = vi.hoisted(() => ({ status: { state: 'offline', health: null, checkedAt: 0, message: '' } as { state: string; health: unknown; checkedAt: number; message: string } }));
vi.mock('../../ai/useAiStatus', () => ({ useAiStatus: () => ai.status }));
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { StatusBar } from '../StatusBar';
import { NotepadMenu } from '../NotepadMenu';

type Fs = { readFileSync(p: string, e: 'utf8'): string; readdirSync(p: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[] };
async function fsAndSrc(): Promise<{ fs: Fs; src: string }> {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs;
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
  return { fs, src: cwd.endsWith('/src') ? cwd : cwd + '/src' };
}
async function readSrc(rel: string): Promise<string> {
  const { fs, src } = await fsAndSrc();
  return fs.readFileSync(`${src}/${rel}`, 'utf8');
}

beforeEach(() => {
  storage.data.clear();
  useStore.getState().setProject(createProject(), { resetHistory: true });
  useStore.getState().setUi({ status: 'Ready', busy: null });
});

/** The title attribute of the AI chip in the markup (HTML-unescaped). */
function aiTip(html: string): string {
  const m = /<button type="button" class="pk-status-chip pk-ai[^"]*" title="([^"]*)"/.exec(html);
  return (m?.[1] ?? '').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#10;|&#xA;/gi, '\n');
}

describe('StatusBar (R37-R39)', () => {
  it('has no zoom group', () => {
    const html = renderToStaticMarkup(<StatusBar />);
    expect(html).not.toMatch(/pk-status-zoom|pk-zoom-btn|pk-zoom-val/);
    expect(html).not.toMatch(/Zoom (in|out)/);
  });

  it('only the message is a live region', () => {
    const html = renderToStaticMarkup(<StatusBar />);
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toMatch(/<div class="pk-status-msg" role="status" aria-live="polite">/);
    expect(html).toMatch(/<div class="statusbar pk-statusbar">/);
  });

  it('offline tooltip: restart Gluesday, no start.bat', () => {
    ai.status = { state: 'offline', health: null, checkedAt: 1, message: '' };
    const tip = aiTip(renderToStaticMarkup(<StatusBar />));
    expect(tip).toContain('Restart Gluesday');
    expect(tip).not.toMatch(/start\.bat/);
  });

  it('online tooltip: plain part names and where it runs, no model names', () => {
    ai.status = {
      state: 'online',
      checkedAt: 1,
      message: '',
      health: { ok: true, device: 'cpu', gpu: null, models: { segment: { available: true, loaded: false, name: 'XYZ-model' }, generate: { available: false, loaded: false, name: 'GEN-model' } } },
    };
    const tip = aiTip(renderToStaticMarkup(<StatusBar />));
    expect(tip).toContain('Running on the processor');
    expect(tip).toContain('Cut-out helper (click to select): ready');
    expect(tip).toContain('Picture maker: not installed');
    expect(tip).not.toMatch(/XYZ-model|GEN-model|segment:|Device:/);
  });

  it('a helper that is getting ready: no word yet about where it runs', () => {
    ai.status = {
      state: 'online',
      checkedAt: 1,
      message: '',
      health: { ok: true, device: 'cpu', gpu: null, warmup: { done: false }, models: { segment: { available: true, loaded: false, warming: true, name: '' } } },
    };
    const html = renderToStaticMarkup(<StatusBar />), tip = aiTip(html);
    expect(html).toContain('AI warming up…');
    expect(tip).toContain('getting ready');
    expect(tip).not.toMatch(/Running on|: ready/);
  });
});

describe('NotepadMenu focus (R40-R41)', () => {
  it('the sheet can hold the focus and carries a name', () => {
    const html = renderToStaticMarkup(<NotepadMenu items={[{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }]} seed="t" onClose={() => {}} ariaLabel="File" />);
    expect(html).toMatch(/role="menu" tabindex="-1" aria-label="File"/);
  });

  it('takes the focus on open (again two frames later), Up from the sheet goes to the last item, Escape goes back to the title', async () => {
    const src = await readSrc('ui/menus/NotepadMenu.tsx');
    expect(src).toMatch(/requestAnimationFrame\(\(\) => \(r2 = requestAnimationFrame\(grab\)\)\)/);
    expect(src).toMatch(/if \(props\.autoFocus\) focusItem\(el, 0\);\s*else el\.focus\(\{ preventScroll: true \}\);/);
    expect(src).toMatch(/items\[idx < 0 \? items\.length - 1 :/);
    expect(src).toMatch(/closest\('\.pk-topmenu'\)\?\.querySelector<HTMLElement>\('\.pk-topmenu-btn'\)/);
    // the title button class it looks for is the one MenuBar renders
    expect(await readSrc('ui/menus/MenuBar.tsx')).toMatch(/className="pk-topmenu-btn"/);
  });
});

describe('focus and hints (R32, R35)', () => {
  it('the reference library takes the focus, traps Tab and gives the focus back', async () => {
    const src = await readSrc('ui/references/ReferenceLibrary.tsx');
    expect(src).toMatch(/<div ref=\{box\} tabIndex=\{-1\} className="pp-lib"[^>]*onKeyDown=\{trapTab\}/);
    expect(src).toMatch(/prev\.focus\(\{ preventScroll: true \}\)/);
    expect(src).toMatch(/if \(e\.key !== 'Tab' \|\| lightbox != null/);
  });

  it('hints also show on keyboard focus, without hiding the title from screen readers', async () => {
    const src = await readSrc('ui/theme/TooltipLayer.tsx');
    expect(src).toMatch(/addEventListener\('focusin', focusIn, true\)/);
    expect(src).toMatch(/addEventListener\('focusout', focusOut, true\)/);
    expect(src).toMatch(/:focus-visible/);
    expect(src).toMatch(/const text = viaFocus \? tipText\(t\) : park\(t\);/);
    expect(src).toMatch(/if \(e\.key !== 'Tab' && e\.key !== 'Shift'\) hide\(\);/);
  });
});

describe('plain words in the AI, dialog, project, reference, log, theme and menu UI files', () => {
  const FILES_UNDER = ['ui/ai', 'ui/dialogs', 'ui/project', 'ui/references', 'ui/diag', 'ui/theme'];
  const SINGLE = ['ui/menus/StatusBar.tsx', 'ui/menus/NotepadMenu.tsx', 'ui/menus/menus.css', 'ui/viewport/Overlay.tsx', 'ui/viewport/EngineStatus.tsx', 'ui/viewport/EmptyState.tsx', 'ui/viewport/viewport.css'];
  // checked by their own tests
  const NOT_MINE = /\/(StyleThumb|NewProjectDialog)\.tsx$/;

  async function files(): Promise<string[]> {
    const { fs, src } = await fsAndSrc();
    const out: string[] = [];
    const walk = (rel: string) => {
      for (const d of fs.readdirSync(`${src}/${rel}`, { withFileTypes: true })) {
        const p = `${rel}/${d.name}`;
        if (d.isDirectory()) {
          if (d.name !== '__tests__') walk(p);
        } else if (/\.(tsx?|css)$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) && !NOT_MINE.test(p)) out.push(p);
      }
    };
    FILES_UNDER.forEach(walk);
    return [...out, ...SINGLE];
  }

  it('no start.bat and no kid-craft', async () => {
    const list = await files();
    expect(list.length).toBeGreaterThan(30);
    const bad: string[] = [];
    for (const f of list) {
      const t = await readSrc(f);
      if (/start\.bat/.test(t)) bad.push(`${f}: start.bat`);
      if (/kid-craft/i.test(t)) bad.push(`${f}: kid-craft`);
    }
    expect(bad).toEqual([]);
  });
});
