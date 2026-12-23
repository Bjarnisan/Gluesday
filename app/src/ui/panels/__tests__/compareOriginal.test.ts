/**
 * CLR-24: a picture saved while "Show original" is on is the EDITED photo. The compare cannot start while a dialog is open or the
 * app is busy, and ends when one opens, at a press on another button or menu item, and at a shortcut key: before the picture is made.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { useStore } from '../../../state/store';
import { createImageLayer, createProject } from '../../../model/factory';
import type { ImageLayer } from '../../../model/types';
import { beginCompareOriginal, dropStrayCompareFlag, endCompareOriginal, isOtherCommand, isShortcut } from '../compareOriginal';

/** A tiny stand-in for DOM elements: enough for Element.closest with the selectors compareOriginal uses. */
interface FakeEl {
  tag: string;
  attrs: Record<string, string>;
  cls: string[];
  parent: FakeEl | null;
  closest(sel: string): FakeEl | null;
}
function matches(e: FakeEl, one: string): boolean {
  one = one.trim();
  if (one.startsWith('.')) return e.cls.includes(one.slice(1));
  const m = /^([a-z]*)(?:\[([a-z]+)(?:="([^"]*)")?\])?$/.exec(one);
  if (!m) return false;
  const [, tag, attr, value] = m;
  if (tag && tag !== e.tag) return false;
  if (attr && !(attr in e.attrs)) return false;
  return value === undefined || e.attrs[attr] === value;
}
function el(tag: string, parent: FakeEl | null, opts: { cls?: string[]; attrs?: Record<string, string> } = {}): FakeEl {
  const e: FakeEl = {
    tag,
    attrs: opts.attrs ?? {},
    cls: opts.cls ?? [],
    parent,
    closest(sel) {
      for (let x: FakeEl | null = e; x; x = x.parent) if (sel.split(',').some((s) => matches(x!, s))) return x;
      return null;
    },
  };
  return e;
}

const page = el('div', null);
const section = el('section', page, { cls: ['pp-section', 'pp-photo-colour'] });
const showOriginal = el('span', el('button', section)); // the label inside the "Show original" button
const menuItem = el('span', el('div', page, { attrs: { role: 'menuitem' } }));
const saveEveryPage = el('button', page);
const canvas = el('canvas', page);

const win = new EventTarget();
function press(target: FakeEl): void {
  const e = new Event('pointerdown');
  Object.defineProperty(e, 'target', { value: target });
  win.dispatchEvent(e);
}
function key(k: string, mods: { ctrlKey?: boolean; metaKey?: boolean } = {}): void {
  const e = new Event('keydown');
  Object.assign(e, { key: k, ctrlKey: !!mods.ctrlKey, metaKey: !!mods.metaKey });
  win.dispatchEvent(e);
}

let id = '';
const layer = () => useStore.getState().project.layers.find((l) => l.id === id) as ImageLayer;
/** What build/imageSources.ts prints the photo with. */
const printedAdjust = () => (layer().photoAdjustBypass ? undefined : layer().photoAdjust);

beforeEach(() => {
  storage.data.clear();
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
  const p = createProject();
  const img = createImageLayer(p, { sourceAssetId: 'photo', maskAssetId: null, crop: { x: 0, y: 0, w: 400, h: 300 } });
  img.photoAdjust = { v: 1, brightness: 30, warmth: -20 };
  p.layers.push(img);
  id = img.id;
  useStore.getState().setProject(p, { resetHistory: true });
  useStore.getState().setUi({ busy: null });
  useStore.getState().closeDialog();
});
afterEach(() => {
  endCompareOriginal();
  delete (globalThis as { window?: unknown }).window;
});

describe('Show original (CLR-24)', () => {
  it('shows the original on screen while it is on', () => {
    beginCompareOriginal(id);
    expect(layer().photoAdjustBypass).toBe(true);
    expect(printedAdjust()).toBeUndefined();
    endCompareOriginal();
    expect(printedAdjust()).toEqual({ v: 1, brightness: 30, warmth: -20 });
  });

  it('opening Save or send (or any dialog) brings the changes back before a picture is made', () => {
    beginCompareOriginal(id);
    useStore.getState().openDialog('export');
    expect(layer().photoAdjustBypass).toBeUndefined();
    expect(printedAdjust()).toEqual({ v: 1, brightness: 30, warmth: -20 });
  });

  it('cannot be started while a dialog is open (holding the \\ key in Save or send saves the edited photo)', () => {
    useStore.getState().openDialog('export');
    beginCompareOriginal(id);
    expect(layer().photoAdjustBypass).toBeUndefined();
    useStore.getState().closeDialog();
    beginCompareOriginal(id);
    expect(layer().photoAdjustBypass).toBe(true);
  });

  it('a busy message (printing, packing the card file) ends it, and it cannot start meanwhile', () => {
    beginCompareOriginal(id);
    useStore.getState().setUi({ busy: 'Getting the card ready to print…' });
    expect(layer().photoAdjustBypass).toBeUndefined();
    beginCompareOriginal(id);
    expect(layer().photoAdjustBypass).toBeUndefined();
  });

  it('a press on another button or menu item ("Save every page", the File menu) ends it first; its own button and the canvas do not', () => {
    beginCompareOriginal(id);
    press(showOriginal);
    press(canvas);
    expect(layer().photoAdjustBypass).toBe(true);
    press(menuItem);
    expect(layer().photoAdjustBypass).toBeUndefined();
    beginCompareOriginal(id);
    press(saveEveryPage);
    expect(layer().photoAdjustBypass).toBeUndefined();
  });

  it('a shortcut key (Ctrl+E, Ctrl+S, Cmd+P) ends it first; the \\ key and a lone modifier do not', () => {
    beginCompareOriginal(id);
    key('\\');
    key('Control', { ctrlKey: true });
    key('\\', { ctrlKey: true });
    expect(layer().photoAdjustBypass).toBe(true);
    key('e', { ctrlKey: true });
    expect(layer().photoAdjustBypass).toBeUndefined();
    beginCompareOriginal(id);
    key('p', { metaKey: true });
    expect(layer().photoAdjustBypass).toBeUndefined();
  });

  it('nothing is listened to once it has ended', () => {
    beginCompareOriginal(id);
    endCompareOriginal();
    const set = vi.spyOn(useStore.getState(), 'updateProject');
    press(menuItem);
    key('s', { ctrlKey: true });
    useStore.getState().openDialog('export');
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });

  it('a flag that came back without a compare (undo, an old autosave) is dropped, also with a dialog open', () => {
    useStore.getState().updateProject((d) => void ((d.layers.find((l) => l.id === id) as ImageLayer).photoAdjustBypass = true), { noHistory: true });
    useStore.getState().openDialog('export');
    dropStrayCompareFlag(id);
    expect(layer().photoAdjustBypass).toBeUndefined();
  });

  it('isOtherCommand and isShortcut', () => {
    expect(isOtherCommand(null)).toBe(false);
    expect(isOtherCommand(showOriginal as unknown as EventTarget)).toBe(false);
    expect(isOtherCommand(menuItem as unknown as EventTarget)).toBe(true);
    expect(isOtherCommand(canvas as unknown as EventTarget)).toBe(false);
    expect(isShortcut({ key: 's', ctrlKey: true, metaKey: false })).toBe(true);
    expect(isShortcut({ key: 's', ctrlKey: false, metaKey: false })).toBe(false);
    expect(isShortcut({ key: 'Shift', ctrlKey: true, metaKey: false })).toBe(false);
  });
});
