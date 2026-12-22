import { describe, expect, it } from 'vitest';
import * as groupsApi from '../groups';
import {
  EMPTY_INDEX,
  MAX_GROUP_DEPTH,
  buildForest,
  clipGroupName,
  copyGroupName,
  deepMembers,
  directChildren,
  flattenForest,
  forestParents,
  groupIndex,
  isGroupId,
  isGroupSelected,
  newGroupId,
  newGroupIds,
  nextGroupName,
  pruneForest,
  pruneGroups,
  selectionUnits,
  treeRows,
  ungroupTargets,
  unitFor,
  validateGroups,
  type GroupSet,
} from '../groups';
import * as healApi from '../groupsHeal';
import * as opsApi from '../groupsOps';
import type { Layer, Project } from '../types';
import { CARD_LAYER_KINDS } from '../../project/history/restore';
import { bare, ids, mk, mkLayer } from './groupsKit';

const nodeFs = async (): Promise<{ readFileSync(p: string, enc: 'utf8'): string }> =>
  (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string, enc: 'utf8'): string };
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const MODEL = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/model';

// a three-level card: top-level a, then group G1 { b, G2 { c, d }, e }, then f
const nested = (): Project => mk(['a', ['G1', 'b', ['G2', 'c', 'd'], 'e'], 'f']);

describe('GRP-01 the API exists and the layer model is untouched', () => {
  it('exports the model, heal and ops functions the later lanes call', () => {
    for (const name of [
      'groupIndex', 'isGroupId', 'directChildren', 'deepMembers', 'selectionUnits', 'isGroupSelected', 'unitFor',
      'treeRows', 'validateGroups', 'newGroupId', 'newGroupIds', 'nextGroupName', 'ungroupTargets', 'pruneGroups',
      'buildForest', 'flattenForest', 'forestParents', 'pruneForest', 'clipGroupName', 'copyGroupName',
    ] as const) {
      expect(typeof groupsApi[name], name).toBe('function');
    }
    for (const name of ['relinearise', 'healGroups', 'repairGroups', 'healAfterProduce', 'normalizeGroups'] as const) {
      expect(typeof healApi[name], name).toBe('function');
    }
    for (const name of [
      'applyGroup', 'applyUngroup', 'applyMoveRelative', 'applyRestackWithinParent', 'applyRename', 'applySetVisible', 'applySetLocked',
      'applyDeleteGroups', 'planDuplicate', 'applyDuplicate', 'clipboardFor', 'planPaste', 'applyPaste', 'applyFlip',
    ] as const) {
      expect(typeof opsApi[name], name).toBe('function');
    }
  });

  it('MAX_GROUP_DEPTH is the one constant, 1 in the first release', () => {
    expect(MAX_GROUP_DEPTH).toBe(1);
  });

  it('adds no layer kind of its own: the kinds of the file reader stay the kinds of the type (glitter is the sixth, the craft box the seventh)', () => {
    const kinds: Layer['kind'][] = ['image', 'text', 'shape', 'tape', 'glue', 'glitter', 'craft'];
    expect([...CARD_LAYER_KINDS].sort()).toEqual([...kinds].sort());
    // (an eighth kind would make this assignment a type error)
    const check: Record<Layer['kind'], true> = { image: true, text: true, shape: true, tape: true, glue: true, glitter: true, craft: true };
    expect(Object.keys(check).length).toBe(7);
  });

  it('the group files import nothing from state/ or ui/', async () => {
    const fs = await nodeFs();
    for (const f of ['groups.ts', 'groupsHeal.ts', 'groupsOps.ts']) {
      const src = fs.readFileSync(`${MODEL}/${f}`, 'utf8');
      const imports = src.split('\n').filter((l) => /^\s*(import|export)\b.*\bfrom\b/.test(l) || /^\s*\}\s*from\s/.test(l));
      for (const l of imports) expect(l, `${f}: ${l}`).not.toMatch(/\/(state|ui)\//);
    }
  });
});

describe('GRP-02 no groups, no change', () => {
  it('a card without groups gets the shared EMPTY_INDEX and reads cost nothing', () => {
    const p = mk(['a', 'b', 'c']);
    expect(groupIndex(p)).toBe(EMPTY_INDEX);
    expect(groupIndex(bare([], { v: 1, list: [], parent: {} }))).toBe(EMPTY_INDEX);
    expect(EMPTY_INDEX.empty).toBe(true);
    const l = mkLayer('x', { visible: false, locked: true });
    expect(EMPTY_INDEX.visible(l)).toBe(false);
    expect(EMPTY_INDEX.locked(l)).toBe(true);
    expect(EMPTY_INDEX.ancestors('x')).toEqual([]);
  });

  it('the heal returns its input object', () => {
    const p = mk(['a', 'b', 'c']);
    expect(healApi.healGroups(p)).toBe(p);
    expect(healApi.healAfterProduce(p, p)).toBe(p);
    const q = { ...p, layers: [...p.layers].reverse() };
    expect(healApi.healAfterProduce(p, q)).toBe(q);
  });

  it('tree rows of a flat card are the layers, top of the stack first', () => {
    const p = mk(['a', 'b', 'c']);
    const rows = treeRows(p, new Set());
    expect(rows.map((r) => [r.id, r.kind, r.depth, r.parentId, r.posInSet, r.setSize, r.pieces])).toEqual([
      ['c', 'layer', 0, null, 1, 3, 1],
      ['b', 'layer', 0, null, 2, 3, 1],
      ['a', 'layer', 0, null, 3, 3, 1],
    ]);
  });
});

describe('the index: inherited visible and locked state', () => {
  it('a piece is hidden or locked when it or any ancestor group is', () => {
    const p = mk(['a', ['G1', 'b', ['G2', 'c']]], { groups: { G1: { visible: false }, G2: { locked: true } }, layers: { a: { locked: true } } });
    const gi = groupIndex(p);
    expect(gi.empty).toBe(false);
    const [a, b, c] = p.layers;
    expect([a, b, c].map((l) => gi.visible(l))).toEqual([true, false, false]);
    expect([a, b, c].map((l) => gi.locked(l))).toEqual([true, false, true]);
    expect(gi.hiddenByGroup('c')).toBe(true);
    expect(gi.lockedByGroup('b')).toBe(false);
    expect(gi.lockedByGroup('c')).toBe(true);
    expect(gi.ancestors('c')).toEqual(['G2', 'G1']);
    expect(gi.depthOf('c')).toBe(2);
    expect(gi.depthOf('G2')).toBe(1);
    expect(gi.depthOf('a')).toBe(0);
    expect(gi.parentOf('b')).toBe('G1');
    expect(gi.group('G2')?.locked).toBe(true);
    expect(isGroupId(p, 'G1')).toBe(true);
    expect(isGroupId(p, 'a')).toBe(false);
  });

  it('is memoised on the groups object, not on layers (a drag changes layers every frame)', () => {
    const p = nested();
    const moved = { ...p, layers: p.layers.map((l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + 1 } })) };
    expect(groupIndex(moved)).toBe(groupIndex(p));
    const other = { ...p, groups: { ...p.groups!, list: [...p.groups!.list] } };
    expect(groupIndex(other)).not.toBe(groupIndex(p));
  });

  it('survives a cycle and garbage without looping or throwing', () => {
    const p = mk(['a', ['G1', 'b']]);
    const cyc: Project = { ...p, groups: { v: 1, list: [...p.groups!.list, { id: 'G2', name: 'G2', visible: false, locked: false }], parent: { b: 'G1', G1: 'G2', G2: 'G1' } } };
    const gi = groupIndex(cyc);
    expect(gi.ancestors('b').length).toBeLessThanOrEqual(2);
    expect(gi.hiddenByGroup('b')).toBe(true);
    expect(() => treeRows(cyc, new Set())).not.toThrow();
    expect(() => groupIndex({ groups: { v: 1, list: 'no', parent: null } as unknown as GroupSet })).not.toThrow();
  });
});

describe('structure: children, members, tree rows', () => {
  it('directChildren and deepMembers list nodes bottom to top', () => {
    const p = nested();
    expect(directChildren(p, null)).toEqual(['a', 'G1', 'f']);
    expect(directChildren(p, 'G1')).toEqual(['b', 'G2', 'e']);
    expect(directChildren(p, 'G2')).toEqual(['c', 'd']);
    expect(deepMembers(p, 'G1')).toEqual(['b', 'c', 'd', 'e']);
    expect(deepMembers(p, 'G2')).toEqual(['c', 'd']);
    expect(deepMembers(p, 'a')).toEqual([]);
    expect(directChildren(mk(['a', 'b']), null)).toEqual(['a', 'b']);
  });

  it('the forest round-trips: flatten gives the layers, parents give the record', () => {
    const p = nested();
    const f = buildForest(p);
    expect(flattenForest(f)).toEqual(ids(p));
    expect(forestParents(f)).toEqual(p.groups!.parent);
    f.kids.get('G2')!.length = 0;
    expect(pruneForest(f)).toEqual(['G2']);
    expect(flattenForest(f)).toEqual(['a', 'b', 'e', 'f']);
  });

  it('treeRows: top first, a group row before its members, closed groups hide them, aria numbers', () => {
    const p = nested();
    const rows = treeRows(p, new Set());
    expect(rows.map((r) => `${'  '.repeat(r.depth)}${r.id}`)).toEqual(['f', 'G1', '  e', '  G2', '    d', '    c', '  b', 'a']);
    const g1 = rows.find((r) => r.id === 'G1')!;
    expect(g1).toMatchObject({ kind: 'group', depth: 0, parentId: null, posInSet: 2, setSize: 3, pieces: 4 });
    expect(rows.find((r) => r.id === 'c')).toMatchObject({ kind: 'layer', depth: 2, parentId: 'G2', posInSet: 2, setSize: 2, pieces: 1 });
    expect(rows.find((r) => r.id === 'G2')).toMatchObject({ posInSet: 2, setSize: 3, pieces: 2 });
    const closed = treeRows(p, new Set(['G2']));
    expect(closed.map((r) => r.id)).toEqual(['f', 'G1', 'e', 'G2', 'b', 'a']);
    expect(treeRows(p, new Set(['G1'])).map((r) => r.id)).toEqual(['f', 'G1', 'a']);
  });

  it('treeRows is memoised on layers, groups and the closed set', () => {
    const p = nested();
    const closed = new Set<string>();
    const rows = treeRows(p, closed);
    expect(treeRows(p, closed)).toBe(rows);
    expect(treeRows(p, new Set())).not.toBe(rows);
    expect(treeRows({ ...p, layers: [...p.layers] }, closed)).not.toBe(rows);
  });

  it('isGroupSelected needs every piece', () => {
    const p = nested();
    expect(isGroupSelected(p, 'G2', ['c', 'd'])).toBe(true);
    expect(isGroupSelected(p, 'G2', ['c'])).toBe(false);
    expect(isGroupSelected(p, 'G1', ['b', 'c', 'd', 'e', 'a'])).toBe(true);
    expect(isGroupSelected(p, 'nope', ['c'])).toBe(false);
  });
});

describe('GRP-20 selection units', () => {
  it('outermost fully picked groups plus loose pieces, bottom to top', () => {
    const p = nested();
    expect(selectionUnits(p, ['e', 'b', 'c', 'd'])).toEqual(['G1']);
    expect(selectionUnits(p, ['c', 'd'])).toEqual(['G2']);
    expect(selectionUnits(p, ['c'])).toEqual(['c']);
    expect(selectionUnits(p, ['c', 'd', 'b'])).toEqual(['b', 'G2']);
    expect(selectionUnits(p, ['f', 'c', 'd', 'a'])).toEqual(['a', 'G2', 'f']);
    expect(selectionUnits(p, ['b', 'c', 'd', 'e', 'f'])).toEqual(['G1', 'f']);
    expect(selectionUnits(p, ['nope'])).toEqual([]);
    expect(selectionUnits(p, ['G2'])).toEqual(['G2']); // a group id counts as its pieces
    expect(selectionUnits(mk(['a', 'b', 'c']), ['c', 'a'])).toEqual(['a', 'c']);
  });

  it('a wrapper group (its only child is a group) is covered', () => {
    const p = mk(['a', ['W', ['I', 'b', 'c']], 'd']);
    expect(selectionUnits(p, ['b', 'c'])).toEqual(['W']);
    expect(selectionUnits(p, ['b'])).toEqual(['b']);
    expect(selectionUnits(p, ['b', 'c', 'd'])).toEqual(['W', 'd']);
  });

  it('ungroupTargets: the picked groups, else the group each loose piece sits in', () => {
    const p = nested();
    expect(ungroupTargets(p, ['c', 'd'])).toEqual(['G2']);
    expect(ungroupTargets(p, ['c'])).toEqual(['G2']);
    expect(ungroupTargets(p, ['c', 'e'])).toEqual(['G2', 'G1']);
    expect(ungroupTargets(p, ['a'])).toEqual([]);
    expect(ungroupTargets(mk(['a', 'b']), ['a'])).toEqual([]);
  });
});

describe('GRP-20 unitFor: the click rule', () => {
  // a b [G: c d] e
  const p = mk(['a', 'b', ['G', 'c', 'd'], 'e']);

  it('a plain click picks the outermost group; a loose piece picks itself', () => {
    const r = unitFor(p, 'c', [], {});
    expect(r).toMatchObject({ unit: 'G', pieces: ['c', 'd'], down: ['c', 'd'], up: null });
    expect(unitFor(p, 'a', ['b'], {})).toMatchObject({ unit: 'a', down: ['a'], up: null });
  });

  it('a click on a picked member keeps the pick for the drag and narrows one level on release', () => {
    const sel = ['c', 'd'];
    const r = unitFor(p, 'd', sel, {});
    expect(r.down).toBe(sel); // the same array: nothing changes at pointer-down
    expect(r.up).toEqual(['d']);
  });

  it('a click on a member of a multi-pick of loose pieces picks that piece (today\'s rule)', () => {
    const flat = mk(['a', 'b', 'c']);
    const sel = ['a', 'b'];
    const r = unitFor(flat, 'b', sel, {});
    expect(r.down).toBe(sel);
    expect(r.up).toEqual(['b']);
    expect(unitFor(flat, 'b', ['b'], {}).up).toBeNull();
  });

  it('a mixed pick (a group and a loose piece) narrows to the unit under the pointer', () => {
    const r = unitFor(p, 'c', ['a', 'c', 'd'], {});
    expect(r.up).toEqual(['c', 'd']);
  });

  it('Shift adds a unit, and removes a fully picked one only on release', () => {
    expect(unitFor(p, 'c', ['a'], { shift: true })).toMatchObject({ down: ['a', 'c', 'd'], up: null });
    const sel = ['a', 'c', 'd'];
    const r = unitFor(p, 'd', sel, { shift: true });
    expect(r.down).toBe(sel);
    expect(r.up).toEqual(['a']);
    expect(unitFor(p, 'c', ['a', 'c'], { shift: true }).down).toEqual(['a', 'c', 'd']); // a half-picked group is completed
  });

  it('Alt picks just the piece; on a picked piece the pick stays at pointer-down so Alt-drag copies it', () => {
    expect(unitFor(p, 'c', [], { alt: true })).toMatchObject({ unit: 'c', down: ['c'], up: null });
    const sel = ['c', 'd'];
    const r = unitFor(p, 'c', sel, { alt: true });
    expect(r.down).toBe(sel);
    expect(r.up).toEqual(['c']);
    expect(unitFor(p, 'c', ['a'], { alt: true, shift: true })).toMatchObject({ down: ['a', 'c'], up: null });
    expect(unitFor(p, 'c', ['a', 'c'], { alt: true, shift: true }).up).toEqual(['a']);
  });

  it('nested groups at depth 3: a second click on the picked set picks only that piece (owner note), whatever the level', () => {
    const n = mk([['O', 'a', ['M', 'b', ['I', 'c', 'd']], 'e'], 'f']);
    const all = ['a', 'b', 'c', 'd', 'e'];
    expect(unitFor(n, 'c', [], {})).toMatchObject({ unit: 'O', down: all });
    expect(unitFor(n, 'c', all, {}).up).toEqual(['c']);
    expect(unitFor(n, 'c', ['b', 'c', 'd'], {}).up).toEqual(['c']);
    expect(unitFor(n, 'c', ['c', 'd'], {}).up).toEqual(['c']);
    expect(unitFor(n, 'c', ['c'], {}).up).toBeNull();
    expect(unitFor(n, 'e', all, {}).up).toEqual(['e']);
  });

  it('a wrapper group does not narrow to the same set', () => {
    const w = mk([['W', ['I', 'b', 'c']], 'd']);
    // the pick is exactly I's pieces (= W's pieces): the next distinct set on the path is the piece
    expect(unitFor(w, 'b', ['b', 'c'], {}).up).toEqual(['b']);
  });

  it('a group of one piece: a click on its piece changes nothing', () => {
    const one = mk([['G', 'a'], 'b']);
    expect(unitFor(one, 'a', [], {})).toMatchObject({ unit: 'G', down: ['a'] });
    expect(unitFor(one, 'a', ['a'], {}).up).toBeNull();
  });

  it('an unknown piece changes nothing', () => {
    const sel = ['a'];
    expect(unitFor(p, 'zzz', sel, {})).toMatchObject({ down: sel, up: null, pieces: [] });
  });
});

describe('validateGroups: the invariants', () => {
  const base = (): GroupSet => ({ v: 1, list: [{ id: 'G', name: 'G', visible: true, locked: false }], parent: { b: 'G', c: 'G' } });
  const card = (gs: GroupSet | undefined, order = ['a', 'b', 'c', 'd']): Project => bare(order.map((i) => mkLayer(i)), gs);

  it('accepts no groups and a valid set', () => {
    expect(validateGroups(card(undefined))).toBeNull();
    expect(validateGroups(card(base()))).toBeNull();
  });

  it('I1 ids: duplicates, a piece id, __proto__, empty', () => {
    const dup = base();
    dup.list.push({ id: 'G', name: 'x', visible: true, locked: false });
    expect(validateGroups(card(dup))).toMatch(/twice/);
    expect(validateGroups(card({ ...base(), list: [{ id: 'a', name: 'a', visible: true, locked: false }], parent: { b: 'a', c: 'a' } }))).toMatch(/piece id/);
    expect(validateGroups(card({ ...base(), list: [{ id: '__proto__', name: 'p', visible: true, locked: false }], parent: {} }))).toMatch(/usable id/);
    expect(validateGroups(card({ ...base(), list: [{ id: '', name: 'p', visible: true, locked: false }], parent: {} }))).toMatch(/usable id/);
  });

  it('I2 parent entries: stale key, a value that is not a group, self, a cycle', () => {
    expect(validateGroups(card({ ...base(), parent: { b: 'G', c: 'G', zz: 'G' } }))).toMatch(/stale/);
    expect(validateGroups(card({ ...base(), parent: { b: 'G', c: 'a' } }))).toMatch(/not a group/);
    const two: GroupSet = { v: 1, list: [...base().list, { id: 'H', name: 'H', visible: true, locked: false }], parent: { b: 'G', c: 'G', G: 'H', H: 'G' } };
    expect(validateGroups(card(two))).toMatch(/cycle/);
    const self: GroupSet = { ...base(), parent: { b: 'G', c: 'G', G: 'G' } };
    expect(validateGroups(card(self))).toMatch(/own parent/);
  });

  it('I3 no empty group, I4 contiguity, I7 no empty set', () => {
    expect(validateGroups(card({ ...base(), list: [...base().list, { id: 'E', name: 'E', visible: true, locked: false }] }))).toMatch(/empty/);
    expect(validateGroups(card(base(), ['b', 'a', 'c', 'd']))).toMatch(/not contiguous/);
    expect(validateGroups(card({ v: 1, list: [], parent: {} }))).toMatch(/must be absent/);
  });

  it('I5 depth follows the limit given', () => {
    const p = mk([['O', ['I', 'a', 'b']], 'c']);
    expect(validateGroups(p)).toMatch(/deeper than 1/);
    expect(validateGroups(p, 2)).toBeNull();
    expect(validateGroups(mk([['O', ['M', ['I', ['X', 'a']]]]]), 3)).toMatch(/deeper than 3/);
  });

  it('wrong shapes are reported, never thrown', () => {
    expect(validateGroups({ ...card(undefined), groups: null } as unknown as Project)).toMatch(/not an object/);
    expect(validateGroups(card({ ...base(), v: 2 } as unknown as GroupSet))).toMatch(/v is not 1/);
    expect(validateGroups(card({ ...base(), list: 'x' } as unknown as GroupSet))).toMatch(/list/);
    expect(validateGroups(card({ ...base(), parent: [] } as unknown as GroupSet))).toMatch(/record/);
  });
});

describe('group ids and names (counted, never random)', () => {
  it('the id is a deterministic counter: the smallest g_N that is neither a group nor a piece', () => {
    expect(newGroupId(mk(['a', 'b']))).toBe('g_1');
    expect(newGroupId(mk(['a', ['g_1', 'b', 'c']]))).toBe('g_2');
    expect(newGroupId(mk(['a', ['g_2', 'b', 'c']]))).toBe('g_1');
    expect(newGroupId(mk(['g_1', 'g_2', 'a']))).toBe('g_3'); // never a layer id
    expect(newGroupIds(mk(['a']), 3)).toEqual(['g_1', 'g_2', 'g_3']);
    expect(newGroupIds(mk(['a', ['g_2', 'b']]), 2)).toEqual(['g_1', 'g_3']);
    expect(newGroupId(mk(['a']), ['g_1'])).toBe('g_2');
  });

  it('asking twice gives the same id (the counter reads the card, it has no state)', () => {
    const p = mk(['a', 'b']);
    expect(newGroupId(p)).toBe(newGroupId(p));
  });

  it('does not touch the seeded random source (ids=fixed runs never shift)', async () => {
    const { setSeededRandom, newId } = await import('../../util/random');
    setSeededRandom(5);
    const a = newId('l_');
    setSeededRandom(5);
    newGroupId(mk(['a']));
    newGroupIds(mk(['a']), 4);
    expect(newId('l_')).toBe(a);
    setSeededRandom(null);
  });

  it('default names are "Group N" with the smallest unused N', () => {
    expect(nextGroupName(mk(['a']))).toBe('Group 1');
    expect(nextGroupName(mk(['a', ['g_1', 'b'], ['g_2', 'c']], { groups: { g_1: { name: 'Group 1' }, g_2: { name: 'Group 2' } } }))).toBe('Group 3');
    expect(nextGroupName(mk(['a', ['g_2', 'c']], { groups: { g_2: { name: 'Group 2' } } }))).toBe('Group 1');
    expect(nextGroupName(mk(['a']), ['Group 1', 'Group 2'])).toBe('Group 3');
  });

  it('names are trimmed and clipped to 80 characters without splitting a pair', () => {
    expect(clipGroupName('  Sleigh  ')).toBe('Sleigh');
    expect(clipGroupName('x'.repeat(100))).toHaveLength(80);
    const emoji = '\u{1F384}'.repeat(100);
    expect([...clipGroupName(emoji)]).toHaveLength(80);
    expect(copyGroupName('Sleigh')).toBe('Sleigh copy');
    expect(copyGroupName('Sleigh copy')).toBe('Sleigh copy');
    expect(copyGroupName('Sleigh copy 2')).toBe('Sleigh copy 2');
  });
});

describe('pruneGroups', () => {
  it('returns the same set when nothing needs dropping, undefined when no group is left', () => {
    const p = mk(['a', ['G', 'b', 'c']]);
    expect(pruneGroups(p.layers, p.groups)).toBe(p.groups);
    expect(pruneGroups(p.layers.slice(0, 1), p.groups)).toBeUndefined();
    expect(pruneGroups(p.layers, undefined)).toBeUndefined();
  });

  it('drops stale keys and empty groups to a fixpoint', () => {
    const p = mk([['O', ['I', 'b', 'c'], 'd']]);
    const gone = pruneGroups(p.layers.filter((l) => l.id !== 'b' && l.id !== 'c'), p.groups)!;
    expect(gone.list.map((g) => g.id)).toEqual(['O']);
    expect(gone.parent).toEqual({ d: 'O' });
    expect(pruneGroups(p.layers.filter((l) => l.id !== 'd'), p.groups)!.parent).toEqual({ b: 'I', c: 'I', I: 'O' });
  });
});
