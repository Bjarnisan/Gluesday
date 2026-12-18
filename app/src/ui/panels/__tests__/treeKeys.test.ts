/**
 * The Layers tree's behaviour as tables (docs/LAYER_GROUPS.md 6.4, 6.5, 6.7; gate GRP-27): the keys of the first release, where
 * focus goes, what a click picks, how a row looks picked, the one Tab stop, and which closed groups a pick opens. Pure.
 */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { ID, Project } from '../../../model/types';
import {
  ancestorsToReveal,
  firstChildId,
  focusAfterRemoval,
  isInRow,
  navTarget,
  parentRowId,
  pickFromRow,
  pickStates,
  rowIdFor,
  tabStopId,
  treeKeyAction,
  type RowLite,
  type TreeKeyAction,
  type TreeKeyContext,
  type TreeKeyEvent,
} from '../treeKeys';

// ---------------------------------------------------------------------------------------------------------- the key table

const ev = (key: string, mods: Partial<Omit<TreeKeyEvent, 'key'>> = {}): TreeKeyEvent => ({ key, shift: false, ctrl: false, alt: false, ...mods });
const piece = (o: Partial<TreeKeyContext> = {}): TreeKeyContext => ({ byMouse: false, kind: 'layer', pieceKind: 'shape', hasParent: false, ...o });
const group = (o: Partial<TreeKeyContext> = {}): TreeKeyContext => ({ byMouse: false, kind: 'group', expanded: true, hasParent: false, ...o });
const act = (key: string, ctx: TreeKeyContext, mods: Partial<Omit<TreeKeyEvent, 'key'>> = {}): TreeKeyAction | null => treeKeyAction(ev(key, mods), ctx);

describe('treeKeyAction: the keys of a row the keyboard focused', () => {
  it('Up and Down move between rows (Shift extends the pick), Home and End jump', () => {
    expect(act('ArrowDown', piece())).toEqual({ type: 'move', to: 'next', extend: false });
    expect(act('ArrowUp', piece())).toEqual({ type: 'move', to: 'prev', extend: false });
    expect(act('ArrowDown', piece(), { shift: true })).toEqual({ type: 'move', to: 'next', extend: true });
    expect(act('ArrowUp', piece(), { shift: true })).toEqual({ type: 'move', to: 'prev', extend: true });
    expect(act('Home', piece())).toEqual({ type: 'move', to: 'first', extend: false });
    expect(act('End', piece())).toEqual({ type: 'move', to: 'last', extend: false });
    // (Ctrl+arrows move the focus without picking, as the plain arrows do)
    expect(act('ArrowDown', piece(), { ctrl: true })).toEqual({ type: 'move', to: 'next', extend: false });
  });

  it('Enter and Space pick; Ctrl adds, Shift ranges', () => {
    for (const key of ['Enter', ' ']) {
      expect(act(key, piece())).toEqual({ type: 'pick', ctrl: false, shift: false });
      expect(act(key, piece(), { ctrl: true })).toEqual({ type: 'pick', ctrl: true, shift: false });
      expect(act(key, piece(), { shift: true })).toEqual({ type: 'pick', ctrl: false, shift: true });
    }
  });

  it('Right opens a closed group, goes into an open one, and does nothing on a piece', () => {
    expect(act('ArrowRight', group({ expanded: false }))).toEqual({ type: 'open' });
    expect(act('ArrowRight', group({ expanded: true }))).toEqual({ type: 'child' });
    expect(act('ArrowRight', piece())).toBeNull();
  });

  it('Left closes an open group, otherwise goes to the group row above', () => {
    expect(act('ArrowLeft', group({ expanded: true }))).toEqual({ type: 'close' });
    expect(act('ArrowLeft', group({ expanded: false }))).toBeNull();
    expect(act('ArrowLeft', piece({ hasParent: true }))).toEqual({ type: 'parent' });
    expect(act('ArrowLeft', piece({ hasParent: false }))).toBeNull();
    expect(act('ArrowLeft', group({ expanded: false, hasParent: true }))).toEqual({ type: 'parent' });
  });

  it('F2 renames, H hides, L locks (either case), on pieces and groups, however the row got the focus', () => {
    for (const byMouse of [false, true]) {
      for (const ctx of [piece({ byMouse }), group({ byMouse }), piece({ byMouse, pieceKind: 'tape' })]) {
        expect(act('F2', ctx)).toEqual({ type: 'rename' });
        expect(act('h', ctx)).toEqual({ type: 'hide' });
        expect(act('H', ctx)).toEqual({ type: 'hide' });
        expect(act('l', ctx)).toEqual({ type: 'lock' });
        expect(act('L', ctx)).toEqual({ type: 'lock' });
      }
    }
  });

  it('H and L never act with Ctrl, Alt or Cmd', () => {
    for (const m of [{ ctrl: true }, { alt: true }]) {
      expect(act('h', piece(), m)).toBeNull();
      expect(act('l', piece(), m)).toBeNull();
    }
  });

  it('+ and - change the height of a piece; tape, glue and groups have none', () => {
    for (const byMouse of [false, true]) {
      const o = piece({ byMouse, pieceKind: 'image' });
      expect(act('+', o)).toEqual({ type: 'raise' });
      expect(act('=', o)).toEqual({ type: 'raise' });
      expect(act('-', o)).toEqual({ type: 'lower' });
    }
    for (const ctx of [piece({ pieceKind: 'tape' }), piece({ pieceKind: 'glue' }), group()]) {
      expect(act('+', ctx)).toBeNull();
      expect(act('-', ctx)).toBeNull();
    }
    expect(act('+', piece(), { ctrl: true })).toBeNull();
  });

  it('Delete and Backspace delete the pick (not with Ctrl or Alt)', () => {
    for (const byMouse of [false, true]) {
      expect(act('Delete', piece({ byMouse }))).toEqual({ type: 'delete' });
      expect(act('Backspace', group({ byMouse }))).toEqual({ type: 'delete' });
    }
    expect(act('Delete', piece(), { ctrl: true })).toBeNull();
    expect(act('Delete', piece(), { alt: true })).toBeNull();
  });

  it('Ctrl+G groups, Ctrl+Shift+G ungroups (either case, however the row got the focus)', () => {
    for (const byMouse of [false, true]) {
      expect(act('g', piece({ byMouse }), { ctrl: true })).toEqual({ type: 'group' });
      expect(act('G', piece({ byMouse }), { ctrl: true })).toEqual({ type: 'group' });
      expect(act('G', group({ byMouse }), { ctrl: true, shift: true })).toEqual({ type: 'ungroup' });
      expect(act('g', group({ byMouse }), { ctrl: true, shift: true })).toEqual({ type: 'ungroup' });
    }
    expect(act('g', piece())).toBeNull();
    expect(act('g', piece(), { ctrl: true, alt: true })).toBeNull();
  });

  it('Alt+Shift+Right puts the pick in the group above, Alt+Shift+Left takes it out', () => {
    for (const byMouse of [false, true]) {
      expect(act('ArrowRight', piece({ byMouse }), { alt: true, shift: true })).toEqual({ type: 'putIn' });
      expect(act('ArrowLeft', piece({ byMouse, hasParent: true }), { alt: true, shift: true })).toEqual({ type: 'takeOut' });
    }
    // (Alt alone, or with Ctrl, is the browser's / the card's)
    expect(act('ArrowRight', piece(), { alt: true })).toBeNull();
    expect(act('ArrowLeft', piece(), { alt: true })).toBeNull();
    expect(act('ArrowRight', piece(), { alt: true, shift: true, ctrl: true })).toBeNull();
  });

  it('other keys are not the tree\'s', () => {
    for (const key of ['a', 'Tab', 'Escape', 'PageDown', '1']) expect(act(key, piece())).toBeNull();
    expect(act('c', piece(), { ctrl: true })).toBeNull();
    expect(act('v', piece(), { ctrl: true })).toBeNull();
    expect(act('a', piece(), { ctrl: true })).toBeNull();
  });
});

describe('treeKeyAction: a row the mouse focused leaves the arrows to the card', () => {
  it('arrows, Enter, Space, Home and End are null (they nudge, edit lettering ...)', () => {
    for (const ctx of [piece({ byMouse: true }), group({ byMouse: true, expanded: false }), piece({ byMouse: true, hasParent: true })]) {
      for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Home', 'End']) expect(act(key, ctx), key).toBeNull();
    }
  });
});

// ---------------------------------------------------------------------------------------------------------- the rows

/** a, b, c, d bottom to top; "Snowman" (g_1) holds b and c. Rows, top first, open: d, g_1, c, b, a. */
function card() {
  const p = createProject();
  const [a, b, c, d] = (['star', 'moon', 'heart', 'circle'] as const).map((s) => createShapeLayer(p, s));
  const project: Pick<Project, 'layers' | 'groups'> = {
    layers: [a, b, c, d],
    groups: { v: 1, list: [{ id: 'g_1', name: 'Snowman', visible: true, locked: false }], parent: { [b.id]: 'g_1', [c.id]: 'g_1' } },
  };
  const g = 'g_1' as ID;
  const open: RowLite[] = [
    { kind: 'layer', id: d.id, depth: 0, parentId: null },
    { kind: 'group', id: g, depth: 0, parentId: null, expanded: true },
    { kind: 'layer', id: c.id, depth: 1, parentId: g },
    { kind: 'layer', id: b.id, depth: 1, parentId: g },
    { kind: 'layer', id: a.id, depth: 0, parentId: null },
  ];
  const closed: RowLite[] = [open[0], { kind: 'group', id: g, depth: 0, parentId: null, expanded: false }, open[4]];
  return { project, a: a.id, b: b.id, c: c.id, d: d.id, g, open, closed };
}

describe('where focus goes', () => {
  it('prev, next, first and last over the visible rows; the ends stay put', () => {
    const { open, a, d, g, c } = card();
    expect(navTarget(open, d, 'next')).toBe(g);
    expect(navTarget(open, g, 'next')).toBe(c);
    expect(navTarget(open, g, 'prev')).toBe(d);
    expect(navTarget(open, d, 'prev')).toBeNull();
    expect(navTarget(open, a, 'next')).toBeNull();
    expect(navTarget(open, c, 'first')).toBe(d);
    expect(navTarget(open, c, 'last')).toBe(a);
    expect(navTarget(open, d, 'first')).toBeNull();
    expect(navTarget(open, 'nope', 'next')).toBeNull();
    expect(navTarget([], d, 'first')).toBeNull();
  });

  it('Left goes to the group row, Right into the first row of an open group', () => {
    const { open, closed, g, c, b } = card();
    expect(parentRowId(open, b)).toBe(g);
    expect(parentRowId(open, g)).toBeNull();
    expect(firstChildId(open, g)).toBe(c);
    expect(firstChildId(closed, g)).toBeNull();
    expect(firstChildId(open, b)).toBeNull();
  });

  it('isInRow: a row is in a group when it is that group or sits under it', () => {
    const { open, g, b, a } = card();
    expect(isInRow(open, b, g)).toBe(true);
    expect(isInRow(open, g, g)).toBe(true);
    expect(isInRow(open, a, g)).toBe(false);
  });

  it('rowIdFor: the row that shows a piece (a closed group shows its pieces)', () => {
    const { project, open, closed, b, g, a } = card();
    expect(rowIdFor(project, open, b)).toBe(b);
    expect(rowIdFor(project, closed, b)).toBe(g);
    expect(rowIdFor(project, closed, a)).toBe(a);
    expect(rowIdFor(project, open, 'nope')).toBeNull();
  });

  it('after a delete: the first row below that stays, else the nearest above, else nothing', () => {
    const { project, open, a, b, c, g } = card();
    const after = (selection: ID[]) => focusAfterRemoval(open, pickStates(project, open, selection));
    expect(after([b, c])).toBe(a); // the group row and its pieces go together
    expect(after([a])).toBe(b);
    expect(after([])).toBeNull();
    expect(after([a, b, c, g].filter((x) => x !== g))).toBe(open[0].id);
  });
});

describe('what a click on a row picks', () => {
  const noMods = { shift: false, ctrl: false };
  const set = (x: readonly ID[]) => new Set(x);

  it('a piece row picks the piece; a group row picks every piece inside it', () => {
    const { project, open, d, g, b, c } = card();
    expect(pickFromRow(project, open, [], null, d, noMods)).toEqual({ selection: [d], anchor: d });
    const r = pickFromRow(project, open, [], null, g, noMods);
    expect(set(r.selection)).toEqual(set([b, c]));
    expect(r.anchor).toBe(g);
  });

  it('Ctrl adds the row\'s pieces, or takes them all away when they are all picked', () => {
    const { project, open, d, g, b, c } = card();
    expect(set(pickFromRow(project, open, [d], d, g, { shift: false, ctrl: true }).selection)).toEqual(set([d, b, c]));
    expect(set(pickFromRow(project, open, [d, b, c], g, g, { shift: false, ctrl: true }).selection)).toEqual(set([d]));
    // (one piece of the group picked: Ctrl+click on the group completes it, as the group is not all picked)
    expect(set(pickFromRow(project, open, [b], b, g, { shift: false, ctrl: true }).selection)).toEqual(set([b, c]));
    expect(pickFromRow(project, open, [d], d, d, { shift: false, ctrl: true }).selection).toEqual([]);
  });

  it('Shift picks the range of visible rows from the anchor; a group row stands for its pieces, once; the anchor stays', () => {
    const { project, open, d, a, g, b, c } = card();
    const r = pickFromRow(project, open, [d], d, a, { shift: true, ctrl: false });
    expect(set(r.selection)).toEqual(set([d, b, c, a]));
    expect(r.selection).toHaveLength(4);
    expect(r.anchor).toBe(d);
    // a range that ends on the group row picks the whole group
    expect(set(pickFromRow(project, open, [d], d, g, { shift: true, ctrl: false }).selection)).toEqual(set([d, b, c]));
  });

  it('Ctrl+Shift adds the range to what is picked', () => {
    const { project, open, d, a, b, c } = card();
    const r = pickFromRow(project, open, [a], a, c, { shift: true, ctrl: true });
    expect(set(r.selection)).toEqual(set([a, b, c]));
    expect(pickFromRow(project, open, [a, d], a, b, { shift: true, ctrl: true }).selection).toContain(d);
  });

  it('Shift with no anchor on screen is a plain pick', () => {
    const { project, open, a } = card();
    expect(pickFromRow(project, open, [], null, a, { shift: true, ctrl: false })).toEqual({ selection: [a], anchor: a });
    expect(pickFromRow(project, open, [], 'gone', a, { shift: true, ctrl: false })).toEqual({ selection: [a], anchor: a });
  });

  it('an anchor inside a closed group counts as the group row', () => {
    const { project, closed, a, b, c } = card();
    const r = pickFromRow(project, closed, [b], b, a, { shift: true, ctrl: false });
    expect(set(r.selection)).toEqual(set([b, c, a]));
  });
});

describe('how a row looks picked', () => {
  it('a whole group picked: the group row is picked, its pieces are inside it', () => {
    const { project, open, g, b, c, a, d } = card();
    const s = pickStates(project, open, [b, c]);
    expect(s.get(g)).toBe('picked');
    expect(s.get(b)).toBe('inside');
    expect(s.get(c)).toBe('inside');
    expect(s.get(a)).toBe('none');
    expect(s.get(d)).toBe('none');
  });

  it('one piece of a group picked (the group open): the piece row is picked, the group row is not', () => {
    const { project, open, g, b, c } = card();
    const s = pickStates(project, open, [b]);
    expect(s.get(b)).toBe('picked');
    expect(s.get(c)).toBe('none');
    expect(s.get(g)).toBe('none');
  });

  it('the group closed with a piece picked inside: a tick on the group row', () => {
    const { project, closed, g, b, c } = card();
    expect(pickStates(project, closed, [b]).get(g)).toBe('tick');
    // (a whole group picked while closed is picked, not ticked)
    expect(pickStates(project, closed, [b, c]).get(g)).toBe('picked');
  });

  it('an ordinary row: picked or not', () => {
    const { project, open, a, d } = card();
    const s = pickStates(project, open, [a]);
    expect(s.get(a)).toBe('picked');
    expect(s.get(d)).toBe('none');
    expect(pickStates(project, [], [a]).size).toBe(0);
  });
});

describe('the one Tab stop', () => {
  it('nothing picked: the top row', () => {
    const { project, open, d } = card();
    expect(tabStopId(project, open, [])).toBe(d);
    expect(tabStopId(project, [], [])).toBeUndefined();
  });

  it('a picked piece: its row; a picked group: the group row; a piece inside a closed group: the group row', () => {
    const { project, open, closed, a, b, c, g } = card();
    expect(tabStopId(project, open, [a])).toBe(a);
    expect(tabStopId(project, open, [b])).toBe(b);
    expect(tabStopId(project, open, [b, c])).toBe(g);
    expect(tabStopId(project, closed, [b])).toBe(g);
  });

  it('a pick that has no row on screen falls back to the top row', () => {
    const { project, open, d } = card();
    expect(tabStopId(project, open, ['gone'])).toBe(d);
  });
});

describe('picking a piece opens its closed groups (but picking a group does not)', () => {
  it('a piece inside a closed group opens it', () => {
    const { project, b, g } = card();
    expect(ancestorsToReveal(project, [b], new Set([g]))).toEqual([g]);
  });

  it('a group picked as a whole stays closed', () => {
    const { project, b, c, g } = card();
    expect(ancestorsToReveal(project, [b, c], new Set([g]))).toEqual([]);
  });

  it('a piece outside any group, or nothing closed: nothing to open', () => {
    const { project, a, b, g } = card();
    expect(ancestorsToReveal(project, [a], new Set([g]))).toEqual([]);
    expect(ancestorsToReveal(project, [b], new Set())).toEqual([]);
    expect(ancestorsToReveal(project, [], new Set([g]))).toEqual([]);
  });

  it('a flat card never has anything to open', () => {
    const p = createProject();
    const [a] = (['star'] as const).map((s) => createShapeLayer(p, s));
    expect(ancestorsToReveal({ layers: [a], groups: undefined as unknown as Project['groups'] }, [a.id], new Set(['x']))).toEqual([]);
  });
});
