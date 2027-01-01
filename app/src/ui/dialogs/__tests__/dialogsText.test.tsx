/**
 * Dialog wording and behaviour, rendered to static markup.
 * - About: two Alt rows that read differently, no "kid", no "Generate asset";
 * - AI status: one shared status, friendly part names, raw model names only in "Details";
 * - Export: plain JPEG ends, the old result clears when a setting changes;
 * - the save prompt / confirm sheets answer Escape themselves (capture phase), so the dialog
 *   underneath stays open; My cards has an icon and no start.bat.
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

// the shared AI status, set per test
const ai = vi.hoisted(() => ({ status: { state: 'offline', health: null, checkedAt: 0, message: '' } as { state: string; health: unknown; checkedAt: number; message: string } }));
vi.mock('../../ai/useAiStatus', () => ({ useAiStatus: () => ai.status }));
vi.mock('../../../ai/status', () => ({ refreshAiStatus: () => Promise.resolve(ai.status), isWarming: () => false, getAiStatus: () => ai.status }));
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { AboutDialog } from '../AboutDialog';
import { AI_PART_NAMES, AiStatusDialog } from '../AiStatusDialog';
import { ExportDialog } from '../ExportDialog';

async function readSrc(rel: string): Promise<string> {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string, e: 'utf8'): string };
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
  const src = cwd.endsWith('/src') ? cwd : cwd + '/src';
  return fs.readFileSync(`${src}/${rel}`, 'utf8');
}

beforeEach(() => {
  storage.data.clear();
  useStore.getState().setProject(createProject(), { resetHistory: true });
});

describe('About (R22-R24)', () => {
  it('two Alt rows that read differently; no "kid", no "Generate asset"', () => {
    const html = renderToStaticMarkup(<AboutDialog />);
    // (the licence asks for it: whose it is, which licence, no warranty, where the source is)
    for (const said of ['Copyright', 'GNU Affero General Public License, version 3', 'without any warranty', 'github.com/Bjarnisan/Gluesday']) expect(html).toContain(said);
    expect(html).toContain('Hold Alt, then drag');
    expect(html).toContain('Press Alt during a drag');
    expect(html).toContain('No snapping to the card edges, centre or other pieces');
    expect(html).not.toMatch(/\bkid\b/i);
    expect(html).not.toMatch(/Generate asset/);
    expect(html).toContain('Make a picture with AI…');
    expect(html).toContain('Reference library');
  });

  it('the footer button opens the library itself', async () => {
    const src = await readSrc('ui/dialogs/AboutDialog.tsx');
    expect(src).toMatch(/close\(\);\s*openReferenceLibrary\(\);/);
  });
});

describe('AI status (R20-R21)', () => {
  it('offline: tells the user to restart Gluesday, no start.bat', () => {
    ai.status = { state: 'offline', health: null, checkedAt: 0, message: '' };
    const html = renderToStaticMarkup(<AiStatusDialog />);
    expect(html).not.toMatch(/start\.bat/);
    expect(html).toContain('Restart Gluesday');
    expect(html).toContain('Make a picture with AI');
    expect(html).not.toMatch(/Generate asset/);
  });

  it('online: friendly part names; the raw model names only inside the folded Details', () => {
    ai.status = {
      state: 'online',
      checkedAt: 1,
      message: '',
      health: {
        ok: true,
        device: 'cuda',
        gpu: 'Some GPU 9000',
        models: {
          segment: { available: true, loaded: true, name: 'XYZ-model', note: 'segmentation note' },
          matting: { available: true, loaded: false, name: 'MATTE-model' },
          generate: { available: false, loaded: false, name: 'GEN-model' },
        },
      },
    };
    const html = renderToStaticMarkup(<AiStatusDialog />);
    const details = html.indexOf('<details');
    expect(details).toBeGreaterThan(0);
    for (const raw of ['XYZ-model', 'MATTE-model', 'GEN-model', 'Some GPU 9000', 'segmentation note']) {
      expect(html.indexOf(raw), raw).toBeGreaterThan(details);
    }
    const shown = html.slice(0, details);
    expect(shown).toContain(AI_PART_NAMES.segment);
    expect(shown).toContain(AI_PART_NAMES.matting);
    expect(shown).toContain(AI_PART_NAMES.generate);
    expect(shown).toContain('running on the graphics card');
    expect(shown).toContain('not installed');
    expect(shown).not.toMatch(/segmentation|matting\)|\(image model\)/);
  });

  it('reads the one shared status (no second health poll)', async () => {
    const src = await readSrc('ui/dialogs/AiStatusDialog.tsx');
    expect(src).not.toMatch(/useAiHealth/);
    expect(src).toMatch(/useAiStatus\(\)/);
    expect(src).toMatch(/refreshAiStatus\(\)/);
  });
});

describe('Export (R25-R27)', () => {
  it('asks what it is for first; then the file name box and the export button', () => {
    expect(renderToStaticMarkup(<ExportDialog />)).toContain('What is it for?');
    const html = renderToStaticMarkup(<ExportDialog initialChoice="picture" />);
    expect(html).toContain('File name');
    expect(html).toContain('Export PNG');
  });

  it('plain JPEG ends, autofocus on the name, the old result clears on a change', async () => {
    const src = await readSrc('ui/dialogs/ExportDialog.tsx');
    expect(src).toMatch(/ends=\{\['Smaller file', 'Sharper'\]\}/);
    expect(src).not.toMatch(/'smaller', 'sharper'/);
    expect(src).toMatch(/useEffect\(\(\) => setResult\(null\), \[settingsKey\]\)/);
    expect(src).toMatch(/const settingsKey = JSON\.stringify\(\[choice, options, name\]\)/);
    expect(src).toMatch(/<TextInput value=\{name\}.* autoFocus\b.*\/>/);
  });
});

describe('project overlays and Open (R28-R31)', () => {
  it('the prompt and the confirm answer Escape in the capture phase', async () => {
    const src = await readSrc('ui/project/overlays.tsx');
    const prompt = src.slice(src.indexOf('function PromptBox'), src.indexOf('function ConfirmBox'));
    const confirm = src.slice(src.indexOf('function ConfirmBox'), src.indexOf('function RestoreNote'));
    expect(prompt).toMatch(/addEventListener\('keydown', k, true\)/);
    expect(prompt).toMatch(/removeEventListener\('keydown', k, true\)/);
    expect(prompt).toMatch(/e\.key !== 'Escape'[\s\S]*e\.stopPropagation\(\);[\s\S]*finish\(null\)/);
    expect(confirm).toMatch(/addEventListener\('keydown', k, true\)/);
    expect(confirm).toMatch(/e\.key === 'Escape'[\s\S]*e\.stopPropagation\(\);[\s\S]*finish\(false\)/);
  });

  it('the lightbox is two rows: the print shrinks, the action bar keeps its place', async () => {
    const css = await readSrc('ui/project/project.css');
    expect(css).toMatch(/\.pp-lightbox \{[^}]*display: grid; grid-template-rows: minmax\(0, 1fr\) auto;/);
    expect(css).toMatch(/\.pp-lightbox-photo \{[^}]*max-height: 100%;/);
    expect(css).toMatch(/\.pp-lightbox-cap \{[^}]*overflow-y: auto;/);
  });

  it('My cards: an icon, and no start.bat', async () => {
    const src = await readSrc('ui/project/OpenProjectDialog.tsx');
    expect(src).toMatch(/title="My cards"\s*icon="open"/);
    expect(src).not.toMatch(/start\.bat/);
    expect(src).toMatch(/Restart Gluesday to see them/);
  });
});
