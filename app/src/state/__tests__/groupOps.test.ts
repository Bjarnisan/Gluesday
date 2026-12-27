/**
 * The group operations of state/groupOps.ts through the REAL store: one undo step per operation with its exact label, undo and
 * redo give the very same project back (groups included), a refusal or a no-op changes nothing, the locked-piece rules, the
 * delete counts, duplicate / paste of whole and partial groups, ids that never shift a seeded run, and the layerOps entry points
 * on a card without groups (identity of the layer objects). The fixture cards come from the model's test kit: `mk(['a', ['G', 'b', 'c'], 'd'])`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { continueLastStep, endCoalesce, useStore } from '../store';
import {
  GROUP_MESSAGES,
  OP_MESSAGES,
  copyPicked,
  deletePicked,
  duplicatePicked,
  flipPicked,
  groupSelection,
  groupUnits,
  labelName,
  moveRelative,
  pasteClipboard,
  putInGroupAbove,
  renameGroup,
  restackWithinParent,
  setGroupLocked,
  setGroupVisible,
  setUnitsLocked,
  setUnitsVisible,
  takeOutOfGroup,
  toggleGroupLocked,
  toggleGroupVisible,
  ungroup,
  ungroupSelection,
  type OpResult,
} from '../groupOps';
import { groupIndex, validateGroups } from '../../model/groups';
import { depthMessage } from '../../model/groupsOps';
import { ids, makeCloner, mk, mkLayer, type MkOpts, type Spec } from '../../model/__tests__/groupsKit';
import type { Layer, Project } from '../../model/types';
import { cloneLayer, deleteSelection, duplicateSelection, moveLayerRelative, nudgeSelection, restackSelection } from '../../ui/panels/layerOps';
import { mulberry32, setSeededRandom } from '../../util/random';

const st = () => useStore.getState();
const order = (p: Project = st().project): string[] => p.layers.map((l) => l.id);
const status = () => st().ui.status;

/** Counts the `updateProject` calls an operation makes (exactly one for a step, none for a refusal or a no-op). */
let calls: { label?: string }[] = [];
let restoreUpdate: () => void = () => {};

beforeEach(() => {
  calls = [];
  const orig = st().updateProject;
  useStore.setState({
    updateProject: (recipe, opts) => {
      calls.push({ label: opts?.label });
      orig(recipe, opts);
    },
  });
  restoreUpdate = () => useStore.setState({ updateProject: orig });
});
afterEach(() => {
  restoreUpdate();
  setSeededRandom(null);
});

/** Opens a clean card (nothing picked, no history), then starts counting. */
function open(spec: readonly Spec[], opts?: MkOpts): Project {
  const p = mk(spec, opts);
  st().setProject(p, { savedName: 'Groups ops' });
  endCoalesce();
  st().setUi({ status: 'Ready' });
  calls = [];
  return p;
}

/** One operation = exactly one commit, one new undo step, with this label; undo and redo give the very same objects. */
function oneStep<T>(label: string, fn: () => T): T {
  const before = st().project;
  const sel = st().selection;
  const pastBefore = st().past.length;
  const callsBefore = calls.length;
  const r = fn();
  const after = st().project;
  const said = status();
  expect(calls.length - callsBefore, 'updateProject calls').toBe(1);
  expect(st().past.length, 'undo steps').toBe(pastBefore + 1);
  expect(st().past[st().past.length - 1].label).toBe(label);
  expect(after).not.toBe(before);
  expect(validateGroups(after)).toBeNull();
  const selAfter = st().selection;
  st().undo();
  expect(st().project).toBe(before);
  expect(st().project).toEqual(before);
  expect(st().selection).toEqual(sel);
  st().redo();
  expect(st().project).toBe(after);
  expect(st().selection).toEqual(selAfter);
  st().setUi({ status: said }); // (undo and redo said "Undid: ..." / "Redid: ..."; the caller checks what the operation said)
  return r;
}

/** An operation that changes nothing: no commit, no step, the very same project, still clean. */
function noStep<T extends OpResult>(fn: () => T): T {
  const before = st().project;
  const past = st().past.length;
  const dirty = st().dirty;
  const callsBefore = calls.length;
  const r = fn();
  expect(calls.length - callsBefore, 'updateProject calls').toBe(0);
  expect(st().project).toBe(before);
  expect(st().past.length).toBe(past);
  expect(st().dirty).toBe(dirty);
  expect(r.changed).toBe(false);
  return r;
}

const refusedWith = (r: OpResult, reason: string): void => {
  expect(r.ok).toBe(false);
  expect(r.message).toBe(reason);
  expect(status()).toBe(reason);
};

// ---------------------------------------------------------------------------

describe('Group', () => {
  it('a contiguous pick: one step "Group 2 pieces", the selection stays, nothing moves, undo and redo are exact', () => {
    const p0 = open(['a', 'b', 'c', 'd']);
    st().select(['b', 'c']);
    const r = oneStep('Group 2 pieces', () => groupSelection());
    expect(r).toMatchObject({ ok: true, changed: true, groupId: 'g_1', message: 'Grouped 2 pieces as “Group 1” — press F2 to name it' });
    expect(status()).toBe(r.message);
    expect(st().selection).toEqual(['b', 'c']);
    expect(st().project.layers).toBe(p0.layers); // (render-identical: not even a new array)
    expect(st().project.groups).toEqual({ v: 1, list: [{ id: 'g_1', name: 'Group 1', visible: true, locked: false }], parent: { b: 'g_1', c: 'g_1' } });
    expect(st().dirty).toBe(true);
  });

  it('a scattered pick: the pieces between drop below the group and the status line says so', () => {
    open(['a', 'b', 'c', 'd']);
    st().select(['a', 'c']);
    const r = oneStep('Group 2 pieces', () => groupSelection());
    expect(r.message).toBe('Grouped 2 pieces as “Group 1” — the pieces between them now sit below it. F2 names it');
    expect(order()).toEqual(['b', 'a', 'c', 'd']);
  });

  it('groupUnits takes piece ids and group ids; the second group is "Group 2" / "g_2" (a counter, never random)', () => {
    open(['a', 'b', 'c', 'd', 'e', 'f']);
    oneStep('Group 2 pieces', () => groupUnits(['a', 'b']));
    const r = oneStep('Group 2 pieces', () => groupUnits(['d', 'e']));
    expect(r.groupId).toBe('g_2');
    expect(st().project.groups!.list.map((g) => g.name)).toEqual(['Group 1', 'Group 2']);
  });

  it('is refused with the plain words, and nothing changes (no commit, no step, still clean)', () => {
    open(['a', ['G', 'b', 'c'], 'd', 'e']);
    for (const [pick, reason] of [
      [[], GROUP_MESSAGES.pickTwo],
      [['a'], GROUP_MESSAGES.pickTwo],
      [['b', 'c'], GROUP_MESSAGES.alreadyGroup],
      [['a', 'b', 'c'], depthMessage(1)], // a whole group as a unit would be a group inside a group: not in the first release
    ] as const) {
      st().select([...pick]);
      const r = noStep(() => groupSelection());
      refusedWith(r, reason);
    }
    expect(GROUP_MESSAGES.pickTwo).toBe('Pick two or more pieces to group them');
    expect(GROUP_MESSAGES.alreadyGroup).toBe('It is already a group');
    expect(st().dirty).toBe(false);
  });
});

describe('Ungroup', () => {
  it('a picked group: one step "Ungroup “Sleigh”", the freed pieces stay picked, the line says so', () => {
    open(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { name: 'Sleigh' } } });
    st().select(['b', 'c']);
    const r = oneStep('Ungroup “Sleigh”', () => ungroupSelection());
    expect(r.message).toBe('Ungrouped “Sleigh” — its 2 pieces are free again');
    expect(status()).toBe(r.message);
    expect(st().selection).toEqual(['b', 'c']);
    expect(st().project.groups).toBeUndefined();
    expect('groups' in st().project).toBe(false);
  });

  it('with only a piece picked it ungroups that piece\'s group and picks the freed pieces (G7)', () => {
    open(['a', ['G', 'b', 'c', 'd'], 'e']);
    st().select(['c']);
    oneStep('Ungroup “G”', () => ungroupSelection());
    expect(st().selection).toEqual(['b', 'c', 'd']);
  });

  it('two groups: "Ungroup 2 groups"; a loose piece that was picked stays picked', () => {
    open([['G', 'a', 'b'], 'c', ['H', 'd', 'e']]);
    st().select(['a', 'b', 'c', 'd', 'e']);
    const r = oneStep('Ungroup 2 groups', () => ungroupSelection());
    expect(r.message).toBe('Ungrouped 2 groups');
    expect(st().selection).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('nothing grouped is picked: refused, nothing changes', () => {
    open(['a', ['G', 'b', 'c']]);
    st().select(['a']);
    refusedWith(noStep(() => ungroupSelection()), GROUP_MESSAGES.noGroup);
    refusedWith(noStep(() => ungroup(['nope'])), GROUP_MESSAGES.noGroup);
  });

  it('a hidden, locked group bakes its state into the pieces: nothing appears or becomes movable', () => {
    open(['a', ['G', 'b', 'c']], { groups: { G: { visible: false, locked: true } } });
    oneStep('Ungroup “G”', () => ungroup(['G']));
    const gi = groupIndex(st().project);
    expect(st().project.layers.map((l) => [gi.visible(l), gi.locked(l)])).toEqual([[true, false], [false, true], [false, true]]);
  });

  it('names inside labels are cut to 24 characters', () => {
    const long = 'A very long group name that goes on and on';
    expect(labelName(long).length).toBeLessThanOrEqual(24);
    expect(labelName(long).endsWith('…')).toBe(true);
    expect(labelName('Short')).toBe('Short');
    expect(labelName('x'.repeat(24))).toBe('x'.repeat(24));
    open(['a', ['G', 'b', 'c']], { groups: { G: { name: long } } });
    oneStep(`Ungroup “${labelName(long)}”`, () => ungroup(['G']));
  });
});

describe('moveRelative, putInGroupAbove, takeOutOfGroup', () => {
  it('into a group: "Put “b” in “G”", the line "Moved “b” into “G”"; out of it: "Take “c” out of “G”"', () => {
    open(['a', 'b', ['G', 'c', 'd']]);
    const into = oneStep('Put “b” in “G”', () => moveRelative(['b'], 'G', 'into'));
    expect(into.message).toBe('Moved “b” into “G”');
    expect(order()).toEqual(['a', 'c', 'd', 'b']); // top of the group
    expect(st().project.groups!.parent).toMatchObject({ b: 'G' });
    const out = oneStep('Take “c” out of “G”', () => moveRelative(['c'], 'G', 'above'));
    expect(out.message).toBe('Moved “c” out of “G”');
    expect(st().project.groups!.parent.c).toBeUndefined();
  });

  it('a plain reorder keeps the label "Reorder" and says nothing; already there is no step', () => {
    open(['a', 'b', 'c']);
    const r = oneStep('Reorder', () => moveRelative(['a'], 'c', 'above'));
    expect(r.message).toBeUndefined();
    expect(order()).toEqual(['b', 'c', 'a']);
    noStep(() => moveRelative(['c'], 'b', 'above')); // c already sits just above b
    noStep(() => moveRelative(['c'], 'c', 'above')); // dropped on itself
    noStep(() => moveRelative([], 'c', 'above'));
  });

  it('into a hidden group the piece is hidden with it, and the line says so', () => {
    open(['a', 'b', ['G', 'c', 'd']], { groups: { G: { visible: false } } });
    const r = oneStep('Put “b” in “G”', () => moveRelative(['b'], 'G', 'into'));
    expect(r.message).toBe('“b” is now hidden with “G”');
    expect(status()).toBe('“b” is now hidden with “G”');
    expect(st().project.layers.find((l) => l.id === 'b')!.visible).toBe(true); // its own flag is untouched
  });

  it('out of a hidden group the piece takes the hidden flag on, so nothing appears by surprise', () => {
    open(['a', ['G', 'b', 'c']], { groups: { G: { visible: false } } });
    oneStep('Take “b” out of “G”', () => moveRelative(['b'], 'G', 'below'));
    expect(st().project.layers.find((l) => l.id === 'b')!.visible).toBe(false);
  });

  it('refusals: a group into itself, a group into a group (first release), a piece into a piece, a missing target', () => {
    open([['G', 'a', 'b'], ['H', 'c', 'd'], 'e']);
    refusedWith(noStep(() => moveRelative(['G'], 'G', 'into')), GROUP_MESSAGES.insideItself);
    refusedWith(noStep(() => moveRelative(['G'], 'H', 'into')), depthMessage(1));
    refusedWith(noStep(() => moveRelative(['e'], 'a', 'into')), GROUP_MESSAGES.intoPiece);
    refusedWith(noStep(() => moveRelative(['e'], 'nope', 'above')), GROUP_MESSAGES.noTarget);
  });

  it('a whole group moves as a block above or below another node: the group moves, its pieces ride along', () => {
    open([['G', 'a', 'b'], 'c', 'd']);
    const r = oneStep('Reorder', () => moveRelative(['G'], 'd', 'above'));
    expect(r.moved).toEqual(['G']);
    expect(order()).toEqual(['c', 'd', 'a', 'b']);
    expect(st().project.groups!.parent).toEqual({ a: 'G', b: 'G' });
  });

  it('Alt+Shift+Right: the group directly above takes the piece at the bottom, so it keeps its exact place in the stack', () => {
    open(['a', 'b', ['G', 'c', 'd'], 'e']);
    st().select(['b']);
    const before = order();
    const r = oneStep('Put “b” in “G”', () => putInGroupAbove());
    expect(r.ok).toBe(true);
    expect(order()).toEqual(before);
    expect(st().project.groups!.parent).toMatchObject({ b: 'G', c: 'G', d: 'G' });
    st().select(['e']);
    refusedWith(noStep(() => putInGroupAbove()), OP_MESSAGES.noGroupAbove);
    st().select([]);
    refusedWith(noStep(() => putInGroupAbove()), GROUP_MESSAGES.nothingPicked);
  });

  it('Alt+Shift+Left: out of the group, above it when the piece is in its top half, below otherwise', () => {
    open(['a', ['G', 'b', 'c', 'd', 'e'], 'f']);
    st().select(['e']);
    oneStep('Take “e” out of “G”', () => takeOutOfGroup());
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']); // the top member leaves above: the stack is unchanged
    st().select(['b']);
    oneStep('Take “b” out of “G”', () => takeOutOfGroup());
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']); // the bottom one leaves below: unchanged too
    expect(st().project.groups!.list).toHaveLength(1);
    st().select(['a']);
    refusedWith(noStep(() => takeOutOfGroup()), OP_MESSAGES.notInGroup);
  });
});

describe('restackWithinParent (replaces layerOps.restackSelection)', () => {
  /** What layerOps.restackSelection did to a flat list, verbatim. */
  function oldRestack(layers: string[], selection: string[], dir: 1 | -1 | 'top' | 'bottom'): string[] {
    const sel = (id: string) => selection.includes(id);
    if (dir === 'top' || dir === 'bottom') {
      const picked = layers.filter(sel);
      const rest = layers.filter((l) => !sel(l));
      return dir === 'top' ? [...rest, ...picked] : [...picked, ...rest];
    }
    const a = layers.slice();
    const n = a.length;
    if (dir === 1) {
      for (let i = n - 2; i >= 0; i--) if (sel(a[i]) && !sel(a[i + 1])) [a[i], a[i + 1]] = [a[i + 1], a[i]];
    } else {
      for (let i = 1; i < n; i++) if (sel(a[i]) && !sel(a[i - 1])) [a[i], a[i - 1]] = [a[i - 1], a[i]];
    }
    return a;
  }

  it('a card without groups: every pick and direction gives the old order, the very same layer objects, the same labels', () => {
    const base = ['a', 'b', 'c', 'd', 'e'];
    for (const dir of [1, -1, 'top', 'bottom'] as const) {
      for (let mask = 1; mask < 32; mask++) {
        const pick = base.filter((_, i) => mask & (1 << i));
        const p0 = open(base);
        st().select(pick);
        const expected = oldRestack(base, pick, dir);
        const label = dir === 1 || dir === 'top' ? 'Bring forward' : 'Send backward';
        if (expected.join() === base.join()) {
          noStep(() => restackWithinParent(pick, dir)); // (a move that changes nothing makes no empty undo step)
          restackSelection(dir);
          expect(st().project).toBe(p0);
          expect(status()).toBe('Ready'); // (a loose piece at the end of the stack stays silent, as ever)
        } else {
          oneStep(label, () => restackSelection(dir));
          expect(order()).toEqual(expected);
          for (const l of st().project.layers) expect(l).toBe(p0.layers.find((x) => x.id === l.id)); // objects are moved, never copied
          expect(st().project.groups).toBeUndefined();
        }
      }
    }
  });

  it('a member moves among the pieces of its own group and stops at the front: "Already at the front of “G”"', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['c']);
    const r = noStep(() => restackWithinParent(['c'], 1));
    expect(r.message).toBe('Already at the front of “G”');
    expect(status()).toBe('Already at the front of “G”');
    expect(noStep(() => restackWithinParent(['b'], -1)).message).toBe('Already at the back of “G”');
    st().select(['b']);
    oneStep('Bring forward', () => restackSelection(1));
    expect(order()).toEqual(['a', 'c', 'b', 'd']);
    expect(validateGroups(st().project)).toBeNull();
  });

  it('a loose piece moves past a whole sibling group as one block, and top / bottom stay inside the parent', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['a']);
    oneStep('Bring forward', () => restackSelection(1));
    expect(order()).toEqual(['b', 'c', 'a', 'd']);
    st().select(['b']);
    oneStep('Bring forward', () => restackSelection('top')); // top of ITS group, not of the card
    expect(order()).toEqual(['c', 'b', 'a', 'd']);
    expect(st().project.groups!.parent).toEqual({ b: 'G', c: 'G' });
  });
});

describe('Rename', () => {
  it('one step "Rename group"; an empty name restores "Group N"; the same name or a missing group is not a step', () => {
    open(['a', ['G', 'b', 'c']]);
    const r = oneStep('Rename group', () => renameGroup('G', '  Sleigh  '));
    expect(r).toMatchObject({ ok: true, changed: true, name: 'Sleigh' });
    expect(st().project.groups!.list[0].name).toBe('Sleigh');
    oneStep('Rename group', () => renameGroup('G', ''));
    expect(st().project.groups!.list[0].name).toBe('Group 1');
    expect(noStep(() => renameGroup('G', 'Group 1')).name).toBe('Group 1');
    refusedWith(noStep(() => renameGroup('nope', 'x')), GROUP_MESSAGES.notThere);
  });
});

describe('Hide and lock', () => {
  it('a group\'s eye: "Hide group “Sleigh”" / "Show group ...", "Hid “Sleigh” (2 pieces)"; no layer object changes', () => {
    open(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { name: 'Sleigh' } }, layers: { c: { visible: false } } });
    const layers = st().project.layers;
    const hid = oneStep('Hide group “Sleigh”', () => setGroupVisible(['G'], false));
    expect(hid.message).toBe('Hid “Sleigh” (2 pieces)');
    expect(status()).toBe('Hid “Sleigh” (2 pieces)');
    expect(st().project.layers).toBe(layers);
    const shown = oneStep('Show group “Sleigh”', () => setGroupVisible(['G'], true));
    expect(shown.message).toBe('Showed “Sleigh” (2 pieces)');
    expect(st().project.layers[2].visible).toBe(false); // hidden by hand stays hidden
    noStep(() => setGroupVisible(['G'], true)); // already shown
  });

  it('a group\'s lock, the toggles, several groups at once', () => {
    open([['G', 'a', 'b'], ['H', 'c', 'd'], 'e'], { groups: { G: { name: 'Sleigh' } } });
    expect(oneStep('Lock group “Sleigh”', () => setGroupLocked(['G'], true)).message).toBe('Locked “Sleigh” (2 pieces)');
    expect(oneStep('Unlock group “Sleigh”', () => toggleGroupLocked('G')).message).toBe('Unlocked “Sleigh” (2 pieces)');
    oneStep('Hide 2 groups', () => setGroupVisible(['G', 'H', 'e', 'nope'], false)); // (ids that are not groups are ignored)
    expect(st().ui.status).toBe('Hid 2 groups (4 pieces)');
    oneStep('Show 2 groups', () => setGroupVisible(['G', 'H'], true));
    oneStep('Lock 2 groups', () => setGroupLocked(['G', 'H'], true));
    oneStep('Hide group “H”', () => toggleGroupVisible('H'));
    refusedWith(noStep(() => toggleGroupVisible('e')), GROUP_MESSAGES.notThere);
  });

  it('units: a group id sets the group\'s own flag, a piece id the piece\'s, in ONE step', () => {
    open(['a', ['G', 'b', 'c']]);
    const r = oneStep('Hide', () => setUnitsVisible(['a', 'G'], false));
    expect(r.message).toBe('Hid “G” and 1 piece');
    expect(st().project.layers[0].visible).toBe(false);
    expect(st().project.groups!.list[0].visible).toBe(false);
    expect(st().project.layers[1].visible).toBe(true); // (the pieces inside keep their own flags)
    oneStep('Show all', () => setUnitsVisible(['a'], true, 'Show all'));
    oneStep('Lock', () => setUnitsLocked(['a'], true));
    oneStep('Unlock', () => setUnitsLocked(['a'], false));
    noStep(() => setUnitsLocked(['a'], false));
    noStep(() => setUnitsVisible(['nope'], false));
  });
});

describe('Delete', () => {
  it('a picked group goes with its pieces in ONE step: "Delete group “Sleigh”" and the exact line, every piece reported (z order)', () => {
    open(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { name: 'Sleigh' } } });
    st().select(['c', 'b']);
    const r = oneStep('Delete group “Sleigh”', () => deletePicked());
    expect(r.message).toBe('Deleted “Sleigh” and its 2 pieces — Ctrl+Z brings them back');
    expect(status()).toBe(r.message);
    expect(r.removed).toEqual(['b', 'c']); // (what the desk gets: one scrap per piece, none for the group)
    expect(r.keptLocked).toEqual([]);
    expect(order()).toEqual(['a', 'd']);
    expect(st().project.groups).toBeUndefined();
    expect(st().selection).toEqual([]);
  });

  it('part of a group: plain "Delete", the group stays with what is left; the last piece takes the group with it', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['b']);
    const r = oneStep('Delete', () => deletePicked());
    expect(r.message).toBe('Deleted 1 piece');
    expect(st().project.groups!.parent).toEqual({ c: 'G' });
    st().select(['c']); // (a group of one piece, fully picked, is a picked group)
    oneStep('Delete group “G”', () => deletePicked());
    expect(st().project.groups).toBeUndefined();
  });

  it('a pick that holds a locked piece is refused whole (owner answer): nothing changes, no undo step, the line names the piece', () => {
    open(['a', ['G', 'b', 'c', 'd'], 'e'], { layers: { b: { locked: true } }, groups: { G: { name: 'Sleigh' } } });
    st().select(['b', 'c', 'd']);
    const r = noStep(() => deletePicked());
    refusedWith(r, 'Nothing was deleted: “b” is locked — unlock it first');
    expect(r.removed).toEqual([]);
    expect(r.keptLocked).toEqual(['b']);
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(st().selection).toEqual(['b', 'c', 'd']);
    // the same pick again: the same refusal, still no step
    refusedWith(noStep(() => deletePicked()), 'Nothing was deleted: “b” is locked — unlock it first');
    // once it is unlocked the group goes in one step
    setUnitsLocked(['b'], false);
    oneStep('Delete group “Sleigh”', () => deletePicked());
    expect(order()).toEqual(['a', 'e']);
  });

  it('two locked pieces: the line says how many more', () => {
    open(['a', ['G', 'b', 'c', 'd']], { layers: { b: { locked: true }, c: { locked: true }, d: { locked: true } } });
    st().select(['b', 'c', 'd']);
    refusedWith(noStep(() => deletePicked()), 'Nothing was deleted: “b” and 2 more pieces are locked — unlock them first');
    st().select(['b', 'c']);
    refusedWith(noStep(() => deletePicked()), 'Nothing was deleted: “b” and 1 more piece is locked — unlock both first');
  });

  it('a locked group keeps everything: the refusal names the first locked piece, nothing changes', () => {
    open(['a', ['G', 'b', 'c']], { groups: { G: { locked: true } } });
    st().select(['b', 'c']);
    const r = noStep(() => deletePicked());
    refusedWith(r, 'Nothing was deleted: “b” and 1 more piece is locked — unlock both first');
    expect(r.keptLocked).toEqual(['b', 'c']);
    expect(st().selection).toEqual(['b', 'c']);
  });

  it('two groups: "Delete 2 groups"; a group with a loose piece keeps the plain "Delete"', () => {
    open([['G', 'a', 'b'], ['H', 'c', 'd'], 'e', 'f']);
    st().select(['a', 'b', 'c', 'd']);
    const r = oneStep('Delete 2 groups', () => deletePicked());
    expect(r.message).toBe('Deleted 4 pieces');
    open([['G', 'a', 'b'], 'c', 'd']);
    st().select(['a', 'b', 'c']);
    oneStep('Delete', () => deletePicked());
    expect(order()).toEqual(['d']);
  });

  it('a flat card: the same whole refusal (a locked piece in the pick stops the delete); an unlocked pick deletes as ever', () => {
    open(['a', 'b', 'c', 'd'], { layers: { a: { locked: true } } });
    st().select(['a', 'b', 'c']);
    const before = st().project;
    deleteSelection();
    expect(st().project).toBe(before);
    expect(status()).toBe('Nothing was deleted: “a” is locked — unlock it first');
    st().select(['b', 'c']);
    oneStep('Delete', () => deleteSelection());
    expect(status()).toBe('Deleted 2 pieces');
    expect(order()).toEqual(['a', 'd']);
    st().select([]);
    expect(noStep(() => deletePicked()).ok).toBe(true);
  });});

const clones2 = (clones: Map<string, Layer>, id: string): Layer => [...clones.values()].find((c) => c.id === id)!;

describe('Duplicate', () => {
  it('a card without groups: the same pieces, order, ids, step and line as the old implementation', () => {
    const spec = ['a', 'b', 'c', 'd'];
    for (const pick of [['b'], ['a', 'c'], ['d', 'b', 'a'], ['a', 'b', 'c', 'd']]) {
      // the old layerOps.duplicateSelection, verbatim
      setSeededRandom(77);
      const p0 = open(spec);
      st().select(pick);
      const clones = new Map<string, Layer>();
      for (const l of p0.layers) if (pick.includes(l.id)) clones.set(l.id, cloneLayer(p0, l, 4));
      const want = p0.layers.flatMap((l) => (clones.has(l.id) ? [l, clones.get(l.id)!] : [l])).map((l) => l.id);
      const wantNew = [...clones.values()].map((c) => c.id);
      // the new one, from the same seed
      setSeededRandom(77);
      const p1 = open(spec);
      st().select(pick);
      const got = oneStep('Duplicate', () => duplicateSelection());
      expect(got).toEqual(wantNew);
      expect(order()).toEqual(want);
      expect(st().selection).toEqual(wantNew);
      expect(status()).toBe(wantNew.length > 1 ? `Copied by hand: ${wantNew.length} pieces, each cut again, so not exact twins` : 'Copied by hand: 1 piece, cut again, so not an exact twin');
      for (const l of p1.layers) expect(st().project.layers.find((x) => x.id === l.id)).toBe(l); // (the originals are the very same objects)
      expect(st().project.groups).toBeUndefined();
      // the copies equal what the old implementation made from the same seed
      for (const id of wantNew) expect(st().project.layers.find((x) => x.id === id)).toEqual(clones2(clones, id));
      setSeededRandom(null);
    }
  });

  it('a whole group: a new group "G copy" as a block directly above the original, fresh ids, unlocked; selection = the copies', () => {
    open(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { name: 'Sleigh', locked: true } } });
    st().select(['b', 'c']);
    const r = oneStep('Duplicate group “Sleigh”', () => duplicatePicked(makeCloner('n')));
    expect(r).toMatchObject({ ok: true, clones: ['n1', 'n2'], groups: ['g_1'], message: 'Duplicated 2 pieces' });
    expect(order()).toEqual(['a', 'b', 'c', 'n1', 'n2', 'd']);
    const gs = st().project.groups!;
    expect(gs.list.map((g) => [g.id, g.name, g.locked])).toEqual([['G', 'Sleigh', true], ['g_1', 'Sleigh copy', false]]);
    expect(gs.parent).toEqual({ b: 'G', c: 'G', n1: 'g_1', n2: 'g_1' });
    expect(st().selection).toEqual(['n1', 'n2']);
  });

  it('a middle member: the copy sits directly above it AND joins its group (no hole in the group)', () => {
    open(['a', ['G', 'b', 'c', 'd'], 'e']);
    st().select(['c']);
    oneStep('Duplicate', () => duplicatePicked(makeCloner('n')));
    expect(order()).toEqual(['a', 'b', 'c', 'n1', 'd', 'e']);
    expect(st().project.groups!.parent).toEqual({ b: 'G', c: 'G', n1: 'G', d: 'G' });
  });

  it('two groups: "Duplicate 2 groups"', () => {
    open([['G', 'a', 'b'], ['H', 'c', 'd']]);
    st().select(['a', 'b', 'c', 'd']);
    oneStep('Duplicate 2 groups', () => duplicatePicked(makeCloner('n')));
    expect(st().project.groups!.list).toHaveLength(4);
  });

  it('ids are deterministic (G8): a group elsewhere never shifts the seeded layer ids, and group ids repeat run to run', () => {
    const run = (spec: readonly Spec[]): { copies: string[]; groupIds: string[] } => {
      setSeededRandom(2026);
      open(spec);
      st().select(['a']);
      const copies = duplicateSelection();
      return { copies, groupIds: (st().project.groups?.list ?? []).map((g) => g.id) };
    };
    const flat = run(['a', 'b', 'c', 'd']);
    const withGroup = run(['a', 'b', ['G', 'c', 'd']]);
    expect(withGroup.copies).toEqual(flat.copies);
    expect(withGroup.groupIds).toEqual(['G']);
    // the same group operations twice from the same seed give the same ids
    const twice = (): string[] => {
      setSeededRandom(5);
      open(['a', 'b', 'c', 'd', 'e', 'f']);
      st().select(['a', 'b']);
      groupSelection();
      st().select(['c', 'd']);
      groupSelection();
      st().select(['a', 'b']);
      const dup = duplicateSelection();
      return [...(st().project.groups?.list.map((g) => g.id) ?? []), ...dup];
    };
    expect(twice()).toEqual(twice());
    expect(twice().slice(0, 3)).toEqual(['g_1', 'g_2', 'g_3']);
  });

  it('an Alt-drag copy keeps its label: continueLastStep renames the duplicate step', () => {
    open(['a', ['G', 'b', 'c']]);
    st().select(['b', 'c']);
    expect(duplicateSelection(0)).toHaveLength(2);
    continueLastStep('Copy by dragging', 'drag:1');
    expect(st().past.map((e) => e.label)).toEqual(['Copy by dragging']);
  });

  it('nothing picked: nothing happens', () => {
    open(['a', 'b']);
    noStep(() => duplicatePicked(makeCloner()));
    expect(duplicateSelection()).toEqual([]);
  });
});

describe('Copy, cut and paste payloads', () => {
  it('copy: a whole group travels as a group, a partly copied one as loose pieces; "Copied 2 pieces"', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['b', 'c', 'd']);
    const whole = noStep(() => copyPicked());
    expect(whole.clipboard!.layers.map((l) => l.id)).toEqual(['b', 'c', 'd']);
    expect(whole.clipboard!.groups!.list.map((g) => g.id)).toEqual(['G']);
    expect(whole.message).toBe('Copied 3 pieces');
    st().select(['b']);
    expect(copyPicked().clipboard!.groups).toBeNull();
    st().select([]);
    expect(copyPicked().clipboard).toBeNull();
  });

  it('paste a whole group: a new group "G copy" with fresh ids on top, one "Paste" step, picked; nothing shares a reference', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['b', 'c']);
    const clip = copyPicked().clipboard!;
    const r = oneStep('Paste', () => pasteClipboard(clip, makeCloner('n')));
    expect(r).toMatchObject({ ok: true, pasted: ['n1', 'n2'], groups: ['g_1'], message: 'Pasted 2 pieces' });
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'n1', 'n2']);
    expect(st().project.groups!.list.map((g) => g.name)).toEqual(['G', 'G copy']);
    expect(st().project.groups!.parent).toMatchObject({ n1: 'g_1', n2: 'g_1' });
    expect(st().selection).toEqual(['n1', 'n2']);
    clip.layers[0].transform.x = 123456; // the clipboard shares nothing with the card
    expect(st().project.layers.find((l) => l.id === 'n1')!.transform.x).not.toBe(123456);
    expect(st().project.layers.find((l) => l.id === 'b')!.transform.x).not.toBe(123456);
    // the payload for the NEXT paste is the pasted group
    expect(r.clipboard!.layers.map((l) => l.id)).toEqual(['n1', 'n2']);
    expect(r.clipboard!.groups!.list.map((g) => g.name)).toEqual(['G copy']);
    const again = oneStep('Paste', () => pasteClipboard(r.clipboard!, makeCloner('m')));
    expect(again.groups).toEqual(['g_2']);
    expect(st().project.groups!.list.map((g) => g.name)).toEqual(['G', 'G copy', 'G copy']);
  });

  it('a partly copied group pastes ungrouped', () => {
    open(['a', ['G', 'b', 'c']]);
    st().select(['b']);
    const clip = copyPicked().clipboard!;
    oneStep('Paste', () => pasteClipboard(clip, makeCloner('n')));
    expect(order()).toEqual(['a', 'b', 'c', 'n1']);
    expect(st().project.groups!.parent).toEqual({ b: 'G', c: 'G' });
  });

  it('paste at a point: the caller moves the copies, ids stay; nothing to paste is refused', () => {
    open(['a', 'b']);
    st().select(['a']);
    const clip = copyPicked().clipboard!;
    oneStep('Paste', () => pasteClipboard(clip, makeCloner('n'), (copies) => copies.map((l) => ({ ...l, transform: { ...l.transform, x: 5, y: 6 } }) as Layer)));
    expect(st().project.layers.find((l) => l.id === 'n1')!.transform).toMatchObject({ x: 5, y: 6 });
    refusedWith(
      (() => {
        const before = st().project;
        const r = pasteClipboard({ layers: [], groups: null }, makeCloner());
        expect(st().project).toBe(before);
        return r;
      })(),
      GROUP_MESSAGES.nothingToPaste,
    );
  });

  it('cut: copies the pick, deletes it by the delete rules (one step), and the line says "Cut"', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['b', 'c']);
    const r = oneStep('Delete group “G”', () => copyPicked(true));
    expect(r.message).toBe('Cut 2 pieces');
    expect(status()).toBe('Cut 2 pieces');
    expect(r.clipboard!.groups!.list).toHaveLength(1);
    expect(order()).toEqual(['a', 'd']);
  });
});

describe('Flip', () => {
  it('a picked group: one step "Flip group “G”"; twice returns the originals; hidden members flip too', () => {
    open(['a', ['G', 'b', 'c'], 'd'], { layers: { b: { transform: { x: 100, y: 50, rotation: 0.3, scale: 1, flipX: false } }, c: { visible: false, transform: { x: 300, y: 70, rotation: -0.2, scale: 1, flipX: true } } } });
    st().select(['b', 'c']);
    const p0 = st().project;
    const r = oneStep('Flip group “G”', () => flipPicked(200));
    expect(r).toMatchObject({ ok: true, flipped: ['b', 'c'], message: 'Flipped “G”' });
    const [, b, c] = st().project.layers;
    expect(b.transform).toMatchObject({ x: 300, rotation: -0.3, flipX: true });
    expect(c.transform).toMatchObject({ x: 100, rotation: 0.2, flipX: false });
    flipPicked(200);
    for (let i = 0; i < 4; i++) {
      const was = p0.layers[i].transform;
      const now = st().project.layers[i].transform;
      expect(now.x).toBeCloseTo(was.x, 9);
      expect(now.rotation).toBeCloseTo(was.rotation, 9);
      expect(now.flipX).toBe(was.flipX);
    }
  });

  // the canvas measures the line from the drawn outlines, and a piece just scaled is redrawn with a new cut a moment later
  it('twice returns the originals even when the line measured the second time is another one', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['b', 'c']);
    const xs = () => st().project.layers.map((l) => l.transform.x);
    const was = xs();
    flipPicked(759.87);
    flipPicked(754.78);
    xs().forEach((x, i) => expect(x).toBeCloseTo(was[i], 9));
    // and again, after undo and redo of the two
    flipPicked(759.87);
    st().undo();
    st().redo();
    flipPicked(700);
    xs().forEach((x, i) => expect(x).toBeCloseTo(was[i], 9));
  });

  it('a group that was changed after a flip mirrors about the line measured now', () => {
    open(['a', ['G', 'b', 'c'], 'd']);
    st().select(['b', 'c']);
    flipPicked(200);
    st().updateLayer('b', (l) => void (l.transform.x += 10));
    const x = st().project.layers[1].transform.x;
    flipPicked(500);
    expect(st().project.layers[1].transform.x).toBeCloseTo(1000 - x, 9);
  });

  it('several loose pieces: "Flip 3 pieces"', () => {
    open(['a', 'b', 'c', 'd']);
    st().select(['a', 'b', 'c']);
    oneStep('Flip 3 pieces', () => flipPicked(0));
  });

  it('locked pieces stay ("1 locked piece stayed"); a locked group does not move; no geometry says so', () => {
    open(['a', ['G', 'b', 'c'], 'd'], { layers: { b: { locked: true } } });
    st().select(['b', 'c']);
    const r = oneStep('Flip group “G”', () => flipPicked(0));
    expect(r.message).toBe('1 locked piece stayed');
    open(['a', ['G', 'b', 'c']], { groups: { G: { locked: true } } });
    st().select(['b', 'c']);
    refusedWith(noStep(() => flipPicked(0)), '“G” is locked — unlock it to move it');
    refusedWith(noStep(() => flipPicked(null)), OP_MESSAGES.showToMove);
    refusedWith(noStep(() => flipPicked(Number.NaN)), 'Show the group to move it');
  });
});

describe('layerOps entry points', () => {
  it('moveLayerRelative on a flat card: the old placement for every pair, one "Reorder" step, none when already there', () => {
    const base = ['a', 'b', 'c', 'd', 'e'];
    for (const id of base) {
      for (const target of base) {
        for (const above of [true, false]) {
          const p0 = open(base);
          // the old algorithm
          const f = base.indexOf(id);
          const t = base.indexOf(target);
          let want: string[] | null = null;
          if (f !== t) {
            const to = above ? (f < t ? t : t + 1) : f < t ? t - 1 : t;
            if (to !== f) {
              want = base.filter((x) => x !== id);
              want.splice(to, 0, id);
            }
          }
          if (want) {
            oneStep('Reorder', () => moveLayerRelative(id, target, above));
            expect(order()).toEqual(want);
            for (const l of st().project.layers) expect(l).toBe(p0.layers.find((x) => x.id === l.id));
          } else {
            moveLayerRelative(id, target, above);
            expect(st().project).toBe(p0);
            expect(calls).toHaveLength(0);
          }
        }
      }
    }
  });

  it('every routed entry point leaves a flat card flat: no `groups` key, the layer objects the very same', () => {
    const p0 = open(['a', 'b', 'c', 'd']);
    st().select(['b', 'c']);
    restackSelection(1);
    moveLayerRelative('a', 'd', true);
    nudgeSelection(0, 0);
    const copies = duplicateSelection();
    st().select(copies);
    deleteSelection();
    const p = st().project;
    expect('groups' in p).toBe(false);
    expect(order(p).sort()).toEqual(['a', 'b', 'c', 'd']);
    for (const l of p.layers) expect(l === p0.layers.find((x) => x.id === l.id) || l.id === 'b' || l.id === 'c').toBe(true);
  });

  it('the groups-aware entry points keep the card valid whatever is picked', () => {
    open(['a', ['G', 'b', 'c'], 'd', 'e']);
    for (const pick of [['a'], ['b'], ['b', 'c'], ['b', 'd'], ['a', 'e'], ['c', 'd', 'e']]) {
      for (const dir of [1, -1, 'top', 'bottom'] as const) {
        st().select(pick);
        restackSelection(dir);
        expect(validateGroups(st().project), JSON.stringify([pick, dir])).toBeNull();
      }
    }
    moveLayerRelative('d', 'b', true); // next to a member: joins its group
    expect(st().project.groups!.parent.d).toBe('G');
    moveLayerRelative('G', 'e', false); // a group row as the dragged node
    expect(validateGroups(st().project)).toBeNull();
  });

  it('nudge: a piece in a locked group stays put and the line says so; a flat card stays silent as ever', () => {
    open(['a', ['G', 'b', 'c'], 'd'], { groups: { G: { locked: true } } });
    st().select(['b', 'c']);
    const x0 = st().project.layers[1].transform.x;
    nudgeSelection(5, 0);
    expect(st().project.layers[1].transform.x).toBe(x0);
    // a locked group does not move at all: the same line as a drag, flip and turn (amendment G3)
    expect(status()).toBe('“G” is locked — unlock it to move it');
    st().select(['a', 'b']);
    nudgeSelection(5, 0); // (stuck down: the first press only says what it will cost)
    expect(st().project.layers[0].transform.x).toBe(x0);
    expect(status()).toBe('1 locked piece stayed');
    nudgeSelection(5, 0);
    expect(st().project.layers[0].transform.x).toBe(x0 + 5);
    expect(st().project.layers[1].transform.x).toBe(x0);
    open(['a', 'b'], { layers: { a: { locked: true } } });
    st().updateProject((d) => void (d.editMode = 'dry-fit'), { noHistory: true });
    st().setUi({ status: 'Ready' });
    st().select(['a', 'b']);
    nudgeSelection(5, 0);
    expect(status()).toBe('Ready');
    expect(st().project.layers[0].transform.x).toBe(100);
    expect(st().project.layers[1].transform.x).toBe(105);
  });
});

// ---------------------------------------------------------------------------
// A random walk through every operation: the card stays valid, one step per change, undo walks all the way back
// ---------------------------------------------------------------------------

describe('a random walk', () => {
  it('stays valid after every operation; a change is exactly one undo step, a refusal or no-op none; undo and redo return the very same objects', () => {
    const changedBy: Record<string, number> = {};
    for (let seed = 1; seed <= 120; seed++) {
      const rnd = mulberry32(seed * 7919);
      const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
      setSeededRandom(seed);
      const start = open(['p0', 'p1', 'p2', 'p3', 'p4', 'p5']);
      let clip: ReturnType<typeof copyPicked>['clipboard'] = null;
      const trail: string[] = [];
      for (let n = 0; n < 24; n++) {
        const p = st().project;
        const gi = groupIndex(p);
        const layers = p.layers.map((l) => l.id);
        const groups = (p.groups?.list ?? []).map((g) => g.id);
        const some = (k: number): string[] => [...new Set(Array.from({ length: k }, () => pick(layers)))];
        st().select(layers.length ? some(1 + Math.floor(rnd() * 3)) : []);
        const before = st().project;
        const pastBefore = st().past.length;
        const callsBefore = calls.length;
        const opName = pick(['group', 'ungroup', 'move', 'restack', 'delete', 'dup', 'hide', 'lock', 'rename', 'flip', 'paste', 'putin', 'takeout', 'unitsHide']);
        trail.push(opName);
        let r: OpResult = { ok: true, changed: false };
        switch (opName) {
          case 'group': r = groupSelection(); break;
          case 'ungroup': r = ungroupSelection(); break;
          case 'move': r = moveRelative([pick(layers.concat(groups))], pick([...layers, ...groups, null]), pick(['above', 'below', 'into'] as const)); break;
          case 'restack': restackSelection(pick([1, -1, 'top', 'bottom'] as const)); r = { ok: true, changed: st().project !== before }; break;
          case 'delete': if (layers.length > 2) { r = deletePicked(); } break;
          case 'dup': r = duplicatePicked(makeCloner(`d${seed}_${n}_`)); break;
          case 'hide': if (groups.length) r = setGroupVisible([pick(groups)], rnd() < 0.5); break;
          case 'lock': if (groups.length) r = setGroupLocked([pick(groups)], rnd() < 0.5); break;
          case 'rename': if (groups.length) r = renameGroup(pick(groups), pick(['', 'Sleigh', '  Tree  ', 'x'.repeat(100)])); break;
          case 'flip': r = flipPicked(rnd() * 400); break;
          case 'paste': { const c = copyPicked().clipboard; if (c) clip = c; if (clip) r = pasteClipboard(clip, makeCloner(`c${seed}_${n}_`)); break; }
          case 'putin': r = putInGroupAbove(); break;
          case 'takeout': r = takeOutOfGroup(); break;
          case 'unitsHide': r = setUnitsVisible(some(2), rnd() < 0.5); break;
        }
        void gi;
        const after = st().project;
        const steps = st().past.length - pastBefore;
        const made = calls.length - callsBefore;
        const ctx = `seed ${seed} step ${n} ${trail.join(',')}`;
        expect(validateGroups(after), ctx).toBeNull();
        if (opName === 'paste' || opName === 'dup') expect(made, ctx).toBeLessThanOrEqual(1);
        if (opName === 'delete' && made) expect(made, ctx).toBe(1);
        expect(steps, ctx).toBe(made); // (a commit is a step: none of these coalesce)
        if (made === 0) expect(after, ctx).toBe(before);
        else {
          expect(after, ctx).not.toBe(before);
          changedBy[opName] = (changedBy[opName] ?? 0) + 1;
        }
        if (opName !== 'delete' && opName !== 'restack' && opName !== 'dup' && opName !== 'paste' && opName !== 'unitsHide') expect(r.changed, ctx).toBe(made === 1);
      }
      // undo all the way back: the very first project; redo all the way forward: the very last
      const last = st().project;
      const depth = st().past.length;
      for (let i = 0; i < depth; i++) st().undo();
      expect(st().project).toBe(start);
      for (let i = 0; i < depth; i++) st().redo();
      expect(st().project).toBe(last);
    }
    // the walk really exercised every operation (not just refusals)
    for (const op of ['group', 'ungroup', 'move', 'restack', 'delete', 'dup', 'hide', 'lock', 'rename', 'flip', 'paste', 'putin', 'takeout', 'unitsHide']) {
      expect(changedBy[op], `${op} rarely changed anything: ${JSON.stringify(changedBy)}`).toBeGreaterThanOrEqual(5);
    }
  });
});

const sources = import.meta.glob<string>('../group{Ops,Ui}.ts', { query: '?raw', import: 'default', eager: true });

describe('layering', () => {
  it('the state files import the model and the store only (nothing from ui/), and never mint a random id inside a recipe', () => {
    expect(Object.keys(sources).sort()).toEqual(['../groupOps.ts', '../groupUi.ts']);
    for (const [file, src] of Object.entries(sources)) {
      const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
      expect(imports.filter((i) => /\/ui\//.test(i)), file).toEqual([]);
      expect(src, file).not.toMatch(/newId\(|randomSeed\(|Math\.random|crypto\./);
    }
  });

  it('the fixture helpers are what the tests think they are', () => {
    expect(ids(mk(['a', ['G', 'b'], 'c']))).toEqual(['a', 'b', 'c']);
    expect(mkLayer('x').locked).toBe(false);
  });
});
