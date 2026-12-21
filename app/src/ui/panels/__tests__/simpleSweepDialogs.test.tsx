/**
 * The Simple interface sweep of dialogs, flyouts and Letter colours (ledger UI-87, UI-89, UI-90): what renders at Simple and
 * at All settings, read from static markup (no DOM). Same approach as simpleSweep.test.tsx: basic rows at Simple, polish rows
 * behind the chip, All settings shows everything. Nothing a dialog needs to finish its job is hidden.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear() },
    configurable: true,
    writable: true,
  });
});

vi.mock('../../../engine/Engine', () => ({
  effectiveElevationMm: () => 0.15,
  engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {}, prefetchCapturePrograms: () => () => {} },
}));
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { LevelOverride } from '../../level/useInterfaceLevel';
import type { InterfaceLevel } from '../../level/levels';
import { createProject, createTextLayer } from '../../../model/factory';
import { LetterColors } from '../LetterColors';
import { Toolbar } from '../Toolbar';
import { ExportDialog } from '../../dialogs/ExportDialog';
import { NewProjectDialog } from '../../dialogs/NewProjectDialog';
import generateSrc from '../../ai/GenerateDialog.tsx?raw';
import matSrc from '../../ai/CuttingMat.tsx?raw';
import libSrc from '../../references/ReferenceLibrary.tsx?raw';
import logSrc from '../../diag/LogViewer.tsx?raw';
import crashNoteSrc from '../../diag/CrashNote.tsx?raw';
import sceneSrc from '../scene/ScenePanel.tsx?raw';
import layersSrc from '../LayersPanel.tsx?raw';
import toolbarSrc from '../Toolbar.tsx?raw';
import peekSrc from '../../level/PeekLink.tsx?raw';
import settingSrc from '../../level/Setting.tsx?raw';
import scopeSrc from '../../level/LevelScope.tsx?raw';
import levelsSrc from '../../level/levels.ts?raw';
import storeSrc from '../../level/levelStore.ts?raw';
import prefsSrc from '../../level/levelPrefs.ts?raw';
import useLevelSrc from '../../level/useInterfaceLevel.tsx?raw';
import registrySrc from '../../level/registry.ts?raw';

const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const at = (level: InterfaceLevel, el: ReactElement) => unescape(renderToStaticMarkup(<LevelOverride level={level}>{el}</LevelOverride>));
const has = (h: string, label: string) => h.includes(`>${label}<`) || h.includes(`aria-label="${label}"`);
const moreByScope = (all: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const m of all.matchAll(/data-level="more"[^>]*data-level-scope="([^"]+)"/g)) out[m[1]] = (out[m[1]] ?? 0) + 1;
  return out;
};

beforeEach(() => {
  useStore.getState().setProject(createProject(), { resetHistory: true });
  useStore.getState().setUi({ tool: 'select' });
});

describe('Letter colours (UI-85, UI-87)', () => {
  it('Simple: the letters, presets, mode and Shuffle / One colour; the palette editor and Clear behind the chip', () => {
    const p = createProject();
    const layer = createTextLayer(p, 'MERRY');
    const el = <LetterColors project={p} layer={layer} />;
    const s = at('simple', el);
    const a = at('all', el);
    for (const l of ['Palette', 'How letters get their colour', 'Shuffle', 'One colour…']) expect(has(s, l), l).toBe(true);
    expect(s).toContain('aria-label="Colour of each letter"');
    expect(s).not.toContain('class="pp-palette"');
    expect(has(s, 'Clear')).toBe(false);
    expect(a).toContain('class="pp-palette"');
    expect(has(a, 'Clear')).toBe(true);
    expect(moreByScope(a)['text-colors']).toBe(2);
  });
});

describe('Tool flyouts (UI-87)', () => {
  it('every flyout shows all of its options at Simple (the active tool\'s options are basic)', () => {
    const cases: [string, string[]][] = [
      ['shape', ['Paper colour']],
      ['lasso', ['Paper colour']],
      ['tape', ['Kind of tape', 'Colour']],
      ['glue', ['Glue', 'Brush size']],
    ];
    for (const [tool, labels] of cases) {
      useStore.getState().setUi({ tool: tool as never });
      const s = at('simple', <Toolbar />);
      const a = at('all', <Toolbar />);
      for (const l of labels) {
        expect(s.includes(l), `${tool}: ${l} at Simple`).toBe(true);
        expect(a.includes(l), `${tool}: ${l} at All`).toBe(true);
      }
    }
  });
});

describe('Dialogs (UI-87)', () => {
  it('Export: file name, format, size and the Export button are basic at both levels; JPEG quality is `more` (alone, so it still shows)', () => {
    for (const level of ['simple', 'all'] as const) {
      const h = at(level, <ExportDialog />);
      for (const l of ['Format', 'Size']) expect(h.includes(`>${l}<`), `${l} at ${level}`).toBe(true);
      expect(h).toContain('File name');
      expect(h).toContain('Export PNG');
      expect(h).toContain('1× · ');
    }
  });

  it('New card: name, your own photo, size, style and Start cutting are basic at both levels; paper and the start mode are behind the chip (budget 8, firstcard.mjs)', () => {
    for (const level of ['simple', 'all'] as const) {
      const h = at(level, <NewProjectDialog />);
      for (const l of ['Card name', 'Start from my own photo', 'Card size', 'Style', 'Start cutting']) expect(h.includes(l), `${l} at ${level}`).toBe(true);
    }
    // moved behind the chip to keep the dialog under its ceiling; All settings still shows them (the photo start is out: the owner asked)
    const s = at('simple', <NewProjectDialog />);
    const a = at('all', <NewProjectDialog />);
    for (const l of ['Card paper', 'New cards start in']) {
      expect(s.includes(l), `${l} hidden at Simple`).toBe(false);
      expect(a.includes(l), `${l} at All settings`).toBe(true);
    }
    expect(moreByScope(a)['dialog:new-card']).toBeGreaterThanOrEqual(2);
  });
});

describe('Dialogs: declared in source (the heavy ones are not rendered here)', () => {
  it('Make a picture with AI: the seed, new-seed and extras rows are `more`; subject, style, shape, quality, count and Make it are not', () => {
    const src = generateSrc;
    expect(src).toContain('<LevelScope id="dialog:generate"');
    expect(src.match(/<Setting level="more">/g)?.length).toBe(3);
    // the hidden values still reach the request: the request is built from state, not from what is on screen
    expect(src).toContain('seed: useSeed');
    expect(src).toContain('negative: built.negative');
  });
  it('Cutting mat: smoothing and the view colour are `more`; selection, brush, cut tool, margin, skill, paper and the commit button are not', () => {
    const src = matSrc;
    expect(src).toContain('<LevelScope id="dialog:mat-touchup"');
    expect(src.match(/<Setting level="more">/g)?.length).toBe(2);
  });
});

describe('Simple is not a skill gate (UI-90)', () => {
  it('the level kit never imports the skill model', () => {
    const files: Record<string, string> = { 'Setting.tsx': settingSrc, 'LevelScope.tsx': scopeSrc, 'levels.ts': levelsSrc, 'levelStore.ts': storeSrc, 'levelPrefs.ts': prefsSrc, 'useInterfaceLevel.tsx': useLevelSrc, 'registry.ts': registrySrc };
    for (const [f, src] of Object.entries(files)) expect(src, f).not.toMatch(/from '[^']*(skill|SKILL)[^']*'/);
  });
});

describe('Reference library, Crash log, Warmth link (UI-83, UI-87), read from source', () => {
  it('the full-screen Reference library declares its scope: filter and Reload basic, "Real photos only" all (kept while on)', () => {
    expect(libSrc).toContain('id="dialog:references"');
    expect(libSrc).toMatch(/<Setting level="all" keepWhen=\{realOnly\}>\s*<RealOnlyToggle/);
    expect(libSrc).toMatch(/<Setting level="simple">\s*<TextInput/);
    expect(libSrc).toMatch(/<Setting level="simple">\s*<Button variant="plain" icon="refresh"/);
  });
  it('the Crash log keeps Copy all, Save as .txt and Close basic; session, filter and refresh are behind the chip; file and helper-log rows are all', () => {
    expect(logSrc).toContain('id="dialog:crash-log"');
    expect(logSrc).toMatch(/<Setting level="simple">\s*<Button icon="duplicate"/);
    expect(logSrc).toMatch(/<Setting level="simple">\s*<Button icon="download"/);
    expect((logSrc.match(/<Setting level="more">/g) ?? []).length).toBe(4);
    expect((logSrc.match(/<Setting level="all"/g) ?? []).length).toBe(3);
    expect(logSrc).toContain('<MoreSettings />');
  });
  it('the crash note keeps its answer buttons basic; the older-copy, go-back-further, other-autosave and throw-away links are behind the chip (UI-87)', () => {
    expect(crashNoteSrc).toContain('id="dialog:crash-note"');
    expect(crashNoteSrc).toMatch(/<Setting level="simple">\s*<div className="dg-note-actions">/);
    expect((crashNoteSrc.match(/<Setting level="more">/g) ?? []).length).toBe(5);
    expect(crashNoteSrc).toContain('<MoreSettings />');
  });
  it('the Warmth "device decides" note links to the hidden White balance (the Mood scope)', () => {
    expect(sceneSrc).toMatch(/<PeekLink scope="scene-mood">change in White balance<\/PeekLink>/);
    expect(sceneSrc).toContain('id="scene-mood"');
  });
});

describe('Peek links for explained state (UI-83, UI-91), read from source', () => {
  it('the lamp note (a camera or scanner replaces the lights) links to the hidden Lights and Room chips', () => {
    expect(sceneSrc).toMatch(/<LampNote [^>]*scope="scene-lights" linkText="show my lights" \/>/);
    expect(sceneSrc).toMatch(/<LampNote [^>]*scope="scene-room" linkText="show my room" \/>/);
    expect(sceneSrc).toMatch(/<PeekLink scope=\{props\.scope\}>\{props\.linkText\}<\/PeekLink>/);
    expect(sceneSrc).toContain('id="scene-lights"');
    expect(sceneSrc).toContain('id="scene-room"');
  });
  it('the layer lock and the tool strip are never level-declared, so no hidden-cause note (and no link) is needed for them', () => {
    expect(layersSrc).not.toMatch(/<Setting\b/);
    expect(toolbarSrc).not.toMatch(/<Setting level="(more|all)"/);
  });
  it('the link is drawn only while its chip is closed and not at All; opening is session-only', () => {
    expect(peekSrc).toMatch(/level === 'all' \|\| open/);
    expect(peekSrc).toMatch(/peeked\.has\(props\.scope\)/);
    expect(peekSrc).toContain('peek(props.scope, true)');
  });
});
