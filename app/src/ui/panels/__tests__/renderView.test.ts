/**
 * The Render view switch (gate G14): ui.renderOn is UI state (default on, ?render=0|1, remembered in localStorage 'gluesday.renderView' (RND-043), never in
 * the project or the undo history); toggleRenderView and its status texts; Render-tab edits turn it back on, Paper
 * edits do not; the R key toggles it, but not while typing, with a dialog open, or with Ctrl / Alt / Shift / Meta.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A recording localStorage, installed before the store module loads (it reads the UI theme at load).
const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const log = { get: [] as string[], set: [] as string[] };
  const fake = {
    getItem: (k: string) => {
      log.get.push(k);
      return data.has(k) ? data.get(k)! : null;
    },
    setItem: (k: string, v: string) => {
      log.set.push(k);
      data.set(k, String(v));
    },
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data, log };
});

import { initialRenderOn, useStore } from '../../../state/store';
import { createProject, createTextLayer } from '../../../model/factory';
import { RENDER_VIEW_OFF_STATUS, RENDER_VIEW_ON_STATUS, renderViewMenuItem, setRenderView, toggleRenderView } from '../../menus/actions';
import { RENDER_SWITCH_HINT, WORK_LIGHT_TAG, renderSwitchProps } from '../../viewport/ViewControls';
import { RENDER_VIEW_AUTO_ON_STATUS, RENDER_VIEW_AUTO_ON_SUFFIX, applyScenePreset, editScene, lightKey, resetScene, setCapture, setLight, setPaperLook } from '../scene/sceneOps';
import { installShortcuts } from '../../viewport/shortcuts';

const st = () => useStore.getState();

beforeEach(() => {
  st().setProject(createProject(), { resetHistory: true });
  st().setUi({ renderOn: true, status: 'Ready', dialog: null });
  storage.log.set.length = 0;
});

describe('state', () => {
  it('starts on (no ?render parameter, and no window in Node)', () => {
    expect(initialRenderOn(null)).toBe(true);
    expect(initialRenderOn('')).toBe(true);
    expect(initialRenderOn('?demo=1&ids=fixed')).toBe(true);
    // the store was created with it on (vitest has no location)
    expect(useStore.getInitialState().ui.renderOn).toBe(true);
  });

  it('?render=0 starts it off, ?render=1 on', () => {
    expect(initialRenderOn('?render=0')).toBe(false);
    expect(initialRenderOn('?demo=1&render=0&ids=fixed')).toBe(false);
    expect(initialRenderOn('?render=1')).toBe(true);
    expect(initialRenderOn('?render=1&demo=1')).toBe(true);
  });

  it('RND-043: is remembered between sessions in one localStorage key; a fresh browser starts on', () => {
    expect(initialRenderOn('', null)).toBe(true); // nothing stored: on
    setRenderView(false);
    expect(storage.data.get('gluesday.renderView')).toBe('0');
    expect(initialRenderOn('')).toBe(false); // the next session reads it back
    setRenderView(true);
    expect(storage.data.get('gluesday.renderView')).toBe('1');
    expect(initialRenderOn('')).toBe(true);
    expect(initialRenderOn('?render=0')).toBe(false); // the URL parameter wins
    expect(initialRenderOn('?render=1', false)).toBe(true);
    expect(initialRenderOn('', false)).toBe(false);
    expect([...storage.data.keys()].filter((k) => /render/i.test(k))).toEqual(['gluesday.renderView']);
  });
  it('is not part of the project (nor of its saved JSON)', () => {
    setRenderView(false);
    const json = JSON.stringify(st().project);
    expect(json).not.toMatch(/renderOn/);
    expect('renderOn' in st().project).toBe(false);
  });
});

describe('toggleRenderView', () => {
  it('flips ui.renderOn with a status note, adds no undo step and leaves the project untouched', () => {
    st().updateProject((d) => void (d.name = 'Edited'), { label: 'Rename card' });
    const project = st().project;
    const past = st().past.length;
    const future = st().future.length;
    const dirty = st().dirty;
    toggleRenderView();
    expect(st().ui.renderOn).toBe(false);
    expect(st().ui.status).toBe(RENDER_VIEW_OFF_STATUS);
    expect(st().ui.status).toBe('Render view off: plain work light (R turns it back on)');
    expect(st().project).toBe(project);
    expect(st().past.length).toBe(past);
    expect(st().future.length).toBe(future);
    expect(st().dirty).toBe(dirty);
    toggleRenderView();
    expect(st().ui.renderOn).toBe(true);
    expect(st().ui.status).toBe(RENDER_VIEW_ON_STATUS);
    expect(st().ui.status).toBe('Render view on');
    expect(st().project).toBe(project);
    expect(st().past.length).toBe(past);
    // undo undoes the rename (the last edit), never the switch
    st().undo();
    expect(st().project.name).not.toBe('Edited');
    expect(st().ui.renderOn).toBe(true);
  });

  it('setRenderView to the current state changes nothing (no status either)', () => {
    setRenderView(true);
    expect(st().ui.status).toBe('Ready');
    setRenderView(false);
    expect(st().ui.renderOn).toBe(false);
  });
});

describe('Render tab edits turn the Render view back on', () => {
  it('a light edit turns it on; Ctrl+Z then undoes the edit and the view stays on', () => {
    setRenderView(false);
    const before = st().project;
    setLight('key', { kelvin: 3000 }, 'Light colour', lightKey('key', 'kelvin'));
    expect(st().ui.renderOn).toBe(true);
    expect(st().ui.status).toBe(RENDER_VIEW_AUTO_ON_STATUS);
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Light colour');
    st().undo();
    expect(st().project.lighting).toEqual(before.lighting);
    expect(st().ui.renderOn).toBe(true);
  });

  it('a camera edit and a section reset turn it on', () => {
    setRenderView(false);
    setCapture({ mode: 'clean' }, 'Camera: Clean');
    expect(st().ui.renderOn).toBe(true);
    setRenderView(false);
    resetScene('camera');
    expect(st().ui.renderOn).toBe(true);
  });

  it('Paper edits (texture, handling marks, Paper to style) leave it off: they show in the work light', () => {
    setRenderView(false);
    setPaperLook({ paperTexture: 0.4 }, 'Paper texture', 'scene:paper:tex');
    expect(st().project.finish.paperTexture).toBe(0.4);
    expect(st().ui.renderOn).toBe(false);
    setPaperLook({ handling: 0.9 }, 'Handling marks', 'scene:paper:hand');
    expect(st().ui.renderOn).toBe(false);
    resetScene('paper');
    expect(st().ui.renderOn).toBe(false);
    expect(st().ui.status).toBe(RENDER_VIEW_OFF_STATUS);
  });

  it('an edit that changes nothing does not turn it on; editScene({ paper }) opts out', () => {
    setRenderView(false);
    editScene(() => {}, { label: 'Nothing' });
    expect(st().ui.renderOn).toBe(false);
    editScene((d) => void (d.finish = { ...d.finish, paperTexture: 1.7 }), { label: 'Paper texture', paper: true });
    expect(st().ui.renderOn).toBe(false);
    editScene((d) => void (d.finish = { ...d.finish, showSurface: !d.finish.showSurface }), { label: 'Table' });
    expect(st().ui.renderOn).toBe(true);
  });

  it('with the view already on, edits keep the status they set (no auto-on note)', () => {
    setLight('key', { kelvin: 3100 }, 'Light colour');
    expect(st().ui.status).toBe('Ready');
    applyScenePreset('christmas-evening');
    expect(st().ui.status).toBe('Scene “Christmas evening” (Ctrl+Z to go back)');
  });

  it('a preset that writes its own status keeps the reason the switch flipped (auto-on note appended)', () => {
    setRenderView(false);
    expect(editScene(() => {}, { label: 'Nothing' })).toBe(false);
    applyScenePreset('christmas-evening');
    expect(st().ui.renderOn).toBe(true);
    expect(st().ui.status).toBe(`Scene “Christmas evening” (Ctrl+Z to go back)${RENDER_VIEW_AUTO_ON_SUFFIX}`);
    expect(st().ui.status).toMatch(/render view turned on/);
  });
});

// ---- the controls: the viewport Switch, the View menu and the right-click menu -----------------------------------

describe('controls wiring', () => {
  it('the viewport Switch: "Render" / "Render view" / R, checked follows ui.renderOn, onChange sets it', () => {
    const on = renderSwitchProps(true);
    expect(on).toMatchObject({ label: 'Render', ariaLabel: 'Render view', keyShortcut: 'R', checked: true, hint: RENDER_SWITCH_HINT });
    expect(renderSwitchProps(false).checked).toBe(false);
    on.onChange(false);
    expect(st().ui.renderOn).toBe(false);
    expect(st().ui.status).toBe(RENDER_VIEW_OFF_STATUS);
    renderSwitchProps(false).onChange(true);
    expect(st().ui.renderOn).toBe(true);
    expect(st().past).toHaveLength(0);
  });

  it('the menu item (View menu and the card menu): "Render view", R, checked follows ui.renderOn, toggles', () => {
    const item = renderViewMenuItem(true);
    expect(item).toMatchObject({ id: 'render', label: 'Render view', accel: 'R', checked: true });
    expect(renderViewMenuItem(false).checked).toBe(false);
    item.action?.();
    expect(st().ui.renderOn).toBe(false);
    renderViewMenuItem(false).action?.();
    expect(st().ui.renderOn).toBe(true);
  });

  it('the View menu, the card menu and the viewport strip use them (and the "Work light" tag shows while off)', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string, e: 'utf8'): string };
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
    const src = cwd.endsWith('/src') ? cwd : cwd + '/src';
    const read = (f: string) => fs.readFileSync(`${src}/${f}`, 'utf8');
    expect(read('ui/menus/MenuBar.tsx')).toMatch(/A\.renderViewMenuItem\(renderOn\)/);
    expect(read('ui/viewport/ContextMenu.tsx')).toMatch(/renderViewMenuItem\(s\.ui\.renderOn\)/);
    const vc = read('ui/viewport/ViewControls.tsx');
    expect(vc).toMatch(/<Switch [^>]*\{\.\.\.renderSwitchProps\(renderOn\)\}/);
    expect(vc).toMatch(/\{!renderOn && \(\s*<span className="vp-worklight-tag"/);
    // the tag is placed absolutely: it comes AFTER the switch in the DOM, so the switch stays the first control
    expect(vc.indexOf('<Switch ')).toBeGreaterThan(0);
    expect(vc.indexOf('<Switch ')).toBeLessThan(vc.indexOf('className="vp-worklight-tag"'));
    expect(WORK_LIGHT_TAG).toBe('Work light');
  });
});

// ---- the R key -------------------------------------------------------------------------------------------------

type KeyHandler = (e: unknown) => void;
let listeners: Record<string, KeyHandler> = {};
let uninstall: (() => void) | null = null;

interface FakeKey {
  key: string;
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: unknown;
  defaultPrevented: boolean;
  preventDefault(): void;
}
function key(k: string, extra: Partial<FakeKey> = {}): FakeKey {
  return {
    key: k,
    code: `Key${k.toUpperCase()}`,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: { tagName: 'DIV', isContentEditable: false, getAttribute: () => null },
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...extra,
  };
}
const press = (e: FakeKey) => {
  listeners.keydown(e);
  return e;
};

describe('the R key', () => {
  beforeEach(() => {
    listeners = {};
    vi.stubGlobal('window', {
      addEventListener: (t: string, fn: KeyHandler) => void (listeners[t] = fn),
      removeEventListener: (t: string) => void delete listeners[t],
      getSelection: () => null,
    });
    uninstall = installShortcuts({ setSpace: () => {}, cancelGesture: () => false, pasteFiles: () => {} });
  });
  afterEach(() => {
    uninstall?.();
    uninstall = null;
    vi.unstubAllGlobals();
  });

  it('plain R (either case, e.g. Caps Lock) toggles and is marked handled', () => {
    const e = press(key('r'));
    expect(e.defaultPrevented).toBe(true);
    expect(st().ui.renderOn).toBe(false);
    expect(st().ui.status).toBe(RENDER_VIEW_OFF_STATUS);
    press(key('R'));
    expect(st().ui.renderOn).toBe(true);
    // no undo step
    expect(st().past).toHaveLength(0);
  });

  it('a held key (auto-repeat) toggles once', () => {
    press(key('r'));
    const e = press(key('r', { repeat: true }));
    expect(st().ui.renderOn).toBe(false);
    expect(e.defaultPrevented).toBe(false);
  });

  it('ignores Ctrl / Meta / Alt / Shift + R (Ctrl+R stays the browser reload)', () => {
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }] as Partial<FakeKey>[]) {
      const e = press(key(mod.shiftKey ? 'R' : 'r', mod));
      expect(st().ui.renderOn).toBe(true);
      expect(e.defaultPrevented).toBe(false);
    }
  });

  it('ignores R while typing (text fields, text areas, editable text)', () => {
    const targets = [
      { tagName: 'INPUT', type: 'text', isContentEditable: false },
      { tagName: 'INPUT', type: 'number', isContentEditable: false },
      { tagName: 'TEXTAREA', isContentEditable: false },
      { tagName: 'DIV', isContentEditable: true },
    ];
    for (const target of targets) {
      const e = press(key('r', { target }));
      expect(st().ui.renderOn).toBe(true);
      expect(e.defaultPrevented).toBe(false);
    }
  });

  it('ignores R with a dialog open, or when another handler already took the key', () => {
    st().openDialog('export');
    press(key('r'));
    expect(st().ui.renderOn).toBe(true);
    st().closeDialog();
    press(key('r', { defaultPrevented: true }));
    expect(st().ui.renderOn).toBe(true);
    press(key('r'));
    expect(st().ui.renderOn).toBe(false);
  });

  it('works with a button, chip or switch focused (only text entry blocks it)', () => {
    press(key('r', { target: { tagName: 'BUTTON', isContentEditable: false, getAttribute: () => 'switch' } }));
    expect(st().ui.renderOn).toBe(false);
  });
});

describe('Enter with one lettering piece selected', () => {
  beforeEach(() => {
    listeners = {};
    vi.stubGlobal('window', {
      addEventListener: (t: string, fn: KeyHandler) => void (listeners[t] = fn),
      removeEventListener: (t: string) => void delete listeners[t],
      getSelection: () => null,
    });
    uninstall = installShortcuts({ setSpace: () => {}, cancelGesture: () => false, pasteFiles: () => {} });
    const t = createTextLayer(st().project, 'NOEL');
    st().updateProject((d) => void d.layers.push(t), { label: 'Add lettering' });
    st().select([t.id]);
    st().setUi({ rightTab: 'scene' });
  });
  afterEach(() => {
    uninstall?.();
    uninstall = null;
    vi.unstubAllGlobals();
  });

  it('presses the focused Render switch (not swallowed by the "edit the text" shortcut)', () => {
    for (const target of [
      { tagName: 'BUTTON', isContentEditable: false, getAttribute: (a: string) => (a === 'role' ? 'switch' : null) },
      { tagName: 'BUTTON', isContentEditable: false, getAttribute: () => null },
      { tagName: 'DIV', isContentEditable: false, getAttribute: (a: string) => (a === 'role' ? 'switch' : null) },
    ]) {
      const e = press(key('Enter', { code: 'Enter', target }));
      expect(e.defaultPrevented).toBe(false);
      expect(st().ui.rightTab).toBe('scene');
    }
  });

  it('elsewhere it still opens the lettering text in the Layers tab', () => {
    const e = press(key('Enter', { code: 'Enter' }));
    expect(e.defaultPrevented).toBe(true);
    expect(st().ui.rightTab).toBe('layers');
  });
});
