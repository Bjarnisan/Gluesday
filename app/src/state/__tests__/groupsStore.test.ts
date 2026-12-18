/**
 * Layer groups in the store: a group made by the model operations inside `updateProject` goes through undo and redo with
 * layers and groups in agreement every time, the commit heal keeps writers that do not know about groups honest, and
 * `setProject` never lets an invalid set in (an opened file, an autosave recovery).
 */
import { describe, expect, it } from 'vitest';
import { endCoalesce, useStore } from '../store';
import { createProject, createShapeLayer } from '../../model/factory';
import { groupIndex, newGroupId, validateGroups, type GroupSet } from '../../model/groups';
import { applyGroup, applyUngroup } from '../../model/groupsOps';
import type { Project } from '../../model/types';

const st = () => useStore.getState();
const order = (p: Project = st().project): string[] => p.layers.map((l) => l.id);

/** A fresh, clean card of four pieces a, b, c, d (bottom to top) with no groups. */
function openCard(extra?: (p: Project) => void): string[] {
  const p = createProject({ name: 'Groups card' });
  for (const [i, kind] of (['star', 'heart', 'rect', 'circle'] as const).entries()) {
    const l = createShapeLayer(p, kind);
    l.id = 'abcd'[i];
    p.layers.push(l);
  }
  extra?.(p);
  st().setProject(p, { savedName: 'Groups card' });
  endCoalesce();
  return order(p);
}

/** What the action layer will do: the id is minted OUTSIDE the recipe (G8), then one updateProject call. */
function group(ids: string[]): string {
  const gid = newGroupId(st().project);
  let ok = false;
  st().updateProject(
    (d) => {
      ok = applyGroup(d, ids, gid).ok;
    },
    { label: `Group ${ids.length} pieces` },
  );
  expect(ok).toBe(true);
  return gid;
}

/** Layers and groups agree: valid, and the index answers for exactly the pieces of the set. */
function agree(p: Project = st().project): void {
  expect(validateGroups(p)).toBeNull();
  if (!p.groups) return;
  expect(p.groups.list.length).toBeGreaterThan(0); // never an empty set
  const ids = new Set(order(p));
  for (const k of Object.keys(p.groups.parent)) expect(ids.has(k) || groupIndex(p).group(k) !== undefined, k).toBe(true);
}

describe('a group through undo and redo', () => {
  it('make a group, undo, redo: the layers and the groups agree at every step and the very same states come back', () => {
    openCard();
    const before = st().project;
    const gid = group(['b', 'c']);
    const grouped = st().project;
    expect(grouped.groups!.list.map((g) => g.id)).toEqual([gid]);
    expect(grouped.groups!.parent).toEqual({ b: gid, c: gid });
    expect(order()).toEqual(['a', 'b', 'c', 'd']); // contiguous already: nothing moved
    agree();
    expect(st().past.map((e) => e.label)).toEqual(['Group 2 pieces']);

    st().undo();
    expect(st().project).toBe(before);
    expect(st().project.groups).toBeUndefined();
    expect('groups' in st().project).toBe(false);
    agree();

    st().redo();
    expect(st().project).toBe(grouped);
    expect(st().project.groups).toEqual(grouped.groups);
    agree();

    // and once more round, so the stacks are not just lucky the first time
    st().undo();
    st().redo();
    expect(st().project).toBe(grouped);
  });

  it('a group of scattered pieces (the gather moves layers): undo gives back both the order and the absence of groups', () => {
    openCard();
    const gid = group(['a', 'c']); // b sits between them and drops below the group
    expect(order()).toEqual(['b', 'a', 'c', 'd']);
    agree();
    st().undo();
    expect(order()).toEqual(['a', 'b', 'c', 'd']);
    expect(st().project.groups).toBeUndefined();
    st().redo();
    expect(order()).toEqual(['b', 'a', 'c', 'd']);
    expect(st().project.groups!.list[0].id).toBe(gid);
    agree();
  });

  it('ungroup, then undo: the group (with its flags) is back; redo dissolves it again', () => {
    openCard();
    const gid = group(['b', 'c']);
    st().updateProject((d) => void (d.groups!.list[0].locked = true), { label: 'Lock group' });
    const locked = st().project;
    st().updateProject((d) => void applyUngroup(d, [gid]), { label: 'Ungroup' });
    expect(st().project.groups).toBeUndefined();
    expect(st().project.layers.find((l) => l.id === 'b')!.locked).toBe(true); // the lock was baked into the pieces
    agree();
    st().undo();
    expect(st().project).toBe(locked);
    expect(st().project.groups!.list[0].locked).toBe(true);
    agree();
    st().redo();
    expect(st().project.groups).toBeUndefined();
  });

  it('hide, lock and rename of a group are undoable single steps that touch no layer object', () => {
    openCard();
    group(['b', 'c']);
    const layers = st().project.layers;
    st().updateProject((d) => void (d.groups!.list[0].visible = false), { label: 'Hide group' });
    expect(st().project.layers).toBe(layers); // the pieces were not copied
    expect(groupIndex(st().project).visible(layers[1])).toBe(false);
    st().undo();
    expect(groupIndex(st().project).visible(layers[1])).toBe(true);
    agree();
  });
});

describe('the commit heal', () => {
  it('a writer that does not know about groups (moveLayer) cannot leave a member out of its group run', () => {
    openCard();
    const gid = group(['b', 'c']);
    const grouped = st().project;
    st().moveLayer('b', 3); // a c d b: b is torn away from c
    const after = st().project;
    agree(after);
    expect(after.layers).toHaveLength(4);
    // the least change (G9): a tie keeps more members, so the group stays whole and the one piece in its way (d) moves up
    expect(order(after)).toEqual(['a', 'c', 'b', 'd']);
    expect(after.groups!.parent).toEqual({ b: gid, c: gid });
    st().undo();
    expect(st().project).toBe(grouped);
    agree();
  });

  it('removeLayers: a group left with one piece stays; a group left with none is gone and `groups` is absent again', () => {
    openCard();
    const gid = group(['b', 'c']);
    st().removeLayers(['b']);
    expect(order()).toEqual(['a', 'c', 'd']);
    expect(st().project.groups!.parent).toEqual({ c: gid }); // stale key pruned, the one-piece group stays
    agree();
    st().removeLayers(['c']);
    expect(order()).toEqual(['a', 'd']);
    expect(st().project.groups).toBeUndefined();
    expect('groups' in st().project).toBe(false);
    agree();
    st().undo();
    expect(st().project.groups!.parent).toEqual({ c: gid });
    st().undo();
    expect(st().project.groups!.parent).toEqual({ b: gid, c: gid });
    agree();
  });

  it('addLayer into the middle of a group run joins no group and does not break it', () => {
    openCard();
    group(['b', 'c']);
    st().addLayer(createShapeLayer(st().project, 'star'), { index: 2 }); // between b and c
    const p = st().project;
    agree(p);
    expect(p.layers).toHaveLength(5);
  });

  it('a card without groups costs nothing: the same project object comes out of an edit that changes no groups', () => {
    openCard();
    st().updateProject((d) => void (d.layers[0].transform.x += 5), { label: 'Move' });
    expect(st().project.groups).toBeUndefined();
    expect('groups' in st().project).toBe(false);
    // a drag frame on a grouped card keeps the groups object (the index memo stays a hit)
    group(['b', 'c']);
    const gs: GroupSet = st().project.groups!;
    st().updateProject((d) => void (d.layers[1].transform.x += 5), { label: 'Move' });
    expect(st().project.groups).toBe(gs);
  });
});

describe('setProject', () => {
  it('keeps a valid project as it is (the very same object) and one without groups too', () => {
    openCard();
    group(['b', 'c']);
    const p = st().project;
    st().setProject(p);
    expect(st().project).toBe(p);
    const plain = createProject({ name: 'Plain' });
    st().setProject(plain);
    expect(st().project).toBe(plain);
  });

  it('never lets an invalid set in: a recovered card with damaged groups opens repaired', () => {
    const base = openCard();
    const grouped = { ...st().project, groups: { v: 1, list: [{ id: 'g_1', name: 'Sleigh', visible: true, locked: false }], parent: { a: 'g_1', c: 'g_1', ghost: 'g_1' } } } as Project; // a and c split by b, a stale key
    st().setProject(grouped);
    const p = st().project;
    agree(p);
    expect(order(p).sort()).toEqual([...base].sort()); // nothing lost
    expect(p.groups?.parent).not.toHaveProperty('ghost');
    expect(st().past).toEqual([]);
    expect(st().dirty).toBe(false);

    // garbage, an empty set and a newer version: no groups, pieces all there
    for (const junk of ['x', { v: 1, list: [], parent: {} }, { v: 9, list: [], parent: {} }]) {
      st().setProject({ ...grouped, groups: junk } as unknown as Project);
      expect(st().project.groups, JSON.stringify(junk)).toBeUndefined();
      expect('groups' in st().project).toBe(false);
      expect(st().project.layers).toHaveLength(4);
    }
  });
});
