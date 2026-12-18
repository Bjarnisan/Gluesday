/**
 * The M key: Simple / All settings (docs/SIMPLE_INTERFACE.md section 2 and amendment A8).
 *  - M toggles the level and writes the status line; it adds no undo step, no unsaved mark and no project change;
 *  - like R it is ignored while typing, with Ctrl / Alt / Meta / Shift, when another handler took the key, and on a held
 *    key (auto-repeat); and, per A8, while a store dialog is open (ui.dialog) or a menu-owned modal is (the AI server
 *    status dialog: useMenuUi.local);
 *  - the key is ONE constant shared by the key handler, the View menu accelerator and the switch's aria-keyshortcuts;
 *  - after a toggle the focus is never left on the page body.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => undefined }));

import { useStore } from '../../../state/store';
import { createProject, createShapeLayer } from '../../../model/factory';
import { installShortcuts } from '../shortcuts';
import { useMenuUi } from '../../menus/menuStore';
import { levelMenuItem } from '../../menus/actions';
import { useLevel } from '../../level/levelStore';
import { LevelOverride } from '../../level/useInterfaceLevel';
import { LevelSwitch } from '../../level/LevelSwitch';
import { LEVEL_KEY, LEVEL_KEY_HELP } from '../../level/wording';
import { readSrc } from '../../level/__tests__/nodeFs';

const st = () => useStore.getState();
const level = () => useLevel.getState().level;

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
const CARD = { tagName: 'DIV', isContentEditable: false, getAttribute: () => null };
function key(k: string, extra: Partial<FakeKey> = {}): FakeKey {
  return {
    key: k,
    code: `Key${k.toUpperCase()}`,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: CARD,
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

beforeEach(() => {
  storage.data.clear();
  listeners = {};
  vi.stubGlobal('window', {
    addEventListener: (t: string, fn: KeyHandler) => void (listeners[t] = fn),
    removeEventListener: (t: string) => void delete listeners[t],
    getSelection: () => null,
  });
  uninstall = installShortcuts({ setSpace: () => {}, cancelGesture: () => false, pasteFiles: () => {} });
  st().setProject(createProject(), { resetHistory: true });
  st().setUi({ dialog: null, rightTab: 'style', zoom: 0.5, status: 'Ready' });
  useMenuUi.getState().setLocal(null);
  useLevel.setState({ level: 'simple', peeked: new Set<string>() });
});
afterEach(() => {
  uninstall?.();
  uninstall = null;
  useMenuUi.getState().setLocal(null);
  vi.unstubAllGlobals();
});

describe('M toggles Simple and All settings', () => {
  it('plain M (either case, e.g. Caps Lock) toggles, is marked handled and writes the status line', () => {
    const e = press(key('m'));
    expect(e.defaultPrevented).toBe(true);
    expect(level()).toBe('all');
    expect(st().ui.status).toBe('All settings: showing every setting.');
    press(key('M'));
    expect(level()).toBe('simple');
    expect(st().ui.status).toBe('Simple: showing the main settings.');
  });

  it('adds no undo step, no unsaved mark and no project change; only gluesday.ui.level is written', () => {
    const project = st().project;
    press(key('m'));
    press(key('m'));
    press(key('m'));
    expect(st().past).toHaveLength(0);
    expect(st().future).toHaveLength(0);
    expect(st().dirty).toBe(false);
    expect(st().project).toBe(project);
    expect([...storage.data.keys()]).toEqual(['gluesday.ui.level']);
    expect(storage.data.get('gluesday.ui.level')).toBe('{"v":1,"level":"all"}');
  });

  it('keeps working with a piece selected, and does not touch the selection or the tool', () => {
    const l = createShapeLayer(st().project, 'star');
    st().updateProject((d) => void d.layers.push(l as never), { label: 'Add shape' });
    st().select([l.id]);
    st().setUi({ tool: 'shape' });
    press(key('m'));
    expect(level()).toBe('all');
    expect(st().selection).toEqual([l.id]);
    expect(st().ui.tool).toBe('shape');
  });

  it('a held key (auto-repeat) toggles once', () => {
    press(key('m'));
    const e = press(key('m', { repeat: true }));
    expect(level()).toBe('all');
    expect(e.defaultPrevented).toBe(false);
  });

  it('works with a button, chip or switch focused (only text entry blocks it)', () => {
    press(key('m', { target: { tagName: 'BUTTON', isContentEditable: false, getAttribute: (a: string) => (a === 'role' ? 'switch' : null) } }));
    expect(level()).toBe('all');
    press(key('m', { target: { tagName: 'INPUT', type: 'range', isContentEditable: false, getAttribute: () => null } }));
    expect(level()).toBe('simple');
  });

  it('is not a tool key and does not change the tool (S is Shape, M was free)', () => {
    st().setUi({ tool: 'select' });
    press(key('m'));
    expect(st().ui.tool).toBe('select');
  });
});

describe('M is ignored when it should be', () => {
  it('with Ctrl / Meta / Alt / Shift (Ctrl+M stays the browser\'s)', () => {
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }] as Partial<FakeKey>[]) {
      const e = press(key(mod.shiftKey ? 'M' : 'm', mod));
      expect(level(), JSON.stringify(mod)).toBe('simple');
      expect(e.defaultPrevented).toBe(false);
    }
  });

  it('while typing (text fields, number fields, text areas, editable text)', () => {
    const targets = [
      { tagName: 'INPUT', type: 'text', isContentEditable: false },
      { tagName: 'INPUT', type: 'number', isContentEditable: false },
      { tagName: 'TEXTAREA', isContentEditable: false },
      { tagName: 'SELECT', isContentEditable: false },
      { tagName: 'DIV', isContentEditable: true },
    ];
    for (const target of targets) {
      const e = press(key('m', { target }));
      expect(level(), JSON.stringify(target)).toBe('simple');
      expect(e.defaultPrevented).toBe(false);
    }
  });

  it('when another handler already took the key', () => {
    press(key('m', { defaultPrevented: true }));
    expect(level()).toBe('simple');
  });

  it('while a store dialog is open (ui.dialog: New card, Export, About, the cutting mat, the reference library and its lightbox...)', () => {
    for (const id of ['export', 'about', 'new-project', 'open-project', 'references'] as const) {
      st().openDialog(id);
      const e = press(key('m'));
      expect(level(), id).toBe('simple');
      expect(e.defaultPrevented, id).toBe(false);
      st().closeDialog();
    }
    press(key('m'));
    expect(level()).toBe('all');
  });

  it('while a menu-owned modal is open (the AI server status dialog: useMenuUi.local)', () => {
    useMenuUi.getState().setLocal('ai-status');
    const e = press(key('m'));
    expect(level()).toBe('simple');
    expect(e.defaultPrevented).toBe(false);
    expect(st().ui.status).toBe('Ready');
    useMenuUi.getState().setLocal(null);
    press(key('m'));
    expect(level()).toBe('all');
  });
});

describe('a menu-owned modal keeps every single key away from the card behind it', () => {
  it('Esc does not deselect (the dialog closes itself), Delete does not delete, R and the tool keys do nothing', () => {
    const l = createShapeLayer(st().project, 'star');
    st().updateProject((d) => void d.layers.push(l as never), { label: 'Add shape' });
    st().select([l.id]);
    st().setUi({ tool: 'select', renderOn: true });
    useMenuUi.getState().setLocal('ai-status');
    for (const k of ['Escape', 'Delete', 'r', 's', 'l']) {
      const e = press(key(k, { code: k }));
      expect(e.defaultPrevented, k).toBe(false);
    }
    expect(st().selection).toEqual([l.id]);
    expect(st().project.layers.some((x) => x.id === l.id)).toBe(true);
    expect(st().ui.renderOn).toBe(true);
    expect(st().ui.tool).toBe('select');
    // the dialog closed: Esc deselects again (and drops the focus, which needs a document)
    vi.stubGlobal('document', { activeElement: null });
    useMenuUi.getState().setLocal(null);
    press(key('Escape', { code: 'Escape' }));
    expect(st().selection).toEqual([]);
  });
});

describe('M is registered once: the key handler, the View menu and the switch read the same constant', () => {
  it('LEVEL_KEY is M, with a plain-words line for the keyboard list', () => {
    expect(LEVEL_KEY).toBe('M');
    expect(LEVEL_KEY_HELP).toBe('Switch between Simple and All settings');
    expect(LEVEL_KEY_HELP).not.toMatch(/level/i);
  });

  it('the View menu accelerator and the switch announce LEVEL_KEY', () => {
    expect(levelMenuItem('simple').accel).toBe(LEVEL_KEY);
    const html = renderToStaticMarkup(
      <LevelOverride level="simple">
        <LevelSwitch />
      </LevelOverride>,
    );
    expect(html).toContain(`aria-keyshortcuts="${LEVEL_KEY}"`);
  });

  it('shortcuts.ts, actions.ts and LevelSwitch.tsx take the key from wording.ts (no second literal "m")', async () => {
    const [shortcuts, actions, sw] = await Promise.all([readSrc('ui/viewport/shortcuts.ts'), readSrc('ui/menus/actions.ts'), readSrc('ui/level/LevelSwitch.tsx')]);
    for (const src of [shortcuts, actions, sw]) expect(src).toContain('LEVEL_KEY');
    expect(shortcuts).not.toMatch(/key\.toLowerCase\(\) === 'm'/);
    expect(sw).not.toContain('keyShortcut="M"');
  });
});

describe('after a toggle the focus is not left on the page body', () => {
  /** A tiny document: what `document.activeElement` is, and where the switch is. */
  function fakeDocument(active: 'body' | 'other') {
    const body = { tagName: 'BODY' };
    const documentElement = { tagName: 'HTML' };
    const other = { tagName: 'BUTTON', focus: vi.fn() };
    const swEl = { tagName: 'BUTTON', focus: vi.fn((o?: unknown) => void o) };
    const doc = { body, documentElement, activeElement: active === 'body' ? body : other, querySelector: (s: string) => (s === '.lv-switch' ? swEl : null) };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => void cb());
    return { doc, swEl, other };
  }

  it('M with nothing focused moves the focus to the switch (without scrolling)', () => {
    const { swEl } = fakeDocument('body');
    press(key('m'));
    expect(level()).toBe('all');
    expect(swEl.focus).toHaveBeenCalled();
    expect(swEl.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('M with another control focused leaves the focus alone', () => {
    const { swEl } = fakeDocument('other');
    press(key('m'));
    expect(level()).toBe('all');
    expect(swEl.focus).not.toHaveBeenCalled();
  });

  it('with no switch on the page (a bare test page) it does nothing and does not throw', () => {
    const { doc } = fakeDocument('body');
    doc.querySelector = () => null;
    expect(() => press(key('m'))).not.toThrow();
    expect(level()).toBe('all');
  });
});
