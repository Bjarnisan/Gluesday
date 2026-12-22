/**
 * The keys of the glitter tool: J selects it, B blows while it is the active tool and does nothing under any other tool,
 * never while typing or with a modifier. (installShortcuts is driven with a fake window: no DOM library is installed.)
 * Also the wiring of the pour gesture in the viewport, read from its source.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, layerMatrix: () => new Float32Array(9), engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, whenIdle: async () => {}, setInteracting: () => {} } }));
vi.mock('../../ui/ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));

import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { installShortcuts } from '../../ui/viewport/shortcuts';
import { createProject } from '../../model/factory';
import { setGlitterEnv } from '../actions';
import { GLITTER_TEXT } from '../text';
import { readSrc } from '../../ui/panels/__tests__/readSources';
import { mat3Identity } from '../../render/glkit';

type Handler = (e: unknown) => void;
let handlers: Record<string, Handler> = {};
let off: () => void = () => {};

const key = (k: string, extra: Record<string, unknown> = {}) => {
  const e = { key: k, code: `Key${k.toUpperCase()}`, defaultPrevented: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, target: null, prevented: false, preventDefault() { (this as { prevented: boolean }).prevented = true; }, ...extra };
  handlers.keydown(e);
  return e as typeof e & { prevented: boolean };
};
const flush = () => new Promise((r) => setTimeout(r, 10));

beforeEach(() => {
  handlers = {};
  (globalThis as unknown as { window: unknown }).window = {
    addEventListener: (t: string, f: Handler) => void (handlers[t] = f),
    removeEventListener: () => {},
  };
  off = installShortcuts({ setSpace: () => {}, cancelGesture: () => false, pasteFiles: () => {} });
  useStore.getState().setProject(createProject());
  useStore.getState().setUi({ tool: 'select', status: 'Ready', dialog: null });
  useToolPrefs.getState().set({ glitterBusy: null, glitterStep: 'glue' });
  setGlitterEnv({ whenIdle: async () => {}, latest: () => undefined, matrix: () => mat3Identity() });
});
afterEach(() => {
  off();
  setGlitterEnv(null);
  delete (globalThis as { window?: unknown }).window;
});

describe('J and B', () => {
  it('J picks the glitter tool and puts its hint in the status line', () => {
    const e = key('j');
    expect(e.prevented).toBe(true);
    expect(useStore.getState().ui.tool).toBe('glitter');
    expect(useStore.getState().ui.status).toMatch(/blow/i);
  });

  it('B with the glitter tool opens the Blow step and blows (with no glitter on the card it says so)', async () => {
    useStore.getState().setUi({ tool: 'glitter' });
    const e = key('b');
    expect(e.prevented).toBe(true);
    expect(useToolPrefs.getState().glitterStep).toBe('blow');
    await flush();
    expect(useStore.getState().ui.status).toBe(GLITTER_TEXT.noGlitter);
    expect(useToolPrefs.getState().glitterBusy).toBeNull();
  });

  it('B under any other tool does nothing', async () => {
    for (const tool of ['select', 'pan', 'text', 'shape', 'lasso', 'tape', 'glue'] as const) {
      useStore.getState().setUi({ tool, status: 'Ready' });
      const e = key('b');
      expect(e.prevented, tool).toBe(false);
      await flush();
      expect(useStore.getState().ui.status, tool).toBe('Ready');
      expect(useStore.getState().ui.tool).toBe(tool);
    }
    expect(useToolPrefs.getState().glitterStep).toBe('glue');
  });

  it('B with Ctrl, Alt or Shift, held down (a repeat), or while typing is left alone', async () => {
    useStore.getState().setUi({ tool: 'glitter', status: 'Ready' });
    for (const extra of [{ ctrlKey: true }, { altKey: true }, { shiftKey: true }, { repeat: true }, { target: { tagName: 'INPUT', type: 'text' } }]) {
      key('b', extra);
      await flush();
      expect(useStore.getState().ui.status, JSON.stringify(extra)).toBe('Ready');
    }
    expect(useToolPrefs.getState().glitterStep).toBe('glue');
  });

  it('B does nothing while a dialog is open', async () => {
    useStore.getState().setUi({ tool: 'glitter', status: 'Ready', dialog: 'about' });
    key('b');
    await flush();
    expect(useStore.getState().ui.status).toBe('Ready');
  });

  it('a blow already running is not started again by a second B', async () => {
    useStore.getState().setUi({ tool: 'glitter', status: 'Ready' });
    useToolPrefs.getState().set({ glitterBusy: 'blow' });
    key('b');
    await flush();
    expect(useStore.getState().ui.status).toBe(GLITTER_TEXT.busyWait);
  });
});

describe('the pour gesture in the viewport (source)', () => {
  it('the glitter tool glues with white glue, never joins a glue layer of another type, and pours on release', async () => {
    const src = await readSrc('ui/viewport/Viewport.tsx');
    expect(src).toMatch(/startGlue\(p, 'pva'\)/);
    expect(src).toMatch(/const startGlue = \(p: Vec2, glueType\?: GlueTypeId\)/);
    expect(src).toMatch(/cur\.glue === glue\b/);
    expect(src).toMatch(/case 'pour': \{[\s\S]*?void pourGlitter\(\{ path: pointsToMm\(g\.points/);
    // a cancelled gesture (pointer lost, Esc) pours nothing
    expect(src).toMatch(/if \(!e\) return;\s*\n\s*const amount = dwellAmount/);
    // dropDrawing forgets a half drawn pour, and Esc ends in it
    expect(src).toMatch(/if \((?:k !== '\w+' && )*k !== 'pour'(?: && k !== '\w+')*\) return false;\s*\n\s*gesture\.current = null;/);
    expect(src).toMatch(/cancelGesture\(\) \{[\s\S]*?return dropDrawing\(\);\s*\n\s*\},/);
  });
});
