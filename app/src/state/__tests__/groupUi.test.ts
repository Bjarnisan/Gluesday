/**
 * Open / closed groups and the rows of the Layers list (state/groupUi.ts): the pure helpers, the per-card storage (key
 * `lp-closed:<project.id>`, a JSON list of CLOSED ids, pruned on read, tolerant of storage that is missing or throws), that
 * none of it ever touches the project, undo or "unsaved changes", and `visibleRows` (depth, kind, open or closed, own and
 * inherited hidden / locked, counts, and rows that stay the same object while a piece is only dragged).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endCoalesce, useStore } from '../store';
import {
  CLOSED_KEY_PREFIX,
  NO_CLOSED,
  closedStorageKey,
  getClosedGroups,
  openAncestorsOf,
  parseClosed,
  pruneClosed,
  resetGroupUi,
  revealPieces,
  serializeClosed,
  setGroupClosed,
  toggleClosed,
  toggleGroupOpen,
  useClosedGroups,
  useGroupUi,
  useVisibleRows,
  visibleRows,
  withClosed,
} from '../groupUi';
import { groupSelection, setGroupLocked, setGroupVisible } from '../groupOps';
import { mk } from '../../model/__tests__/groupsKit';
import type { Project } from '../../model/types';

class MemStorage {
  data = new Map<string, string>();
  failWrites = false;
  failReads = false;
  reads = 0;
  getItem(k: string): string | null {
    this.reads++;
    if (this.failReads) throw new Error('SecurityError');
    return this.data.has(k) ? (this.data.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.set(k, String(v));
  }
  removeItem(k: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.delete(k);
  }
}

const st = () => useStore.getState();
const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

describe('the pure helpers', () => {
  it('the storage key is lp-closed:<card id>', () => {
    expect(CLOSED_KEY_PREFIX).toBe('lp-closed:');
    expect(closedStorageKey('p_42')).toBe('lp-closed:p_42');
  });

  it('parseClosed reads a JSON list of strings and treats everything else as nothing closed', () => {
    expect([...parseClosed('["g_1","g_2"]')]).toEqual(['g_1', 'g_2']);
    for (const junk of [null, undefined, '', 'not json', '{"a":1}', '42', '"g_1"', 'null', '[', '[1,2]', '[null,{}]']) expect(parseClosed(junk).size, String(junk)).toBe(0);
    expect([...parseClosed('[1,"a",null,"__proto__","","b"]')]).toEqual(['a', 'b']);
  });

  it('serializeClosed is a sorted JSON list (the same set always gives the same text)', () => {
    expect(serializeClosed(set('g_2', 'g_1'))).toBe('["g_1","g_2"]');
    expect(serializeClosed(set())).toBe('[]');
    expect([...parseClosed(serializeClosed(set('x', 'y')))]).toEqual(['x', 'y']);
  });

  it('pruneClosed keeps only groups that exist, and returns the very same set when nothing goes', () => {
    const p = mk(['a', ['G', 'b', 'c'], ['H', 'd', 'e']]);
    const c = set('G', 'H');
    expect(pruneClosed(c, p)).toBe(c);
    expect([...pruneClosed(set('G', 'gone', 'a'), p)]).toEqual(['G']); // (a piece id is not a group either)
    expect(pruneClosed(set('gone'), p)).toBe(NO_CLOSED);
    expect(pruneClosed(NO_CLOSED, p)).toBe(NO_CLOSED);
    expect(pruneClosed(set('G'), mk(['a', 'b']))).toBe(NO_CLOSED); // a card without groups
  });

  it('withClosed / toggleClosed: the same object when nothing changes, a new one otherwise; empty is the shared empty set', () => {
    const c = set('G');
    expect(withClosed(c, 'G', true)).toBe(c);
    expect(withClosed(c, 'H', false)).toBe(c);
    expect([...withClosed(c, 'H', true)].sort()).toEqual(['G', 'H']);
    expect(c.size).toBe(1); // (never mutated)
    expect(toggleClosed(c, 'G')).toBe(NO_CLOSED);
    expect([...toggleClosed(NO_CLOSED, 'G')]).toEqual(['G']);
    expect(NO_CLOSED.size).toBe(0);
  });

  it('openAncestorsOf opens the closed groups that hold the piece, at any depth, and returns the same set when none is closed', () => {
    const p = mk(['a', ['G', ['H', 'b', 'c'], 'd'], ['K', 'e']]);
    const all = set('G', 'H', 'K');
    expect([...openAncestorsOf(p, all, 'b')]).toEqual(['K']); // b sits in H inside G
    expect([...openAncestorsOf(p, all, ['b', 'e'])]).toEqual([]);
    expect(openAncestorsOf(p, all, ['b', 'e'])).toBe(NO_CLOSED);
    expect(openAncestorsOf(p, all, 'a')).toBe(all); // a loose piece: nothing to open
    const k = set('K');
    expect(openAncestorsOf(p, k, 'b')).toBe(k); // b's groups are already open
    expect(openAncestorsOf(p, NO_CLOSED, 'b')).toBe(NO_CLOSED);
    expect(openAncestorsOf(mk(['a', 'b']), set('G'), 'a').size).toBe(1); // no groups: nothing to do
  });
});

describe('per card storage', () => {
  let store: MemStorage;
  const card = (): Project => {
    const p = mk(['a', ['g_1', 'b', 'c'], ['g_2', 'd', 'e']]);
    p.id = 'card_1';
    return p;
  };

  beforeEach(() => {
    store = new MemStorage();
    vi.stubGlobal('localStorage', store);
    resetGroupUi();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetGroupUi();
  });

  it('a new group starts open; the stored list is read once per card and is the CLOSED ids', () => {
    expect(getClosedGroups(card()).size).toBe(0);
    resetGroupUi();
    store.data.set('lp-closed:card_1', '["g_2"]');
    expect([...getClosedGroups(card())]).toEqual(['g_2']);
    const reads = store.reads;
    getClosedGroups(card());
    getClosedGroups(card());
    expect(store.reads).toBe(reads); // (memory after the first read)
  });

  it('toggling writes the list; a reload (fresh memory) reads it back; opening everything removes the key', () => {
    const p = card();
    expect(toggleGroupOpen('g_1', p)).toBe(true); // closed afterwards
    expect(store.data.get('lp-closed:card_1')).toBe('["g_1"]');
    expect(setGroupClosed('g_2', true, p)).toBe(true);
    expect(store.data.get('lp-closed:card_1')).toBe('["g_1","g_2"]');
    expect(setGroupClosed('g_2', true, p)).toBe(false); // already closed: nothing to write
    resetGroupUi(); // "reload"
    expect([...getClosedGroups(p)].sort()).toEqual(['g_1', 'g_2']);
    expect(toggleGroupOpen('g_1', p)).toBe(false); // open again
    expect(toggleGroupOpen('g_2', p)).toBe(false);
    expect(store.data.has('lp-closed:card_1')).toBe(false);
  });

  it('every card has its own list', () => {
    const a = card();
    const b = { ...card(), id: 'card_2' } as Project;
    toggleGroupOpen('g_1', a);
    expect(getClosedGroups(a).has('g_1')).toBe(true);
    expect(getClosedGroups(b).has('g_1')).toBe(false);
    expect(store.data.has('lp-closed:card_2')).toBe(false);
  });

  it('ids that no longer exist are pruned on read, and a write leaves none of them in storage', () => {
    store.data.set('lp-closed:card_1', '["g_1","gone","a"]');
    const p = card();
    expect([...getClosedGroups(p)]).toEqual(['g_1']);
    expect(getClosedGroups(p)).toBe(getClosedGroups(p)); // (a stable object: it can key treeRows)
    toggleGroupOpen('g_2', p);
    expect(store.data.get('lp-closed:card_1')).toBe('["g_1","g_2"]');
    // the card changes (group ungrouped elsewhere): the same stored list now prunes to nothing
    const flat = mk(['a', 'b']);
    flat.id = 'card_1';
    expect(getClosedGroups(flat)).toBe(NO_CLOSED);
  });

  it('the view follows the groups of the card: a group that comes back (undo) is closed again', () => {
    const p = card();
    toggleGroupOpen('g_1', p);
    const without = mk(['a', ['g_2', 'd', 'e']]);
    without.id = 'card_1';
    expect(getClosedGroups(without).has('g_1')).toBe(false);
    expect(getClosedGroups(p).has('g_1')).toBe(true);
  });

  it('revealPieces opens what hides a piece', () => {
    const p = card();
    setGroupClosed('g_1', true, p);
    setGroupClosed('g_2', true, p);
    expect(revealPieces('b', p)).toBe(true);
    expect([...getClosedGroups(p)]).toEqual(['g_2']);
    expect(revealPieces('b', p)).toBe(false);
    expect(revealPieces(['a'], p)).toBe(false);
    expect(store.data.get('lp-closed:card_1')).toBe('["g_2"]');
  });

  it('storage that throws on reads: everything is open, nothing throws', () => {
    store.failReads = true;
    const p = card();
    expect(getClosedGroups(p).size).toBe(0);
    expect(() => toggleGroupOpen('g_1', p)).not.toThrow();
    expect(getClosedGroups(p).has('g_1')).toBe(true); // (the session keeps its own copy)
  });

  it('storage that refuses writes: the choice holds for the session', () => {
    store.failWrites = true;
    const p = card();
    expect(() => toggleGroupOpen('g_1', p)).not.toThrow();
    expect(getClosedGroups(p).has('g_1')).toBe(true);
    expect(store.data.size).toBe(0);
  });

  it('storage that is missing, or whose getter throws: everything open, nothing throws', () => {
    vi.stubGlobal('localStorage', undefined);
    resetGroupUi();
    const p = card();
    expect(getClosedGroups(p).size).toBe(0);
    expect(() => toggleGroupOpen('g_1', p)).not.toThrow();
    expect(getClosedGroups(p).has('g_1')).toBe(true);
    vi.unstubAllGlobals();
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    try {
      resetGroupUi();
      expect(getClosedGroups(p).size).toBe(0);
      expect(() => toggleGroupOpen('g_2', p)).not.toThrow();
      expect(getClosedGroups(p).has('g_2')).toBe(true);
    } finally {
      if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('GRP-26: collapsing never changes the project, the undo history or "unsaved changes"', () => {
    const p = mk(['a', ['g_1', 'b', 'c'], 'd']);
    st().setProject(p, { savedName: 'x' });
    endCoalesce();
    const before = { project: st().project, past: st().past, future: st().future, dirty: st().dirty, selection: st().selection };
    toggleGroupOpen('g_1', st().project);
    setGroupClosed('g_1', false, st().project);
    revealPieces(['b'], st().project);
    toggleGroupOpen('g_1', st().project);
    expect(st().project).toBe(before.project);
    expect(st().past).toBe(before.past);
    expect(st().future).toBe(before.future);
    expect(st().dirty).toBe(false);
    expect(st().selection).toBe(before.selection);
    // a real group edit still marks the card changed
    st().select(['a', 'd']);
    groupSelection();
    expect(st().dirty).toBe(true);
  });
});

describe('visibleRows', () => {
  const rowsOf = (p: Project, closed: ReadonlySet<string> = NO_CLOSED) => visibleRows(p, closed);

  it('a card without groups: one flat row per piece, top of the stack first', () => {
    const rows = rowsOf(mk(['a', 'b', 'c']));
    expect(rows.map((r) => [r.kind, r.id, r.depth, r.parentId, r.posInSet, r.setSize])).toEqual([
      ['layer', 'c', 0, null, 1, 3],
      ['layer', 'b', 0, null, 2, 3],
      ['layer', 'a', 0, null, 3, 3],
    ]);
    expect(rows.every((r) => r.expanded === undefined && r.pieces === 1 && !r.hidden && !r.effectiveLocked)).toBe(true);
    expect(rows[0]).toEqual({
      kind: 'layer', id: 'c', depth: 0, parentId: null, posInSet: 1, setSize: 3, name: 'c', pieces: 1,
      visible: true, locked: false, hiddenByGroup: false, lockedByGroup: false, hidden: false, effectiveLocked: false, hiddenInside: 0, lockedInside: 0,
    });
  });

  it('a group row is followed by its pieces, with the depth, counts and open state', () => {
    const p = mk(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { name: 'Sleigh' } } });
    const rows = rowsOf(p);
    expect(rows.map((r) => `${r.kind[0]}:${r.id}@${r.depth}`)).toEqual(['l:d@0', 'g:G@0', 'l:c@1', 'l:b@1', 'l:a@0']);
    const g = rows[1];
    expect(g).toMatchObject({ kind: 'group', name: 'Sleigh', pieces: 2, expanded: true, parentId: null, posInSet: 2, setSize: 3 });
    expect(rows[2]).toMatchObject({ parentId: 'G', posInSet: 1, setSize: 2 });
    // closed: the pieces are left out
    const closed = rowsOf(p, set('G'));
    expect(closed.map((r) => r.id)).toEqual(['d', 'G', 'a']);
    expect(closed[1]).toMatchObject({ expanded: false, pieces: 2 });
  });

  it('own and inherited hidden / locked, and the counts for the "partly" marks', () => {
    const p = mk(['a', ['G', 'b', 'c', 'd'], ['H', 'e', 'f']], {
      groups: { G: { visible: false }, H: { locked: true } },
      layers: { b: { visible: false }, e: { locked: true }, f: { visible: false } },
    });
    const by = new Map(rowsOf(p).map((r) => [r.id, r]));
    // G is hidden: its pieces are hidden because of it, b also by its own flag
    expect(by.get('G')).toMatchObject({ visible: false, hidden: true, hiddenByGroup: false, hiddenInside: 1, lockedInside: 0, locked: false });
    expect(by.get('b')).toMatchObject({ visible: false, hiddenByGroup: true, hidden: true });
    expect(by.get('c')).toMatchObject({ visible: true, hiddenByGroup: true, hidden: true, effectiveLocked: false });
    // H is locked: its pieces are locked because of it
    expect(by.get('H')).toMatchObject({ locked: true, effectiveLocked: true, hiddenInside: 1, lockedInside: 1, hidden: false });
    expect(by.get('f')).toMatchObject({ visible: false, hidden: true, lockedByGroup: true, effectiveLocked: true, locked: false });
    expect(by.get('e')).toMatchObject({ locked: true, lockedByGroup: true });
    expect(by.get('a')).toMatchObject({ hidden: false, effectiveLocked: false });
  });

  it('at a deeper level: a hidden or locked group inside counts for the group above', () => {
    const p = mk([['G', ['H', 'a', 'b'], 'c']], { groups: { H: { visible: false, locked: true } } });
    const by = new Map(rowsOf(p).map((r) => [r.id, r]));
    expect(by.get('G')).toMatchObject({ hiddenInside: 2, lockedInside: 2, hidden: false, pieces: 3 });
    expect(by.get('H')).toMatchObject({ depth: 1, hidden: true, hiddenInside: 0, pieces: 2 });
    expect(by.get('a')).toMatchObject({ depth: 2, hiddenByGroup: true, lockedByGroup: true });
  });

  it('GRP-17: a drag (only a transform changes) returns the very same rows array; a flag change keeps every row that did not change', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd']);
    const r0 = rowsOf(p0);
    // a drag frame: the layer object and the layers array are new, nothing the rows show changed
    const dragged: Project = { ...p0, layers: p0.layers.map((l) => (l.id === 'b' ? { ...l, transform: { ...l.transform, x: 999 } } : l)) };
    expect(rowsOf(dragged)).toBe(r0);
    // hiding one piece: a new array, and the rows of the other pieces are the same objects
    const hid: Project = { ...dragged, layers: dragged.layers.map((l) => (l.id === 'c' ? { ...l, visible: false } : l)) };
    const r1 = rowsOf(hid);
    expect(r1).not.toBe(r0);
    const same = (id: string) => r1.find((r) => r.id === id) === r0.find((r) => r.id === id);
    expect(['a', 'b', 'd'].map(same)).toEqual([true, true, true]);
    expect(same('c')).toBe(false);
    expect(same('G')).toBe(false); // (its count of hidden pieces changed)
    expect(r1.find((r) => r.id === 'G')).toMatchObject({ hiddenInside: 1 });
  });

  it('a renamed piece, a closed group and a changed group set all give new rows', () => {
    const p0 = mk(['a', ['G', 'b', 'c']]);
    const r0 = rowsOf(p0);
    const renamed = rowsOf({ ...p0, layers: p0.layers.map((l) => (l.id === 'a' ? { ...l, name: 'Star' } : l)) });
    expect(renamed.find((r) => r.id === 'a')!.name).toBe('Star');
    expect(rowsOf(p0, set('G')).length).toBeLessThan(r0.length);
    const hiddenGroup = { ...p0, groups: { ...p0.groups!, list: p0.groups!.list.map((g) => ({ ...g, visible: false })) } };
    expect(rowsOf(hiddenGroup).find((r) => r.id === 'G')!.hidden).toBe(true);
  });

  it('rows follow the real store: group, hide, lock, ungroup; the closed set from storage is applied', () => {
    vi.stubGlobal('localStorage', new MemStorage());
    resetGroupUi();
    try {
      const p = mk(['a', 'b', 'c', 'd']);
      st().setProject(p, { savedName: 'x' });
      st().select(['b', 'c']);
      groupSelection();
      let rows = visibleRows(st().project);
      expect(rows.map((r) => r.id)).toEqual(['d', 'g_1', 'c', 'b', 'a']);
      setGroupLocked(['g_1'], true);
      setGroupVisible(['g_1'], false);
      rows = visibleRows(st().project);
      expect(rows.find((r) => r.id === 'g_1')).toMatchObject({ locked: true, visible: false, hidden: true, effectiveLocked: true });
      expect(rows.find((r) => r.id === 'b')).toMatchObject({ hiddenByGroup: true, lockedByGroup: true });
      toggleGroupOpen('g_1', st().project);
      expect(visibleRows(st().project).map((r) => r.id)).toEqual(['d', 'g_1', 'a']);
    } finally {
      vi.unstubAllGlobals();
      resetGroupUi();
    }
  });
});

describe('what the hooks subscribe to', () => {
  it('a change of the closed set bumps the counter useClosedGroups / useVisibleRows watch; a no-op does not', () => {
    vi.stubGlobal('localStorage', new MemStorage());
    resetGroupUi();
    try {
      const p = mk(['a', ['g_1', 'b', 'c']]);
      st().setProject(p, { savedName: 'x' });
      const rev = () => useGroupUi.getState().rev;
      const r0 = rev();
      toggleGroupOpen('g_1');
      expect(rev()).toBe(r0 + 1);
      setGroupClosed('g_1', true); // already closed
      revealPieces(['a']); // nothing to open
      expect(rev()).toBe(r0 + 1);
      toggleGroupOpen('g_1');
      expect(rev()).toBe(r0 + 2);
      // (the hooks are thin: useVisibleRows = visibleRows(project, getClosedGroups(project)), both tested above)
      expect(typeof useVisibleRows).toBe('function');
      expect(typeof useClosedGroups).toBe('function');
    } finally {
      vi.unstubAllGlobals();
      resetGroupUi();
    }
  });
});
