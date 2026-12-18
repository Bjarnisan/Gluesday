import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { layerScaleXY } from '../../engine/layerGeometry';
import { MAX_GROUP_DEPTH, groupIndex, newGroupId, selectionUnits, validateGroups, type GroupedProject } from '../groups';
import { healAfterProduce, healGroups } from '../groupsHeal';
import {
  GROUP_MESSAGES,
  applyDeleteGroups,
  applyDuplicate,
  applyFlip,
  applyGroup,
  applyMoveRelative,
  applyPaste,
  applyRename,
  applyRestackWithinParent,
  applySetLocked,
  applySetVisible,
  applyUngroup,
  clipboardFor,
  depthMessage,
  planDuplicate,
  planPaste,
  type Refusal,
} from '../groupsOps';
import type { GlueLayer, Layer } from '../types';
import { ids, makeCloner, membersOf, mk, mkGlue, mkLayer, mkTape, run } from './groupsKit';

/** The operation succeeded; hands back its result typed. */
function ok<T extends { ok: true }>(r: T | Refusal): T {
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r;
}
function refused(r: { ok: boolean }): string {
  expect(r.ok).toBe(false);
  return (r as Refusal).reason;
}
/** The card is valid and the heal leaves it alone (every op result is a fixpoint of the heal). */
function sound(p: GroupedProject, depth = 1): void {
  expect(validateGroups(p, depth)).toBeNull();
  expect(healGroups(p, depth)).toBe(p);
}

describe('GRP-03 group then ungroup: render identity', () => {
  it('a contiguous group leaves layers untouched, and ungroup brings the very same card back', () => {
    const p0 = mk(['a', 'b', 'c', 'd']);
    const g = run(p0, (d) => applyGroup(d, ['b', 'c'], 'g_1'));
    const res = ok(g.result);
    expect(res).toMatchObject({ groupId: 'g_1', name: 'Group 1', units: ['b', 'c'], pieces: ['b', 'c'], contiguous: true });
    expect(g.next.layers).toBe(p0.layers); // not even a new array
    expect(g.next.groups).toEqual({ v: 1, list: [{ id: 'g_1', name: 'Group 1', visible: true, locked: false }], parent: { b: 'g_1', c: 'g_1' } });
    sound(g.next);

    const u = run(g.next, (d) => applyUngroup(d, ['g_1']));
    expect(ok(u.result)).toMatchObject({ dissolved: ['g_1'], freedPieces: ['b', 'c'], freedChildren: ['b', 'c'], baked: [] });
    expect(u.next.layers).toBe(p0.layers);
    expect('groups' in u.next).toBe(false);
    p0.layers.forEach((l, i) => expect(u.next.layers[i]).toBe(l));
  });

  it('hide then show restores the exact per-piece flags (nothing is written to a piece)', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd'], { layers: { c: { visible: false } } });
    const hid = run(p0, (d) => applySetVisible(d, ['G'], false));
    expect(hid.next.layers).toBe(p0.layers);
    const shown = run(hid.next, (d) => applySetVisible(d, ['G'], true));
    expect(shown.next.layers).toBe(p0.layers);
    expect(shown.next.layers[2].visible).toBe(false); // hidden by hand stays hidden
    expect(shown.next.groups).toEqual(p0.groups);
    expect(groupIndex(hid.next).visible(hid.next.layers[1])).toBe(false);
    expect(groupIndex(shown.next).visible(shown.next.layers[1])).toBe(true);
  });

  it('ungroup of a hidden or locked group bakes the state into its pieces, so nothing appears or becomes movable', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { visible: false, locked: true } }, layers: { c: { locked: true } } });
    const r = run(p0, (d) => applyUngroup(d, ['G']));
    const done = ok(r.result);
    expect(done.baked).toEqual(['b', 'c']);
    const [a, b, c, dd] = r.next.layers;
    expect([b.visible, b.locked, c.visible, c.locked]).toEqual([false, true, false, true]);
    expect(a).toBe(p0.layers[0]);
    expect(dd).toBe(p0.layers[3]);
    const gi = groupIndex(r.next);
    expect(gi.visible(b)).toBe(false);
    expect(gi.locked(b)).toBe(true);
  });
});

describe('applyGroup', () => {
  it('a non-contiguous pick: the group takes the slot of the topmost piece, the pieces between drop below it', () => {
    const p0 = mk(['a', 'x', 'b', 'y']);
    const { result, next } = run(p0, (d) => applyGroup(d, ['b', 'a'], 'g_1'));
    expect(ok(result)).toMatchObject({ pieces: ['a', 'b'], contiguous: false });
    expect(ids(next)).toEqual(['x', 'a', 'b', 'y']);
    expect(next.layers[1]).toBe(p0.layers[0]); // objects are moved, never copied
    sound(next);
  });

  it('is refused with a plain reason, and nothing changes', () => {
    const p0 = mk(['a', ['G', 'b', 'c', 'd'], 'e']);
    for (const [pick, reason] of [
      [['a'], GROUP_MESSAGES.pickTwo],
      [[], GROUP_MESSAGES.pickTwo],
      [['nope', 'a'], GROUP_MESSAGES.pickTwo],
      [['b', 'c', 'd'], GROUP_MESSAGES.alreadyGroup],
      [['G'], GROUP_MESSAGES.alreadyGroup],
      [['a', 'b', 'c', 'd'], depthMessage(1)], // a whole group as a unit: groups cannot go inside groups yet
      [['b', 'c'], depthMessage(1)], // pieces already inside a group would make a group inside a group
    ] as const) {
      const r = run(p0, (d) => applyGroup(d, pick, 'g_9'));
      expect(refused(r.result), JSON.stringify(pick)).toBe(reason);
      expect(r.next).toBe(p0);
    }
    expect(GROUP_MESSAGES.pickTwo).toBe('Pick two or more pieces to group them');
    expect(GROUP_MESSAGES.alreadyGroup).toBe('It is already a group');
    expect(depthMessage(1)).toBe('Groups cannot go inside groups yet. Ungroup first.');
    expect(refused(run(p0, (d) => applyGroup(d, ['a', 'e'], 'b')).result)).toBe(GROUP_MESSAGES.idInUse);
    expect(refused(run(p0, (d) => applyGroup(d, ['a', 'e'], 'G')).result)).toBe(GROUP_MESSAGES.idInUse);
  });

  it('at a deeper limit a group can hold groups and pieces of other groups, up to the limit', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], ['H', 'd', 'e']]);
    const r = run(p0, (d) => applyGroup(d, ['a', 'b', 'c'], 'g_1', 2));
    expect(ok(r.result).units).toEqual(['a', 'G']);
    expect(r.next.groups!.parent).toMatchObject({ a: 'g_1', G: 'g_1', b: 'G', c: 'G', d: 'H', e: 'H' });
    sound(r.next, 2);
    // one more level would be three deep
    const again = run(r.next, (d) => applyGroup(d, ['a', 'b', 'c', 'd', 'e'], 'g_2', 2));
    expect(refused(again.result)).toBe(depthMessage(2));
    expect(ok(run(r.next, (d) => applyGroup(d, ['a', 'b', 'c', 'd', 'e'], 'g_2', 3)).result).units).toEqual(['g_1', 'H']);
  });

  it('pieces from different groups leave their groups; the new group sits where the topmost one was', () => {
    const p0 = mk([['Q', 'a', 'b'], ['R', 'c', 'd']]);
    const r = run(p0, (d) => applyGroup(d, ['b', 'c'], 'g_1', 3));
    ok(r.result);
    expect(r.next.groups!.parent).toEqual({ a: 'Q', b: 'g_1', c: 'g_1', d: 'R', g_1: 'R' });
    expect(ids(r.next)).toEqual(['a', 'b', 'c', 'd']);
    sound(r.next, 3);
  });

  it('the default name counts up and the id comes from the caller (nothing random inside)', () => {
    const p0 = mk(['a', 'b', 'c', 'd']);
    const first = run(p0, (d) => applyGroup(d, ['a', 'b'], newGroupId(p0)));
    expect(ok(first.result).name).toBe('Group 1');
    const second = run(first.next, (d) => applyGroup(d, ['c', 'd'], newGroupId(first.next)));
    expect(ok(second.result)).toMatchObject({ groupId: 'g_2', name: 'Group 2' });
    // replay-safe: the same recipe on the same card gives the same card
    expect(run(p0, (d) => applyGroup(d, ['a', 'b'], 'g_1')).next).toEqual(first.next);
  });
});

describe('applyUngroup', () => {
  it('dissolves ONE level: the children take the place, a nested group stays a group', () => {
    const p0 = mk(['a', ['G1', 'b', ['G2', 'c', 'd'], 'e'], 'f']);
    const r = run(p0, (d) => applyUngroup(d, ['G1']));
    expect(ok(r.result)).toMatchObject({ dissolved: ['G1'], freedPieces: ['b', 'c', 'd', 'e'], freedChildren: ['b', 'G2', 'e'] });
    expect(r.next.layers).toBe(p0.layers);
    expect(r.next.groups).toEqual({ v: 1, list: [p0.groups!.list[1]], parent: { c: 'G2', d: 'G2' } });
    sound(r.next, 3);
  });

  it('both levels at once bake outermost first', () => {
    const p0 = mk(['a', ['G1', ['G2', 'b', 'c'], 'd']], { groups: { G1: { visible: false }, G2: { locked: true } } });
    const r = run(p0, (d) => applyUngroup(d, ['G2', 'G1']));
    const done = ok(r.result);
    expect(done.dissolved).toEqual(['G1', 'G2']);
    expect(r.next.layers.map((l) => [l.id, l.visible, l.locked])).toEqual([['a', true, false], ['b', false, true], ['c', false, true], ['d', false, false]]);
    expect('groups' in r.next).toBe(false);
  });

  it('a child group takes on the state of the group dissolved above it', () => {
    const p0 = mk([['G1', ['G2', 'b', 'c']]], { groups: { G1: { visible: false } } });
    const r = run(p0, (d) => applyUngroup(d, ['G1']));
    expect(r.next.groups!.list.map((g) => [g.id, g.visible])).toEqual([['G2', false]]);
    expect(r.next.layers).toBe(p0.layers);
    expect(ok(r.result).baked).toEqual(['G2']);
  });

  it('ids that are not groups are refused or ignored', () => {
    const p0 = mk(['a', ['G', 'b', 'c']]);
    expect(refused(run(p0, (d) => applyUngroup(d, ['a'])).result)).toBe(GROUP_MESSAGES.noGroup);
    expect(refused(run(mk(['a', 'b']), (d) => applyUngroup(d, ['a'])).result)).toBe(GROUP_MESSAGES.noGroup);
    expect(ok(run(p0, (d) => applyUngroup(d, ['a', 'G', 'G'])).result).dissolved).toEqual(['G']);
  });
});

describe('applyMoveRelative', () => {
  it('reorders loose pieces above and below, and reports a no-op without writing', () => {
    const p0 = mk(['a', 'b', 'c', 'd']);
    const up = run(p0, (d) => applyMoveRelative(d, ['a'], 'c', 'above'));
    expect(ids(up.next)).toEqual(['b', 'c', 'a', 'd']);
    expect(ok(up.result)).toMatchObject({ changed: true, moved: ['a'], from: null, to: null });
    expect(ids(run(p0, (d) => applyMoveRelative(d, ['d'], 'b', 'below')).next)).toEqual(['a', 'd', 'b', 'c']);
    const same = run(p0, (d) => applyMoveRelative(d, ['b'], 'a', 'above'));
    expect(ok(same.result).changed).toBe(false);
    expect(same.next).toBe(p0);
    expect(run(p0, (d) => applyMoveRelative(d, ['b'], 'b', 'above')).next).toBe(p0);
  });

  it('moves several units as a block, in their own order', () => {
    const p0 = mk(['a', 'b', 'c', 'd', 'e']);
    expect(ids(run(p0, (d) => applyMoveRelative(d, ['d', 'b'], 'a', 'below')).next)).toEqual(['b', 'd', 'a', 'c', 'e']);
  });

  it('into a group goes to its top; out of it goes above or below the group row', () => {
    const p0 = mk(['x', ['G', 'a', 'b'], 'y']);
    const into = run(p0, (d) => applyMoveRelative(d, ['x'], 'G', 'into'));
    expect(ok(into.result)).toMatchObject({ from: null, to: 'G', changed: true });
    expect(ids(into.next)).toEqual(['a', 'b', 'x', 'y']);
    expect(membersOf(into.next, 'G')).toEqual(['a', 'b', 'x']);
    sound(into.next);
    const out = run(into.next, (d) => applyMoveRelative(d, ['a'], 'G', 'below'));
    expect(ids(out.next)).toEqual(['a', 'b', 'x', 'y']); // a was already at the bottom: it stays, but leaves the group
    expect(membersOf(out.next, 'G')).toEqual(['b', 'x']);
    const outAbove = run(into.next, (d) => applyMoveRelative(d, ['a'], 'G', 'above'));
    expect(ids(outAbove.next)).toEqual(['b', 'x', 'a', 'y']);
    expect(ok(outAbove.result)).toMatchObject({ from: 'G', to: null });
    sound(outAbove.next);
  });

  it('a piece dropped next to a piece inside a group joins that group', () => {
    const p0 = mk(['x', ['G', 'a', 'b']]);
    const r = run(p0, (d) => applyMoveRelative(d, ['x'], 'a', 'above'));
    expect(ids(r.next)).toEqual(['a', 'x', 'b']);
    expect(membersOf(r.next, 'G')).toEqual(['a', 'x', 'b']);
    expect(ok(r.result).to).toBe('G');
    sound(r.next);
  });

  it('GRP-19 the last piece leaving removes the group in the same commit', () => {
    const p0 = mk(['x', ['G', 'a']]);
    const r = run(p0, (d) => applyMoveRelative(d, ['a'], 'x', 'below'));
    expect(ids(r.next)).toEqual(['a', 'x']);
    expect('groups' in r.next).toBe(false);
    expect(ok(r.result).removedGroups).toEqual(['G']);
  });

  it('a group moves as a block, and a node inside a moved group goes along with it', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd']);
    const r = run(p0, (d) => applyMoveRelative(d, ['G', 'b'], 'a', 'below'));
    expect(ids(r.next)).toEqual(['b', 'c', 'a', 'd']);
    expect(ok(r.result).moved).toEqual(['G']);
    expect(r.next.groups).toBe(p0.groups); // membership unchanged: the same object
    sound(r.next);
  });

  it('the top level: null above = on top of everything, null below = behind everything', () => {
    const p0 = mk([['G', 'a', 'b'], 'c']);
    expect(ids(run(p0, (d) => applyMoveRelative(d, ['c'], null, 'below')).next)).toEqual(['c', 'a', 'b']);
    const top = run(mk(['c', ['G', 'a', 'b']]), (d) => applyMoveRelative(d, ['c'], null, 'above'));
    expect(ids(top.next)).toEqual(['a', 'b', 'c']);
    const out = run(p0, (d) => applyMoveRelative(d, ['a'], null, 'below'));
    expect(out.next.groups!.parent).toEqual({ b: 'G' });
  });

  it('leaving a hidden or locked group bakes the state; entering one takes it on', () => {
    const hiddenLocked = mk([['G', 'a', 'b'], 'x'], { groups: { G: { visible: false, locked: true } } });
    const out = run(hiddenLocked, (d) => applyMoveRelative(d, ['a'], 'x', 'above'));
    const done = ok(out.result);
    expect(done.baked).toEqual(['a']);
    const a = out.next.layers.find((l) => l.id === 'a')!;
    expect([a.visible, a.locked]).toEqual([false, true]);
    expect(out.next.layers.find((l) => l.id === 'b')).toBe(hiddenLocked.layers[1]);
    const gi = groupIndex(out.next);
    expect(gi.visible(a)).toBe(false);
    expect(gi.locked(a)).toBe(true);

    const entering = run(hiddenLocked, (d) => applyMoveRelative(d, ['x'], 'G', 'into'));
    const e = ok(entering.result);
    expect([e.nowHidden, e.nowLocked, e.baked]).toEqual([['x'], ['x'], []]);
    expect(entering.next.layers.find((l) => l.id === 'x')).toBe(hiddenLocked.layers[2]); // nothing written to the piece
    expect(groupIndex(entering.next).visible(entering.next.layers.find((l) => l.id === 'x')!)).toBe(false);

    // moving between two hidden groups, or within one, bakes nothing
    const both = mk([['G', 'a'], ['H', 'b']], { groups: { G: { visible: false }, H: { visible: false } } });
    expect(ok(run(both, (d) => applyMoveRelative(d, ['a'], 'H', 'into')).result).baked).toEqual([]);
  });

  it('refuses a group into itself or into its own groups', () => {
    const p0 = mk(['a', ['G1', 'b', ['G2', 'c', 'd']], 'e']);
    for (const [nodes, target, where] of [
      [['G1'], 'G1', 'into'],
      [['G1'], 'G2', 'into'],
      [['G1'], 'c', 'above'],
      [['G1'], 'G2', 'below'],
    ] as const) {
      const r = run(p0, (d) => applyMoveRelative(d, nodes, target, where, 3));
      expect(refused(r.result), `${nodes} ${where} ${target}`).toBe('A group cannot go inside itself');
      expect(r.next).toBe(p0);
    }
  });

  it('refuses into a piece, to a place that is gone, and past the depth limit', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], ['H', 'd', 'e']]);
    expect(refused(run(p0, (d) => applyMoveRelative(d, ['a'], 'b', 'into')).result)).toBe(GROUP_MESSAGES.intoPiece);
    expect(refused(run(p0, (d) => applyMoveRelative(d, ['a'], 'nope', 'above')).result)).toBe(GROUP_MESSAGES.noTarget);
    // the first release: groups hold pieces only
    const nested = run(p0, (d) => applyMoveRelative(d, ['G'], 'H', 'into'));
    expect(refused(nested.result)).toBe(depthMessage(1));
    expect(nested.next).toBe(p0);
    expect(ok(run(p0, (d) => applyMoveRelative(d, ['a'], 'H', 'into')).result).changed).toBe(true);
    // at 2, a group can go into a group (and pieces into the inner one), but a third level is refused
    const three = mk(['a', ['G', 'b', 'c'], ['H', 'd', 'e'], ['K', 'f', 'g']]);
    const two = run(three, (d) => applyMoveRelative(d, ['G'], 'H', 'into', 2));
    ok(two.result);
    sound(two.next, 2);
    expect(ok(run(two.next, (d) => applyMoveRelative(d, ['a'], 'G', 'into', 2)).result).changed).toBe(true);
    expect(refused(run(two.next, (d) => applyMoveRelative(d, ['K'], 'G', 'into', 2)).result)).toBe(depthMessage(2));
    expect(refused(run(two.next, (d) => applyMoveRelative(d, ['H'], 'K', 'into', 2)).result)).toBe(depthMessage(2));
    const deeper = run(two.next, (d) => applyMoveRelative(d, ['K'], 'G', 'into', 3));
    expect(ok(deeper.result).changed).toBe(true);
    sound(deeper.next, 3);
  });
});

describe('applyRestackWithinParent', () => {
  /** What layerOps.restackSelection did to a flat list (the semantics this must keep for ungrouped pieces). */
  function legacy(layers: string[], selection: string[], dir: 1 | -1 | 'top' | 'bottom'): string[] {
    const d = layers.slice();
    const n = d.length;
    const sel = (x: string) => selection.includes(x);
    if (dir === 'top' || dir === 'bottom') {
      const picked = d.filter(sel);
      const rest = d.filter((x) => !sel(x));
      return dir === 'top' ? [...rest, ...picked] : [...picked, ...rest];
    }
    if (dir === 1) {
      for (let i = n - 2; i >= 0; i--) if (sel(d[i]) && !sel(d[i + 1])) [d[i], d[i + 1]] = [d[i + 1], d[i]];
    } else {
      for (let i = 1; i < n; i++) if (sel(d[i]) && !sel(d[i - 1])) [d[i], d[i - 1]] = [d[i - 1], d[i]];
    }
    return d;
  }

  it('keeps the semantics for pieces without groups (checked against the old algorithm on every pick of 6 pieces)', () => {
    const flat = mk(['a', 'b', 'c', 'd', 'e', 'f']);
    for (let mask = 1; mask < 64; mask++) {
      const sel = flat.layers.filter((_, i) => mask & (1 << i)).map((l) => l.id);
      for (const how of [1, -1, 'top', 'bottom'] as const) {
        const r = run(flat, (d) => applyRestackWithinParent(d, sel, how));
        expect(ids(r.next), `${sel} ${how}`).toEqual(legacy(ids(flat), sel, how));
        expect(r.result.changed).toBe(ids(r.next).join() !== ids(flat).join());
      }
    }
  });

  it('a piece in a group moves among the group\'s children and stops at its front or back', () => {
    const p0 = mk(['a', ['G', 'b', 'c', 'd'], 'e']);
    const fwd = run(p0, (d) => applyRestackWithinParent(d, ['c'], 1));
    expect(ids(fwd.next)).toEqual(['a', 'b', 'd', 'c', 'e']);
    sound(fwd.next);
    const front = run(fwd.next, (d) => applyRestackWithinParent(d, ['c'], 1));
    expect(front.result).toMatchObject({ changed: false, blocked: { parentId: 'G', end: 'front' } });
    expect(front.next).toBe(fwd.next);
    expect(run(p0, (d) => applyRestackWithinParent(d, ['b'], -1)).result).toMatchObject({ changed: false, blocked: { parentId: 'G', end: 'back' } });
    expect(ids(run(p0, (d) => applyRestackWithinParent(d, ['b'], 'top')).next)).toEqual(['a', 'c', 'd', 'b', 'e']);
    expect(ids(run(p0, (d) => applyRestackWithinParent(d, ['d'], 'bottom')).next)).toEqual(['a', 'd', 'b', 'c', 'e']);
  });

  it('a sibling group is one block, and a picked group moves among its siblings', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd']);
    expect(ids(run(p0, (d) => applyRestackWithinParent(d, ['a'], 1)).next)).toEqual(['b', 'c', 'a', 'd']);
    expect(ids(run(p0, (d) => applyRestackWithinParent(d, ['b', 'c'], 1)).next)).toEqual(['a', 'd', 'b', 'c']);
    expect(ids(run(p0, (d) => applyRestackWithinParent(d, ['G'], 'bottom')).next)).toEqual(['b', 'c', 'a', 'd']);
    const r = run(p0, (d) => applyRestackWithinParent(d, ['a', 'c'], 'top'));
    expect(ids(r.next)).toEqual(['b', 'c', 'd', 'a']); // a goes to the front of the top level; c is already at the front of G
  });

  it('writes layers only, never the groups', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd']);
    const r = run(p0, (d) => applyRestackWithinParent(d, ['d'], -1));
    expect(ids(r.next)).toEqual(['a', 'd', 'b', 'c']);
    expect(r.next.groups).toBe(p0.groups);
    expect(run(p0, (d) => applyRestackWithinParent(d, [], 1)).next).toBe(p0);
  });
});

describe('applyRename, applySetVisible, applySetLocked', () => {
  const p0 = mk(['a', ['G', 'b', 'c'], ['H', 'd']], { groups: { G: { name: 'Group 1' }, H: { name: 'Sleigh' } } });

  it('rename trims, clips, and an empty name restores "Group N"', () => {
    const r = run(p0, (d) => applyRename(d, 'H', '  Reindeer  '));
    expect(ok(r.result)).toMatchObject({ name: 'Reindeer', changed: true });
    expect(r.next.groups!.list[1].name).toBe('Reindeer');
    expect(r.next.layers).toBe(p0.layers);
    expect(r.next.groups!.list[0]).toBe(p0.groups!.list[0]); // the other group object is shared
    const long = run(p0, (d) => applyRename(d, 'H', 'x'.repeat(200)));
    expect(ok(long.result).name).toHaveLength(80);
    expect(ok(run(p0, (d) => applyRename(d, 'H', '   ')).result).name).toBe('Group 2'); // "Group 1" is taken by G
    expect(ok(run(p0, (d) => applyRename(d, 'G', '')).result)).toMatchObject({ name: 'Group 1', changed: false });
    expect(ok(run(p0, (d) => applyRename(d, 'H', 'Sleigh')).result).changed).toBe(false);
    expect(run(p0, (d) => applyRename(d, 'H', 'Sleigh')).next).toBe(p0);
    expect(refused(run(p0, (d) => applyRename(d, 'zz', 'x')).result)).toBe(GROUP_MESSAGES.notThere);
    expect(refused(run(p0, (d) => applyRename(d, 'a', 'x')).result)).toBe(GROUP_MESSAGES.notThere);
  });

  it('hide and lock write the group field only: no layer object changes, no other group changes', () => {
    const hide = run(p0, (d) => applySetVisible(d, ['G', 'H'], false));
    expect(ok(hide.result)).toEqual({ ok: true, changed: ['G', 'H'], pieces: 3 });
    expect(hide.next.layers).toBe(p0.layers);
    expect(hide.next.groups!.list.map((g) => g.visible)).toEqual([false, false]);
    const lock = run(p0, (d) => applySetLocked(d, ['H'], true));
    expect(ok(lock.result)).toEqual({ ok: true, changed: ['H'], pieces: 1 });
    expect(lock.next.groups!.list[0]).toBe(p0.groups!.list[0]);
    expect(lock.next.groups!.list[1].locked).toBe(true);
    expect(lock.next.layers).toBe(p0.layers);
  });

  it('a flag that already has the value, and ids that are not groups, change nothing', () => {
    const r = run(p0, (d) => applySetVisible(d, ['G', 'a', 'nope'], true));
    expect(r.result).toEqual({ ok: true, changed: [], pieces: 0 });
    expect(r.next).toBe(p0);
    expect(run(p0, (d) => applySetLocked(d, ['a'], true)).next).toBe(p0);
  });

  it('nested groups count their pieces once', () => {
    const n = mk([['O', 'a', ['I', 'b', 'c']]]);
    expect(run(n, (d) => applySetVisible(d, ['O', 'I'], false)).result).toEqual({ ok: true, changed: ['O', 'I'], pieces: 3 });
  });
});

describe('applyDeleteGroups: locked pieces stay', () => {
  it('removes the pieces of a group, and the group goes with its last piece', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd']);
    const r = run(p0, (d) => applyDeleteGroups(d, ['G']));
    expect(r.result).toEqual({ ok: true, removed: ['b', 'c'], keptLocked: [], groupsRemoved: ['G'] });
    expect(ids(r.next)).toEqual(['a', 'd']);
    expect('groups' in r.next).toBe(false);
    expect(r.next.layers[0]).toBe(p0.layers[0]);
  });

  it('locked pieces stay, in their group; the group stays with them', () => {
    const p0 = mk(['a', ['G', 'b', 'c', 'd'], 'e'], { layers: { c: { locked: true } } });
    const r = run(p0, (d) => applyDeleteGroups(d, ['G']));
    expect(r.result).toEqual({ ok: true, removed: ['b', 'd'], keptLocked: ['c'], groupsRemoved: [] });
    expect(ids(r.next)).toEqual(['a', 'c', 'e']);
    expect(r.next.groups!.parent).toEqual({ c: 'G' });
    sound(r.next);
  });

  it('a locked group (or a lock above) keeps every piece and changes nothing', () => {
    const p0 = mk([['O', 'a', ['I', 'b']], 'c'], { groups: { O: { locked: true } } });
    const r = run(p0, (d) => applyDeleteGroups(d, ['I', 'O']));
    expect(r.result).toEqual({ ok: true, removed: [], keptLocked: ['a', 'b'], groupsRemoved: [] });
    expect(r.next).toBe(p0);
  });

  it('a pick of a group and loose pieces follows the same rule; nested groups vanish with their pieces', () => {
    const p0 = mk(['a', ['O', 'b', ['I', 'c', 'd']], 'e'], { layers: { e: { locked: true } } });
    const r = run(p0, (d) => applyDeleteGroups(d, ['O', 'a', 'e']));
    expect(r.result).toEqual({ ok: true, removed: ['a', 'b', 'c', 'd'], keptLocked: ['e'], groupsRemoved: ['O', 'I'] });
    expect(ids(r.next)).toEqual(['e']);
    expect('groups' in r.next).toBe(false);
  });

  it('loose pieces in a card without groups', () => {
    const p0 = mk(['a', 'b', 'c']);
    const r = run(p0, (d) => applyDeleteGroups(d, ['b']));
    expect(ids(r.next)).toEqual(['a', 'c']);
    expect(r.next.groups).toBeUndefined();
  });
});

describe('GRP-18 duplicate', () => {
  it('a middle member: the copy sits directly above it, inside the group, inside the interval', () => {
    const p0 = mk(['a', ['G', 'b', 'c', 'd'], 'e']);
    const plan = ok(planDuplicate(p0, ['c'], makeCloner()));
    const r = run(p0, (d) => applyDuplicate(d, plan));
    expect(ok(r.result)).toEqual({ ok: true, clones: ['c1'], groups: [] });
    expect(ids(r.next)).toEqual(['a', 'b', 'c', 'c1', 'd', 'e']);
    expect(membersOf(r.next, 'G')).toEqual(['b', 'c', 'c1', 'd']);
    expect(r.next.layers[3].name).toBe('c copy');
    sound(r.next);
  });

  it('a whole group: a new group "G copy" as a block above the original, all ids fresh', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { name: 'Sleigh' } } });
    const plan = ok(planDuplicate(p0, ['b', 'c'], makeCloner('n')));
    const r = run(p0, (d) => applyDuplicate(d, plan));
    expect(ok(r.result)).toEqual({ ok: true, clones: ['n1', 'n2'], groups: ['g_1'] });
    expect(ids(r.next)).toEqual(['a', 'b', 'c', 'n1', 'n2', 'd']);
    expect(r.next.groups!.list.map((g) => [g.id, g.name, g.locked])).toEqual([['G', 'Sleigh', false], ['g_1', 'Sleigh copy', false]]);
    expect(membersOf(r.next, 'g_1')).toEqual(['n1', 'n2']);
    expect(membersOf(r.next, 'G')).toEqual(['b', 'c']); // the original is untouched
    p0.layers.forEach((l) => expect(r.next.layers.includes(l)).toBe(true));
    sound(r.next);
  });

  it('a copy of a locked or hidden group is unlocked, and keeps the hidden flag', () => {
    const p0 = mk([['G', 'b', 'c']], { groups: { G: { locked: true, visible: false } } });
    const plan = ok(planDuplicate(p0, ['b', 'c'], makeCloner()));
    const r = run(p0, (d) => applyDuplicate(d, plan));
    expect(r.next.groups!.list[1]).toMatchObject({ locked: false, visible: false });
  });

  it('nested groups are cloned as a structure; only the outermost gets the "copy" name', () => {
    const p0 = mk([['O', 'a', ['I', 'b', 'c']], 'd']);
    const plan = ok(planDuplicate(p0, ['a', 'b', 'c'], makeCloner('n')));
    expect(plan.groups.map((g) => [g.from, g.group.id, g.group.name])).toEqual([['O', 'g_1', 'O copy'], ['I', 'g_2', 'I']]);
    const r = run(p0, (d) => applyDuplicate(d, plan));
    expect(ids(r.next)).toEqual(['a', 'b', 'c', 'n1', 'n2', 'n3', 'd']);
    expect(r.next.groups!.parent).toMatchObject({ n1: 'g_1', g_2: 'g_1', n2: 'g_2', n3: 'g_2' });
    expect(r.next.groups!.parent.g_1).toBeUndefined();
    sound(r.next, 3);
  });

  it('a group inside a group is copied into the same holder', () => {
    const p0 = mk([['O', 'a', ['I', 'b', 'c'], 'd']]);
    const plan = ok(planDuplicate(p0, ['b', 'c'], makeCloner('n')));
    const r = run(p0, (d) => applyDuplicate(d, plan));
    expect(r.next.groups!.parent).toMatchObject({ g_1: 'O' });
    expect(ids(r.next)).toEqual(['a', 'b', 'c', 'n1', 'n2', 'd']);
    sound(r.next, 3);
  });

  it('several units, loose pieces and a card without groups', () => {
    const flat = mk(['a', 'b', 'c']);
    const r = run(flat, (d) => applyDuplicate(d, ok(planDuplicate(flat, ['a', 'c'], makeCloner('n')))));
    expect(ids(r.next)).toEqual(['a', 'n1', 'b', 'c', 'n2']);
    expect(r.next.groups).toBeUndefined();
    const p0 = mk(['a', ['G', 'b', 'c'], 'd']);
    const mixed = run(p0, (d) => applyDuplicate(d, ok(planDuplicate(p0, ['a', 'b', 'c'], makeCloner('n')))));
    expect(ids(mixed.next)).toEqual(['a', 'n1', 'b', 'c', 'n2', 'n3', 'd']);
    sound(mixed.next);
  });

  it('nothing shares a reference with the originals, and an empty pick is refused', () => {
    const p0 = mk(['a', ['G', 'b', 'c']]);
    const plan = ok(planDuplicate(p0, ['b', 'c'], makeCloner()));
    for (const x of plan.layers) {
      const orig = p0.layers.find((l) => l.id === x.from)!;
      expect(x.layer).not.toBe(orig);
      expect(x.layer.transform).not.toBe(orig.transform);
    }
    expect(refused(planDuplicate(p0, [], makeCloner()))).toBe(GROUP_MESSAGES.nothingPicked);
  });

  it('applying the same plan twice to the same card gives the same card (no randomness inside)', () => {
    const p0 = mk(['a', ['G', 'b', 'c']]);
    const plan = ok(planDuplicate(p0, ['b', 'c'], makeCloner()));
    expect(run(p0, (d) => applyDuplicate(d, plan)).next).toEqual(run(p0, (d) => applyDuplicate(d, plan)).next);
  });

  it('a plan whose ids clash with the card is refused and changes nothing', () => {
    const p0 = mk(['a', 'b']);
    const bad = ok(planDuplicate(p0, ['a'], makeCloner('b', 0))); // its copy is called "b0"... make it clash
    bad.layers[0].layer.id = 'b';
    const r = run(p0, (d) => applyDuplicate(d, bad));
    expect(refused(r.result)).toBe(GROUP_MESSAGES.clash);
    expect(r.next).toBe(p0);
  });
});

describe('GRP-18 copy and paste', () => {
  it('the clipboard keeps the groups whose pieces are ALL copied; a partial group pastes loose', () => {
    const p0 = mk(['a', ['G', 'b', 'c'], ['H', 'd', 'e']]);
    const clip = clipboardFor(p0, ['a', 'b', 'c', 'd']);
    expect(clip.layers.map((l) => l.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(clip.groups!.list.map((g) => g.id)).toEqual(['G']);
    expect(clip.groups!.parent).toEqual({ b: 'G', c: 'G' });
    expect(clipboardFor(p0, ['a', 'd']).groups).toBeNull();
    expect(clipboardFor(mk(['a', 'b']), ['a']).groups).toBeNull();
    expect(clipboardFor(p0, ['G']).layers.map((l) => l.id)).toEqual(['b', 'c']); // a group id counts as its pieces
  });

  it('nested: an inner group alone is kept, the outer only when everything inside is copied', () => {
    const p0 = mk([['O', 'a', ['I', 'b', 'c']]]);
    const inner = clipboardFor(p0, ['b', 'c']);
    expect(inner.groups!.list.map((g) => g.id)).toEqual(['I']);
    expect(inner.groups!.parent).toEqual({ b: 'I', c: 'I' });
    const all = clipboardFor(p0, ['a', 'b', 'c']);
    expect(all.groups!.list.map((g) => g.id)).toEqual(['O', 'I']);
    expect(all.groups!.parent).toEqual({ a: 'O', I: 'O', b: 'I', c: 'I' });
  });

  it('nothing in the clipboard shares a reference with the card', () => {
    const p0 = mk(['a', ['G', 'b', 'c']]);
    const clip = clipboardFor(p0, ['b', 'c']);
    clip.layers.forEach((l, i) => {
      expect(l).not.toBe(p0.layers[i + 1]);
      expect(l.transform).not.toBe(p0.layers[i + 1].transform);
    });
    expect(clip.groups!.list[0]).not.toBe(p0.groups!.list[0]);
    expect(clip.groups!.parent).not.toBe(p0.groups!.parent);
    clip.layers[0].name = 'changed';
    expect(p0.layers[1].name).toBe('b');
  });

  it('paste lands as a block on top with new ids, whole groups as new groups', () => {
    const src = mk(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { name: 'Sleigh' } } });
    const clip = clipboardFor(src, ['a', 'b', 'c']);
    const target = mk(['x', ['T', 'y', 'z']]);
    const plan = ok(planPaste(target, clip, makeCloner('p')));
    const r = run(target, (d) => applyPaste(d, plan));
    expect(ok(r.result)).toEqual({ ok: true, pasted: ['p1', 'p2', 'p3'], groups: ['g_1'] });
    expect(ids(r.next)).toEqual(['x', 'y', 'z', 'p1', 'p2', 'p3']);
    expect(r.next.groups!.list.map((g) => [g.id, g.name])).toEqual([['T', 'T'], ['g_1', 'Sleigh copy']]);
    expect(r.next.groups!.parent).toMatchObject({ p2: 'g_1', p3: 'g_1', y: 'T', z: 'T' });
    expect(r.next.groups!.parent.p1).toBeUndefined();
    sound(r.next);
    // pasting again lands above, with the next group id
    const again = run(r.next, (d) => applyPaste(d, ok(planPaste(r.next, clip, makeCloner('q')))));
    expect(ok(again.result)).toEqual({ ok: true, pasted: ['q1', 'q2', 'q3'], groups: ['g_2'] });
    expect(ids(again.next).slice(-3)).toEqual(['q1', 'q2', 'q3']);
    sound(again.next);
  });

  it('a partial group pastes ungrouped, and the pasted pieces share nothing with the clipboard', () => {
    const src = mk(['a', ['G', 'b', 'c']]);
    const clip = clipboardFor(src, ['a', 'b']);
    const plan = ok(planPaste(src, clip, makeCloner('p')));
    const r = run(src, (d) => applyPaste(d, plan));
    expect(r.next.groups).toBe(src.groups); // no new group
    expect(ids(r.next)).toEqual(['a', 'b', 'c', 'p1', 'p2']);
    r.next.layers.slice(-2).forEach((l, i) => expect(l).not.toBe(clip.layers[i]));
    sound(r.next);
  });

  it('a clipboard nested deeper than the limit pastes ungrouped; an empty one is refused', () => {
    const src = mk([['O', ['I', 'a', 'b']]]);
    const clip = clipboardFor(src, ['a', 'b']);
    const flat = ok(planPaste(src, clip, makeCloner('p'), 1));
    expect(flat.groups).toEqual([]);
    const deep = clipboardFor(mk([['O', ['I', 'a', 'b'], 'c']]), ['a', 'b', 'c']);
    const plan1 = ok(planPaste(mk(['z']), deep, makeCloner('p'), 1));
    expect(plan1.groups).toEqual([]);
    const plan3 = ok(planPaste(mk(['z']), deep, makeCloner('p'), 3));
    expect(plan3.groups.map((g) => g.group.name)).toEqual(['O copy', 'I']);
    expect(refused(planPaste(src, { layers: [], groups: null }, makeCloner()))).toBe(GROUP_MESSAGES.nothingToPaste);
  });
});

describe('GRP-14 flip', () => {
  const T = (l: Layer) => l.transform;

  it('mirrors about cx: x, rotation, flipX; aspect is untouched (present stays, absent stays absent)', () => {
    const p0 = mk(['a', ['G', 'b', 'c']], {
      layers: { b: { transform: { x: 300, y: 50, rotation: 0.4, scale: 2, flipX: false, aspect: 1.5 } }, c: { transform: { x: 100, y: 70, rotation: -0.2, scale: 1, flipX: true } } },
    });
    const r = run(p0, (d) => applyFlip(d, ['G'], 200));
    expect(r.result).toEqual({ ok: true, flipped: ['b', 'c'], skippedLocked: [] });
    expect(T(r.next.layers[1])).toEqual({ x: 100, y: 50, rotation: -0.4, scale: 2, flipX: true, aspect: 1.5 });
    expect(T(r.next.layers[2])).toEqual({ x: 300, y: 70, rotation: 0.2, scale: 1, flipX: false });
    expect('aspect' in T(r.next.layers[2])).toBe(false);
    expect(r.next.layers[0]).toBe(p0.layers[0]); // not picked: untouched
    expect(r.next.groups).toBe(p0.groups);
  });

  it('a glue smear: the origin x is mirrored and every stroke point x is negated', () => {
    const glue = mkGlue('g', { transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, strokes: [{ points: [[10, 20], [30, 25]], widthMm: 9 }, { points: [[-5, 0]], widthMm: 4 }] });
    const p0 = mk(['a', 'g'], { objects: { g: glue } });
    const r = run(p0, (d) => applyFlip(d, ['g'], 150));
    const g = r.next.layers[1] as GlueLayer;
    expect(g.transform).toEqual({ x: 300, y: 0, rotation: 0, scale: 1, flipX: false });
    expect(g.strokes).toEqual([{ points: [[-10, 20], [-30, 25]], widthMm: 9 }, { points: [[5, 0]], widthMm: 4 }]);
    expect(Object.is(g.strokes[1].points[0][1], 0)).toBe(true);
    expect(Object.is(g.strokes[0].points[0][0], -10)).toBe(true);
  });

  it('locked pieces stay, a locked group keeps everything, hidden pieces ride along', () => {
    const p0 = mk([['G', 'a', 'b', 'c']], { layers: { a: { locked: true }, c: { visible: false } } });
    const r = run(p0, (d) => applyFlip(d, ['G'], 100));
    expect(r.result).toEqual({ ok: true, flipped: ['b', 'c'], skippedLocked: ['a'] });
    expect(r.next.layers[0]).toBe(p0.layers[0]);
    expect(T(r.next.layers[2]).flipX).toBe(true); // the hidden one was flipped too
    const locked = mk([['G', 'a', 'b']], { groups: { G: { locked: true } } });
    const l = run(locked, (d) => applyFlip(d, ['a', 'b'], 100));
    expect(l.result).toEqual({ ok: true, flipped: [], skippedLocked: ['a', 'b'] });
    expect(l.next).toBe(locked);
  });

  it('flipping twice returns the originals within 1e-9, for every kind, aspect included', () => {
    let s = 12345;
    const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
    const spread = (): { x: number; y: number; rotation: number; scale: number; flipX: boolean; aspect?: number } => ({
      x: rnd() * 1500, y: rnd() * 1000, rotation: (rnd() - 0.5) * 6, scale: 0.2 + rnd() * 3, flipX: rnd() < 0.5, ...(rnd() < 0.5 ? { aspect: 0.1 + rnd() * 5 } : {}),
    });
    const objects: Record<string, Layer> = {
      s: mkLayer('s', { transform: spread() }),
      t: mkTape('t', { transform: spread() }),
      g: mkGlue('g', { transform: { x: rnd() * 50, y: rnd() * 50, rotation: 0.3, scale: 1.2, flipX: false }, strokes: [{ points: Array.from({ length: 30 }, () => [rnd() * 800 - 100, rnd() * 600] as [number, number]), widthMm: 7 }] }),
    };
    const p0 = mk(['s', 't', 'g'], { objects });
    const cx = 612.37;
    const once = run(p0, (d) => applyFlip(d, ['s', 't', 'g'], cx)).next;
    const twice = run(once, (d) => applyFlip(d, ['s', 't', 'g'], cx)).next;
    for (let i = 0; i < 3; i++) {
      const a = p0.layers[i];
      const b = twice.layers[i];
      for (const k of ['x', 'y', 'rotation', 'scale'] as const) expect(Math.abs(T(b)[k] - T(a)[k]), `${a.id}.${k}`).toBeLessThan(1e-9);
      expect(T(b).flipX).toBe(T(a).flipX);
      expect(T(b).aspect).toBe(T(a).aspect);
      if (a.kind === 'glue' && b.kind === 'glue') {
        a.strokes[0].points.forEach(([x, y], j) => {
          expect(Math.abs(b.strokes[0].points[j][0] - x)).toBeLessThan(1e-9);
          expect(b.strokes[0].points[j][1]).toBe(y);
        });
      }
    }
    expect(once.layers[0]).not.toBe(p0.layers[0]);
  });

  it('is exactly the reflection: the mirrored layer matrix maps every local point to the mirror of where it was', () => {
    // the layer matrix of engine/Engine.ts layerMatrix: T(x,y) R(rotation) S(flipX ? -kx : kx, ky), kx = scale * aspect
    const world = (l: Layer, [px, py]: [number, number]): [number, number] => {
      const t = l.transform;
      const [kx, ky] = layerScaleXY(t);
      const sx = (t.flipX ? -kx : kx) * px;
      const sy = ky * py;
      const c = Math.cos(t.rotation);
      const s = Math.sin(t.rotation);
      return [t.x + c * sx - s * sy, t.y + s * sx + c * sy];
    };
    const cx = 333.3;
    const objects: Record<string, Layer> = {
      a: mkLayer('a', { transform: { x: 410, y: 220, rotation: 0.7, scale: 1.7, flipX: false, aspect: 2.2 } }),
      b: mkLayer('b', { transform: { x: 90, y: 310, rotation: -1.9, scale: 0.6, flipX: true, aspect: 0.4 } }),
      c: mkTape('c', { transform: { x: 500, y: 40, rotation: 2.6, scale: 1, flipX: false } }),
      g: mkGlue('g', { transform: { x: 12, y: 30, rotation: 0.5, scale: 0.8, flipX: false } }),
    };
    const p0 = mk(['a', 'b', 'c', 'g'], { objects });
    const flipped = run(p0, (d) => applyFlip(d, ['a', 'b', 'c', 'g'], cx)).next;
    for (const pt of [[0, 0], [37, -12], [-80, 55], [140, 140]] as [number, number][]) {
      for (let i = 0; i < 4; i++) {
        const before = p0.layers[i];
        const after = flipped.layers[i];
        // glue strokes are layer-local points that the flip negates; every other kind keeps its local points and toggles flipX
        const local: [number, number] = before.kind === 'glue' ? [0 - pt[0], pt[1]] : pt;
        const [wx, wy] = world(before, pt);
        const [fx, fy] = world(after, local);
        expect(Math.abs(fx - (2 * cx - wx)), `${before.id} x`).toBeLessThan(1e-9);
        expect(Math.abs(fy - wy), `${before.id} y`).toBeLessThan(1e-9);
      }
    }
  });
});

describe('GRP-13 membership operations never touch layer objects', () => {
  const base = () => mk(['a', 'b', 'c', 'd', 'e']);

  it('group, ungroup, move in and out, rename and flags move or keep every layer object, never copy one', () => {
    const p0 = base();
    const sameObjects = (p: GroupedProject): void => {
      expect(p.layers.length).toBe(p0.layers.length);
      for (const l of p.layers) expect(p0.layers.includes(l)).toBe(true);
    };
    const g = run(p0, (d) => applyGroup(d, ['b', 'd'], 'g_1')).next;
    sameObjects(g);
    sameObjects(run(g, (d) => applyUngroup(d, ['g_1'])).next);
    sameObjects(run(g, (d) => applyMoveRelative(d, ['a'], 'g_1', 'into')).next);
    sameObjects(run(g, (d) => applyMoveRelative(d, ['b'], 'e', 'above')).next);
    sameObjects(run(g, (d) => applyRename(d, 'g_1', 'Pair')).next);
    sameObjects(run(g, (d) => applySetVisible(d, ['g_1'], false)).next);
    sameObjects(run(g, (d) => applySetLocked(d, ['g_1'], true)).next);
    sameObjects(run(g, (d) => applyRestackWithinParent(d, ['a'], 'top')).next);
    // and they never replace the array when the order did not change
    expect(run(g, (d) => applyRename(d, 'g_1', 'Pair')).next.layers).toBe(g.layers);
    expect(run(g, (d) => applyMoveRelative(d, ['d'], 'g_1', 'into')).next).toBe(g); // d already sits at the top of g_1
  });

  it('project.groups keeps its identity across commits that do not touch it', () => {
    const g = run(base(), (d) => applyGroup(d, ['b', 'c'], 'g_1')).next;
    const dragged = produce(g, (d) => void (d.layers[0].transform.x += 5));
    expect(dragged.groups).toBe(g.groups);
    expect(healAfterProduce(g, dragged)).toBe(dragged);
    const looked = produce(g, (d) => void (d.layers[2].look = { paper: { type: 'kraft' } }));
    expect(looked.groups).toBe(g.groups);
    expect(groupIndex(looked)).toBe(groupIndex(g));
    // renaming one group replaces only that group's object
    const g2 = run(g, (d) => applyGroup(d, ['d', 'e'], 'g_2')).next;
    const renamed = run(g2, (d) => applyRename(d, 'g_2', 'Pair')).next;
    expect(renamed.groups!.list[0]).toBe(g2.groups!.list[0]);
    expect(renamed.groups!.list[1]).not.toBe(g2.groups!.list[1]);
    expect(renamed.groups!.parent).toBe(g2.groups!.parent);
    expect(renamed.layers).toBe(g2.layers);
  });
});

describe('every operation result is a fixpoint of the heal', () => {
  it('a scripted session at depth 3', () => {
    let p = mk(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    const step = (fn: Parameters<typeof run>[1]): void => {
      p = run(p, fn).next;
      sound(p, 3);
    };
    step((d) => applyGroup(d, ['a', 'b'], 'g_1', 3));
    step((d) => applyGroup(d, ['c', 'd'], 'g_2', 3));
    step((d) => applyGroup(d, ['a', 'b', 'c', 'd'], 'g_3', 3));
    step((d) => applyMoveRelative(d, ['e'], 'g_2', 'into', 3));
    step((d) => applyRestackWithinParent(d, ['g_1'], 'top'));
    step((d) => applyMoveRelative(d, ['g_3'], null, 'above', 3));
    step((d) => applySetVisible(d, ['g_2'], false));
    step((d) => applyUngroup(d, ['g_3']));
    step((d) => applyDeleteGroups(d, ['g_2']));
    expect(ids(p)).toEqual(['f', 'g', 'h', 'a', 'b']); // g_3 went to the top level front before it was dissolved; g_2 (c, d, e) is gone
    expect(selectionUnits(p, ['a', 'b'])).toEqual(['g_1']);
    expect(MAX_GROUP_DEPTH).toBe(1);
  });
});
