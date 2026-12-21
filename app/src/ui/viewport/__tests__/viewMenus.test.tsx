/**
 * Keyboard shortcuts and the texts that name them:
 * - F2 renames the selected piece from anywhere (the Layers tab opens and the piece's name box starts), but not while
 *   typing, with a dialog open, with a modifier, or with no piece (or several) selected;
 * - the view controls and the right-click menu spell the shortcuts that shortcuts.ts really handles;
 * - the right-click menu: "New wobble", "Fit card", and a name for screen readers.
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
import { createProject, createShapeLayer, createTextLayer } from '../../../model/factory';
import { useToolPrefs } from '../../panels/toolPrefs';
import { installShortcuts } from '../shortcuts';
import { ViewControls } from '../ViewControls';
import { ContextMenu } from '../ContextMenu';
import { zoomToFit } from '../viewActions';

const st = () => useStore.getState();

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
    code: k.length === 1 ? `Key${k.toUpperCase()}` : k,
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
  useToolPrefs.getState().set({ renamingId: null });
});
afterEach(() => {
  uninstall?.();
  uninstall = null;
  vi.unstubAllGlobals();
});

function addPiece(): string {
  const l = createShapeLayer(st().project, 'star');
  st().updateProject((d) => void d.layers.push(l as never), { label: 'Add shape' });
  return l.id;
}

describe('F2 renames the selected piece', () => {
  it('with the focus on the card: opens the Layers tab and starts that piece\'s rename', () => {
    const id = addPiece();
    st().select([id]);
    const e = press(key('F2'));
    expect(e.defaultPrevented).toBe(true);
    expect(st().ui.rightTab).toBe('layers');
    expect(useToolPrefs.getState().renamingId).toBe(id);
  });

  it('a focused button or slider does not stop it', () => {
    const id = addPiece();
    st().select([id]);
    for (const target of [
      { tagName: 'BUTTON', isContentEditable: false, getAttribute: () => null },
      { tagName: 'INPUT', type: 'range', isContentEditable: false, getAttribute: () => null },
    ]) {
      useToolPrefs.getState().set({ renamingId: null });
      expect(press(key('F2', { target })).defaultPrevented).toBe(true);
      expect(useToolPrefs.getState().renamingId).toBe(id);
    }
  });

  it('works for lettering too', () => {
    const t = createTextLayer(st().project, 'NOEL');
    st().updateProject((d) => void d.layers.push(t as never), { label: 'Add lettering' });
    st().select([t.id]);
    press(key('F2'));
    expect(useToolPrefs.getState().renamingId).toBe(t.id);
  });

  it('does nothing with no piece selected, or with several', () => {
    const a = addPiece();
    const b = addPiece();
    for (const sel of [[], [a, b]]) {
      st().select(sel);
      const e = press(key('F2'));
      expect(e.defaultPrevented).toBe(false);
      expect(st().ui.rightTab).toBe('style');
      expect(useToolPrefs.getState().renamingId).toBeNull();
    }
  });

  it('does nothing while typing, with a dialog open, with a modifier, or when another handler took the key', () => {
    const id = addPiece();
    st().select([id]);
    const cases: Partial<FakeKey>[] = [
      { target: { tagName: 'INPUT', type: 'text', isContentEditable: false } },
      { target: { tagName: 'TEXTAREA', isContentEditable: false } },
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
      { defaultPrevented: true },
    ];
    for (const c of cases) {
      const e = press(key('F2', c));
      expect(e.defaultPrevented, JSON.stringify(c)).toBe(c.defaultPrevented ?? false);
      expect(useToolPrefs.getState().renamingId).toBeNull();
    }
    st().openDialog('export');
    expect(press(key('F2')).defaultPrevented).toBe(false);
    expect(useToolPrefs.getState().renamingId).toBeNull();
  });
});

describe('view shortcuts: the texts name the keys that work', () => {
  it('the view controls spell Ctrl+−, Ctrl++, Ctrl+1 and Ctrl+0, and call the fit button "Fit card"', () => {
    const html = renderToStaticMarkup(<ViewControls />);
    expect(html).toContain('aria-label="Zoom out (Ctrl+−)"');
    expect(html).toContain('aria-label="Zoom in (Ctrl++)"');
    expect(html).toContain('aria-label="Fit card (Ctrl+0)"');
    expect(html).toContain('title="Zoom to 100% (Ctrl+1)');
    expect(html).not.toMatch(/Ctrl [-+01]\)|Fit the card in the window/);
  });

  it('Ctrl+− zooms out, Ctrl++ (and Ctrl+=) zoom in, Ctrl+1 is 100%, Ctrl+0 fits the card', () => {
    press(key('-', { ctrlKey: true }));
    expect(st().ui.zoom).toBeCloseTo(0.4, 6);
    press(key('+', { ctrlKey: true }));
    expect(st().ui.zoom).toBeCloseTo(0.5, 6);
    press(key('=', { ctrlKey: true }));
    expect(st().ui.zoom).toBeCloseTo(0.625, 6);
    press(key('1', { ctrlKey: true }));
    expect(st().ui.zoom).toBe(1);
    zoomToFit();
    const fit = st().ui.zoom;
    st().setUi({ zoom: 3 });
    press(key('0', { ctrlKey: true }));
    expect(st().ui.zoom).toBeCloseTo(fit, 6);
  });
});

describe('the right-click menu', () => {
  const state = { x: 20, y: 20, at: [100, 100] as [number, number], viewW: 800, viewH: 600 };
  const labels = (html: string) => [...html.matchAll(/class="pk-menu-label">([^<]*)</g)].map((m) => m[1]);
  const accels = (html: string) => [...html.matchAll(/class="pk-menu-accel">([^<]*)</g)].map((m) => m[1]);

  it('on a piece: "New wobble" (not "Re-cut"), named "Piece menu", with the keys the shortcuts really use', () => {
    const id = addPiece();
    st().select([id]);
    const html = renderToStaticMarkup(<ContextMenu state={state} onClose={() => {}} />);
    expect(html).toMatch(/role="menu" tabindex="-1" aria-label="Piece menu"/);
    expect(labels(html)).toContain('New wobble');
    expect(html).not.toContain('Re-cut');
    expect(html).toContain('Cut it again: same settings, a new random wobble');
    expect(accels(html)).toEqual(['Ctrl+D', 'Ctrl+Shift+D', 'Ctrl+C', 'Ctrl+X', 'Shift+]', ']', '[', 'Shift+[', 'Del']);
  });

  it('on the empty card: "Fit card" with Ctrl+0, named "Card menu"', () => {
    const html = renderToStaticMarkup(<ContextMenu state={state} onClose={() => {}} />);
    expect(html).toMatch(/role="menu" tabindex="-1" aria-label="Card menu"/);
    expect(labels(html)).toContain('Fit card');
    expect(labels(html)).not.toContain('Fit card in view');
    expect(accels(html)).toContain('Ctrl+0');
  });
});
