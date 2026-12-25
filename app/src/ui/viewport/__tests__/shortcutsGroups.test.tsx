/**
 * The keys of layer groups (ui/viewport/shortcuts.ts), through the real store and a fake window:
 *  - Ctrl+G groups and Ctrl+Shift+G ungroups (Cmd on a Mac), with preventDefault (they are the browser's find keys); typing in a
 *    text box is untouched; single g is still the glue tool; a refusal says so on the status line and changes nothing;
 *  - F2 on the card renames the group when exactly one unit is picked and it is a group;
 *  - Alt+Shift+Right puts the pick in the group just above, Alt+Shift+Left takes it out;
 *  - copy, cut and paste carry whole groups (new ids, "X copy"), a partly copied group pastes loose; Delete and Ctrl+A read the
 *    pick through the groups.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => undefined }));

import { endCoalesce, useStore } from '../../../state/store';
import { mk, mkLayer, type MkOpts, type Spec } from '../../../model/__tests__/groupsKit';
import { groupIndex, validateGroups } from '../../../model/groups';
import type { Layer, Project } from '../../../model/types';
import { useToolPrefs } from '../../panels/toolPrefs';
import { hasClipboard, installShortcuts, pastePieces } from '../shortcuts';

const st = () => useStore.getState();
const order = () => st().project.layers.map((l) => l.id);
const lastLabel = () => st().past[st().past.length - 1]?.label;

type Handler = (e: unknown) => void;
let listeners: Record<string, Handler> = {};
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
const TEXT_BOX = { tagName: 'INPUT', type: 'text', isContentEditable: false, getAttribute: () => null };
const SLIDER = { tagName: 'INPUT', type: 'range', isContentEditable: false, getAttribute: () => null };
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
const press = (e: FakeKey): FakeKey => {
  listeners.keydown(e);
  return e;
};
/** A paste with no files in it (so the internal clipboard pastes). */
function paste(): { defaultPrevented: boolean } {
  const e = { defaultPrevented: false, target: CARD, clipboardData: { files: [], items: [] }, preventDefault() { this.defaultPrevented = true; } };
  listeners.paste(e);
  return e;
}

function open(spec: readonly Spec[], opts?: MkOpts): Project {
  const p = mk(spec, opts);
  st().setProject(p, { savedName: 'Keys', resetHistory: true });
  endCoalesce();
  st().setUi({ dialog: null, status: 'Ready', tool: 'select', rightTab: 'style' });
  useToolPrefs.getState().set({ renamingId: null });
  return p;
}
const snow = (opts: MkOpts = {}) => open(['star', ['G', 'a', 'b', 'c'], 'moon'], { ...opts, groups: { G: { name: 'Snowman', ...opts.groups?.G } } });

beforeEach(() => {
  listeners = {};
  vi.stubGlobal('window', {
    addEventListener: (t: string, fn: Handler) => void (listeners[t] = fn),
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

describe('Ctrl+G groups', () => {
  it('two pieces picked: one step "Group 2 pieces", the browser\'s find key is taken, the status line says what happened', () => {
    open(['a', 'b', 'c']);
    st().select(['a', 'b']);
    const e = press(key('g', { ctrlKey: true }));
    expect(e.defaultPrevented).toBe(true);
    expect(groupIndex(st().project).parentOf('a')).toBe('g_1');
    expect(groupIndex(st().project).parentOf('b')).toBe('g_1');
    expect(lastLabel()).toBe('Group 2 pieces');
    expect(st().ui.status).toBe('Grouped 2 pieces as “Group 1” — press F2 to name it');
    expect(st().selection).toEqual(['a', 'b']);
    expect(validateGroups(st().project)).toBeNull();
  });

  it('Cmd+G does the same (a Mac)', () => {
    open(['a', 'b']);
    st().select(['a', 'b']);
    expect(press(key('g', { metaKey: true })).defaultPrevented).toBe(true);
    expect(st().project.groups?.list).toHaveLength(1);
  });

  it('with Caps Lock on (key "G" without Shift) it is still Group', () => {
    open(['a', 'b']);
    st().select(['a', 'b']);
    press(key('G', { ctrlKey: true }));
    expect(st().project.groups?.list).toHaveLength(1);
  });

  it('one piece, or nothing, picked: refused with the plain line, nothing changes, the key is still taken', () => {
    open(['a', 'b']);
    const project = st().project;
    for (const sel of [['a'], []]) {
      st().select(sel);
      st().setUi({ status: 'Ready' });
      const e = press(key('g', { ctrlKey: true }));
      expect(e.defaultPrevented).toBe(true);
      expect(st().ui.status).toBe('Pick two or more pieces to group them');
    }
    expect(st().project).toBe(project);
    expect(st().past).toHaveLength(0);
    expect(st().dirty).toBe(false);
  });

  it('a whole group picked: "It is already a group"', () => {
    snow();
    st().select(['a', 'b', 'c']);
    press(key('g', { ctrlKey: true }));
    expect(st().ui.status).toBe('It is already a group');
    expect(st().past).toHaveLength(0);
  });

  it('typing in a text box, a dialog, another handler, Alt held: untouched', () => {
    open(['a', 'b']);
    st().select(['a', 'b']);
    expect(press(key('g', { ctrlKey: true, target: TEXT_BOX })).defaultPrevented).toBe(false);
    expect(press(key('G', { ctrlKey: true, shiftKey: true, target: TEXT_BOX })).defaultPrevented).toBe(false);
    expect(press(key('g', { ctrlKey: true, defaultPrevented: true })).defaultPrevented).toBe(true); // (it was already taken)
    expect(press(key('g', { ctrlKey: true, altKey: true })).defaultPrevented).toBe(false);
    st().openDialog('export');
    expect(press(key('g', { ctrlKey: true })).defaultPrevented).toBe(false);
    st().closeDialog();
    expect(st().project.groups).toBeUndefined();
    expect(st().past).toHaveLength(0);
  });

  it('single g is still the glue tool', () => {
    open(['a', 'b']);
    st().select(['a', 'b']);
    const e = press(key('g'));
    expect(e.defaultPrevented).toBe(true);
    expect(st().ui.tool).toBe('glue');
    expect(st().project.groups).toBeUndefined();
  });
});

describe('Ctrl+Shift+G ungroups', () => {
  it('a picked group: one step "Ungroup “Snowman”", the freed pieces stay picked', () => {
    snow();
    st().select(['a', 'b', 'c']);
    const e = press(key('G', { ctrlKey: true, shiftKey: true }));
    expect(e.defaultPrevented).toBe(true);
    expect(st().project.groups).toBeUndefined();
    expect(lastLabel()).toBe('Ungroup “Snowman”');
    expect(st().ui.status).toBe('Ungrouped “Snowman” — its 3 pieces are free again');
    expect(st().selection).toEqual(['a', 'b', 'c']);
    expect(order()).toEqual(['star', 'a', 'b', 'c', 'moon']);
  });

  it('only a piece of a group picked: its group is ungrouped and the freed pieces are picked too (G7)', () => {
    snow();
    st().select(['b']);
    press(key('G', { metaKey: true, shiftKey: true }));
    expect(st().project.groups).toBeUndefined();
    expect(st().selection).toEqual(['a', 'b', 'c']);
  });

  it('nothing grouped: refused with the plain line, the key is still taken', () => {
    open(['a', 'b']);
    st().select(['a']);
    const e = press(key('G', { ctrlKey: true, shiftKey: true }));
    expect(e.defaultPrevented).toBe(true);
    expect(st().ui.status).toBe('There is no group to ungroup');
    expect(st().past).toHaveLength(0);
  });
});

describe('F2 on the card', () => {
  it('exactly one unit picked and it is a group: that group is renamed (its id goes to the list\'s name box)', () => {
    snow();
    st().select(['a', 'b', 'c']);
    const e = press(key('F2'));
    expect(e.defaultPrevented).toBe(true);
    expect(st().ui.rightTab).toBe('layers');
    expect(useToolPrefs.getState().renamingId).toBe('G');
  });

  it('one piece of a group picked: the piece is renamed, as before', () => {
    snow();
    st().select(['b']);
    press(key('F2'));
    expect(useToolPrefs.getState().renamingId).toBe('b');
  });

  it('a group and a loose piece, or part of a group and a loose piece: nothing to rename', () => {
    snow();
    for (const sel of [['star', 'a', 'b', 'c'], ['star', 'a']]) {
      st().select(sel);
      const e = press(key('F2'));
      expect(e.defaultPrevented, sel.join()).toBe(false);
      expect(useToolPrefs.getState().renamingId).toBeNull();
    }
  });

  it('a group of one piece: the group', () => {
    open([['G', 'a'], 'b']);
    st().select(['a']);
    press(key('F2'));
    expect(useToolPrefs.getState().renamingId).toBe('G');
  });
});

describe('Alt+Shift+Right and Left put in and take out', () => {
  it('Right puts the piece below a group into it (at the bottom, so it keeps its place in the stack); Left takes it out again', () => {
    open(['x', ['G', 'a', 'b'], 'y']);
    st().select(['x']);
    const e = press(key('ArrowRight', { altKey: true, shiftKey: true }));
    expect(e.defaultPrevented).toBe(true);
    expect(groupIndex(st().project).parentOf('x')).toBe('G');
    expect(order()).toEqual(['x', 'a', 'b', 'y']);
    expect(lastLabel()).toBe('Put “x” in “G”');
    expect(st().ui.status).toBe('Moved “x” into “G”');
    const e2 = press(key('ArrowLeft', { altKey: true, shiftKey: true }));
    expect(e2.defaultPrevented).toBe(true);
    expect(groupIndex(st().project).parentOf('x')).toBeUndefined();
    expect(lastLabel()).toBe('Take “x” out of “G”');
    expect(order()).toEqual(['x', 'a', 'b', 'y']);
    expect(validateGroups(st().project)).toBeNull();
  });

  it('no group just above: the plain line and nothing changes; not in a group: the plain line', () => {
    open(['x', ['G', 'a', 'b'], 'y']);
    st().select(['y']);
    const project = st().project;
    expect(press(key('ArrowRight', { altKey: true, shiftKey: true })).defaultPrevented).toBe(true);
    expect(st().ui.status).toBe('There is no group just above to put it in');
    expect(press(key('ArrowLeft', { altKey: true, shiftKey: true })).defaultPrevented).toBe(true);
    expect(st().ui.status).toBe('It is not in a group');
    expect(st().project).toBe(project);
    expect(st().past).toHaveLength(0);
  });

  it('not with a text box or slider focused, not without Shift, not with Ctrl', () => {
    open(['x', ['G', 'a', 'b'], 'y']);
    st().select(['x']);
    const project = st().project;
    expect(press(key('ArrowRight', { altKey: true, shiftKey: true, target: TEXT_BOX })).defaultPrevented).toBe(false);
    expect(press(key('ArrowRight', { altKey: true, shiftKey: true, target: SLIDER })).defaultPrevented).toBe(false);
    expect(press(key('ArrowRight', { altKey: true })).defaultPrevented).toBe(false);
    expect(press(key('ArrowRight', { altKey: true, shiftKey: true, ctrlKey: true })).defaultPrevented).toBe(false);
    expect(st().project).toBe(project);
  });
});

describe('copy, cut and paste carry groups', () => {
  it('Ctrl+C then a paste: the group comes back as a new group "Snowman copy" with fresh ids, picked, one step "Paste"', () => {
    snow();
    st().select(['a', 'b', 'c']);
    expect(press(key('c', { ctrlKey: true })).defaultPrevented).toBe(true);
    expect(st().ui.status).toBe('Copied 3 pieces');
    expect(hasClipboard()).toBe(true);
    expect(st().past).toHaveLength(0);
    const e = paste();
    expect(e.defaultPrevented).toBe(true);
    const p = st().project;
    expect(p.layers).toHaveLength(8);
    expect(p.groups!.list.map((g) => g.name)).toEqual(['Snowman', 'Snowman copy']);
    expect(lastLabel()).toBe('Paste');
    expect(st().ui.status).toBe('Copied by hand: 3 pieces, each cut again, so not exact twins');
    // the pasted pieces are new, picked, and the new group holds exactly them
    expect(st().selection).toHaveLength(3);
    expect(st().selection.every((id) => !['a', 'b', 'c', 'star', 'moon'].includes(id))).toBe(true);
    const copyId = p.groups!.list[1].id;
    expect(st().selection.every((id) => groupIndex(p).parentOf(id) === copyId)).toBe(true);
    // the originals are untouched
    expect(['a', 'b', 'c'].every((id) => groupIndex(p).parentOf(id) === 'G')).toBe(true);
    expect(validateGroups(p)).toBeNull();
    // a second paste lands a bit further along, as another new group
    paste();
    expect(st().project.groups!.list).toHaveLength(3);
    expect(validateGroups(st().project)).toBeNull();
  });

  it('a partly copied group pastes as loose pieces', () => {
    snow();
    st().select(['a', 'b']);
    press(key('c', { ctrlKey: true }));
    expect(st().ui.status).toBe('Copied 2 pieces');
    paste();
    const p = st().project;
    expect(p.groups!.list).toHaveLength(1);
    expect(st().selection.every((id) => groupIndex(p).parentOf(id) === undefined)).toBe(true);
    expect(p.layers).toHaveLength(7);
    expect(validateGroups(p)).toBeNull();
  });

  it('Ctrl+X on a picked group: one step "Delete group “Snowman”", the status says Cut; the paste brings the group back', () => {
    snow();
    st().select(['a', 'b', 'c']);
    press(key('x', { ctrlKey: true }));
    expect(st().project.layers.map((l) => l.id)).toEqual(['star', 'moon']);
    expect(st().project.groups).toBeUndefined();
    expect(lastLabel()).toBe('Delete group “Snowman”');
    expect(st().ui.status).toBe('Cut 3 pieces');
    paste();
    expect(st().project.layers).toHaveLength(5);
    expect(st().project.groups!.list.map((g) => g.name)).toEqual(['Snowman copy']);
  });

  it('paste at a point (the card menu): the copies are centred there, one step', () => {
    const at = (id: string, x: number): [string, Partial<Layer>] => [id, { transform: { x, y: 100, rotation: 0, scale: 1, flipX: false } } as Partial<Layer>];
    open(['a', 'b'], { layers: Object.fromEntries([at('a', 100), at('b', 300)]) as MkOpts['layers'] });
    st().select(['a', 'b']);
    press(key('c', { ctrlKey: true }));
    pastePieces([1000, 500]);
    const added = st().project.layers.slice(2);
    expect(added.map((l) => [l.transform.x, l.transform.y])).toEqual([
      [900, 500],
      [1100, 500],
    ]);
    expect(lastLabel()).toBe('Paste');
    expect(st().selection).toEqual(added.map((l) => l.id));
  });

  it('copy with nothing picked does nothing and says nothing', () => {
    snow();
    st().select([]);
    const e = press(key('c', { ctrlKey: true }));
    expect(e.defaultPrevented).toBe(false);
    expect(st().ui.status).toBe('Ready');
  });
});

describe('Delete and Select all read the pick through the groups', () => {
  it('Delete on a picked group: one step "Delete group “Snowman”", undo brings it back whole', () => {
    snow();
    st().select(['a', 'b', 'c']);
    expect(press(key('Delete')).defaultPrevented).toBe(true);
    expect(order()).toEqual(['star', 'moon']);
    expect(lastLabel()).toBe('Delete group “Snowman”');
    expect(st().ui.status).toBe('Deleted “Snowman” and its 3 pieces — Ctrl+Z brings them back');
    st().undo();
    expect(order()).toEqual(['star', 'a', 'b', 'c', 'moon']);
    expect(groupIndex(st().project).parentOf('b')).toBe('G');
  });

  it('Ctrl+A picks what is visible and unlocked through the groups', () => {
    snow({ groups: { G: { visible: false } } });
    press(key('a', { ctrlKey: true }));
    expect(st().selection).toEqual(['star', 'moon']);
    snow({ groups: { G: { locked: true } } });
    press(key('a', { ctrlKey: true }));
    expect(st().selection).toEqual(['star', 'moon']);
    snow();
    press(key('a', { ctrlKey: true }));
    expect(st().selection).toEqual(['star', 'a', 'b', 'c', 'moon']);
  });

  it('a piece hidden by hand inside a shown group stays out of Select all', () => {
    snow({ layers: { b: { visible: false } } });
    press(key('a', { ctrlKey: true }));
    expect(st().selection).toEqual(['star', 'a', 'c', 'moon']);
    expect(mkLayer('z').id).toBe('z');
  });
});
