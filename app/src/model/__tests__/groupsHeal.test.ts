import { describe, expect, it } from 'vitest';
import { validateGroups, type Group, type GroupSet } from '../groups';
import type { Project } from '../types';
import { NEWER_GROUPS_WARNING, groupsDamaged, healAfterProduce, healGroups, normalizeGroups, normalizeProjectGroups, relinearise, repairGroups } from '../groupsHeal';
import { bare, ids, mk, mkLayer, run } from './groupsKit';

const grp = (id: string, over: Partial<Group> = {}): Group => ({ id, name: id, visible: true, locked: false, ...over });
/** Layers in the given order (not necessarily contiguous) with the given parent record. */
const card = (order: string[], groups: string[], parent: Record<string, string>): Project => bare(order.map((i) => mkLayer(i)), { v: 1, list: groups.map((g) => grp(g)), parent });

describe('relinearise: the gather', () => {
  it('is the identity on valid input (the same array)', () => {
    const p = mk(['a', ['G', 'b', 'c'], 'd']);
    expect(relinearise(p.layers, p.groups)).toBe(p.layers);
    const flat = mk(['a', 'b']);
    expect(relinearise(flat.layers, flat.groups)).toBe(flat.layers);
  });

  it('gathers a scattered group at its topmost member; pieces between drop below the block', () => {
    const p = card(['a', 'x', 'b', 'y'], ['G'], { a: 'G', b: 'G' });
    expect(ids({ layers: relinearise(p.layers, p.groups) })).toEqual(['x', 'a', 'b', 'y']);
    const q = card(['a', 'x', 'y', 'b'], ['G'], { a: 'G', b: 'G' });
    expect(ids({ layers: relinearise(q.layers, q.groups) })).toEqual(['x', 'y', 'a', 'b']);
  });

  it('works for nested groups and is idempotent', () => {
    const p = card(['a', 'x', 'b', 'y', 'c'], ['O', 'I'], { a: 'O', b: 'I', c: 'I', I: 'O' });
    const once = relinearise(p.layers, p.groups);
    expect(ids({ layers: once })).toEqual(['x', 'y', 'a', 'b', 'c']);
    expect(relinearise(once, p.groups)).toBe(once);
  });
});

describe('GRP-07 heal: the least change (the window rule)', () => {
  it('returns the same object when the groups are valid', () => {
    const p = mk(['a', ['G', 'b', 'c'], 'd']);
    expect(healGroups(p)).toBe(p);
    expect(repairGroups(p.layers, p.groups).groups).toBe(p.groups);
  });

  it('a stranger between two members moves just above them; the group stays whole', () => {
    const p = card(['a', 'x', 'b'], ['G'], { a: 'G', b: 'G' });
    const h = healGroups(p);
    expect(ids(h)).toEqual(['a', 'b', 'x']);
    expect(h.groups).toBe(p.groups); // membership did not change: the same object
    expect(h.layers[0]).toBe(p.layers[0]); // and no layer object was copied
    expect(h.layers[1]).toBe(p.layers[2]);
    expect(validateGroups(h)).toBeNull();
  });

  it('when keeping every member would move more than losing one, the far member leaves and nothing moves', () => {
    const p = card(['a', 'x', 'y', 'b'], ['G'], { a: 'G', b: 'G' });
    const h = healGroups(p);
    expect(ids(h)).toEqual(['a', 'x', 'y', 'b']); // layers untouched
    expect(h.layers).toBe(p.layers);
    // a tie in cost and size keeps the lowest window
    expect(h.groups!.parent).toEqual({ a: 'G' });
  });

  it('a member far above a tight run leaves; the run stays', () => {
    const p = card(['a', 'b', 'x', 'x2', 'x3', 'c'], ['G'], { a: 'G', b: 'G', c: 'G' });
    const h = healGroups(p);
    expect(h.layers).toBe(p.layers);
    expect(h.groups!.parent).toEqual({ a: 'G', b: 'G' });
  });

  it('ties keep more members', () => {
    // [a x b]: keeping both costs 1 (x moves), keeping one costs 1 (the other leaves): both stay, x moves
    expect(healGroups(card(['a', 'x', 'b'], ['G'], { a: 'G', b: 'G' })).groups!.parent).toEqual({ a: 'G', b: 'G' });
  });

  it('never reorders the members', () => {
    const p = card(['c', 'x', 'a', 'y', 'b'], ['G'], { c: 'G', a: 'G', b: 'G' });
    const h = healGroups(p);
    expect(ids(h)).toEqual(['c', 'a', 'b', 'x', 'y']);
  });

  it('a whole group between two members is left alone: losing one member is cheaper than dragging it', () => {
    // G = {a, b} with the whole group H = {y1, y2} between them. Keeping both would move H (2 pieces); losing b costs 1.
    const p = card(['a', 'y1', 'y2', 'b', 'z'], ['G', 'H'], { a: 'G', b: 'G', y1: 'H', y2: 'H' });
    const h = healGroups(p);
    expect(validateGroups(h)).toBeNull();
    expect(ids(h)).toEqual(['a', 'y1', 'y2', 'b', 'z']);
    expect(h.groups!.parent).toEqual({ a: 'G', y1: 'H', y2: 'H' });
  });

  it('a whole group inside the window moves as one block, still whole', () => {
    // three members on each side of H = {y1, y2}: moving H (2 pieces) is cheaper than losing three members
    const p = card(['a1', 'a2', 'a3', 'y1', 'y2', 'b1', 'b2', 'b3'], ['G', 'H'], { a1: 'G', a2: 'G', a3: 'G', b1: 'G', b2: 'G', b3: 'G', y1: 'H', y2: 'H' });
    const h = healGroups(p);
    expect(validateGroups(h)).toBeNull();
    expect(ids(h)).toEqual(['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'y1', 'y2']); // H went above G's block, in one piece
    expect(h.groups!.parent).toEqual(p.groups!.parent);
  });

  it('a nested group is made whole first, so its holder sees it whole', () => {
    const p = card(['a', 'b', 'y', 'c'], ['G', 'H'], { a: 'G', H: 'G', b: 'H', c: 'H' });
    const h = healGroups(p, 2);
    expect(ids(h)).toEqual(['a', 'b', 'c', 'y']);
    expect(h.groups!.parent).toEqual(p.groups!.parent);
  });

  it('a member that leaves a nested group goes to the holder of that group, and the holder may keep it', () => {
    // G holds a and H = {b, c}; H's members are two apart. H keeps the lowest window (b), c leaves H and stays in G.
    const p = card(['b', 'a', 'x1', 'c'], ['G', 'H'], { a: 'G', H: 'G', b: 'H', c: 'H' });
    const h = healGroups(p, 2);
    expect(validateGroups(h, 2)).toBeNull();
    expect(h.groups!.parent).toEqual({ a: 'G', H: 'G', b: 'H', c: 'G' });
    expect(ids(h)).toEqual(['b', 'a', 'c', 'x1']); // x1 went above G's block
  });

  it('a member far from its holder too leaves the holder and ends up at the top level', () => {
    const p = card(['b', 'a', 'x1', 'x2', 'x3', 'c'], ['G', 'H'], { a: 'G', H: 'G', b: 'H', c: 'H' });
    const h = healGroups(p, 2);
    expect(validateGroups(h, 2)).toBeNull();
    expect(h.groups!.parent.c).toBeUndefined();
    expect(h.layers).toBe(p.layers);
  });

  it('prunes stale keys, keys that name no group, self parents and __proto__ keys', () => {
    const parent = JSON.parse('{"a":"G","b":"G","gone":"G","a2":"nope","G":"G","__proto__":"G"}') as Record<string, string>;
    const p = card(['a', 'b', 'a2'], ['G'], parent);
    const h = healGroups(p);
    expect(h.groups!.parent).toEqual({ a: 'G', b: 'G' });
    expect(Object.keys(h.groups!.parent)).not.toContain('__proto__');
    expect(validateGroups(h)).toBeNull();
  });

  it('drops groups with a bad, duplicate or piece id, and empty groups to a fixpoint', () => {
    const p = bare([mkLayer('a'), mkLayer('b'), mkLayer('c')], {
      v: 1,
      list: [grp('G'), grp('G', { name: 'dup' }), grp('a'), grp('__proto__'), grp(''), grp('E1'), grp('E2'), grp('F')],
      parent: { a: 'G', b: 'G', E1: 'E2', E2: 'F', F: 'G' },
    });
    const h = healGroups(p);
    expect(h.groups!.list.map((g) => g.id)).toEqual(['G']);
    expect(h.groups!.list[0].name).toBe('G'); // the first duplicate wins
    expect(h.groups!.parent).toEqual({ a: 'G', b: 'G' });
    expect(validateGroups(h)).toBeNull();
  });

  it('drops an empty set altogether', () => {
    const p = bare([mkLayer('a')], { v: 1, list: [grp('G')], parent: {} });
    const h = healGroups(p);
    expect('groups' in h).toBe(false);
    expect(h.layers).toBe(p.layers);
    expect('groups' in healGroups(bare([mkLayer('a')], { v: 1, list: [], parent: {} }))).toBe(false);
    expect('groups' in healGroups({ ...mk(['a']), groups: null } as unknown as Project)).toBe(false);
  });

  it('cuts cycles deterministically: groups walked in list order, the link that would revisit is dropped', () => {
    const p = card(['x', 'y'], ['A', 'B'], { x: 'A', y: 'B', A: 'B', B: 'A' });
    const h = healGroups(p, 2);
    expect(h.groups!.parent).toEqual({ x: 'A', y: 'B', A: 'B' }); // B's link to A went
    expect(validateGroups(h, 2)).toBeNull();
    expect(healGroups(p, 2)).toEqual(h); // the same every time
    // at depth 1 the piece is hoisted to the outermost group and A, left empty, goes
    const flat = healGroups(p, 1);
    expect(flat.groups!.parent).toEqual({ x: 'B', y: 'B' });
    expect(flat.groups!.list.map((g) => g.id)).toEqual(['B']);
  });

  it('hoists over-deep pieces to their ancestor at the limit; the groups they leave vanish', () => {
    const p = mk([['O', ['M', ['I', 'a', 'b']], 'c']]);
    const one = healGroups(p, 1);
    expect(one.groups!.parent).toEqual({ a: 'O', b: 'O', c: 'O' });
    expect(one.groups!.list.map((g) => g.id)).toEqual(['O']);
    const two = healGroups(p, 2);
    expect(two.groups!.parent).toEqual({ a: 'M', b: 'M', M: 'O', c: 'O' });
    expect(two.groups!.list.map((g) => g.id)).toEqual(['O', 'M']);
    expect(healGroups(p, 3)).toBe(p);
  });

  it('is idempotent and the gather is never needed', () => {
    const cases: Project[] = [
      card(['a', 'x', 'b'], ['G'], { a: 'G', b: 'G' }),
      card(['a', 'x', 'y', 'b'], ['G'], { a: 'G', b: 'G' }),
      card(['x', 'y'], ['A', 'B'], { x: 'A', y: 'B', A: 'B', B: 'A' }),
      card(['a', 'b1', 'y', 'b2', 'c'], ['O', 'I'], { a: 'O', b1: 'I', b2: 'I', c: 'O', I: 'O' }),
      card(['x1', 'y1', 'x2', 'y2'], ['X', 'Y'], { x1: 'X', x2: 'X', y1: 'Y', y2: 'Y' }),
    ];
    for (const depth of [1, 2, 3]) {
      for (const c of cases) {
        const h = healGroups(c, depth);
        expect(validateGroups(h, depth)).toBeNull();
        expect(healGroups(h, depth)).toBe(h);
        expect(repairGroups(c.layers, c.groups, depth).gathered).toBe(false);
      }
    }
  });

  it('interleaved groups both come out whole', () => {
    const h = healGroups(card(['x1', 'y1', 'x2', 'y2'], ['X', 'Y'], { x1: 'X', x2: 'X', y1: 'Y', y2: 'Y' }));
    expect(ids(h)).toEqual(['x1', 'x2', 'y1', 'y2']);
  });
});

describe('healAfterProduce: the commit hook and its fast paths', () => {
  it('no groups after the edit: the very same object, one property read', () => {
    const prev = mk(['a', ['G', 'b', 'c']]);
    const next = run(prev, (d) => void d.layers.reverse()).next;
    const noGroups = { ...next, groups: undefined } as Project;
    expect(healAfterProduce(prev, noGroups)).toBe(noGroups);
  });

  it('same groups object and the same layer ids: trusts the previous card (no validity pass)', () => {
    const prev = card(['a', 'x', 'b'], ['G'], { a: 'G', b: 'G' }); // (invalid on purpose: a pass would repair it)
    const next = { ...prev, layers: prev.layers.map((l) => ({ ...l })) };
    expect(healAfterProduce(prev, next)).toBe(next);
  });

  it('a valid change keeps the object; an invalid one is repaired', () => {
    const prev = mk(['a', ['G', 'b', 'c'], 'd']);
    const ok = run(prev, (d) => void d.layers.unshift(d.layers.pop()!)).next;
    expect(healAfterProduce(prev, ok)).toBe(ok);
    const bad = run(prev, (d) => {
      d.layers = [d.layers[0], d.layers[1], d.layers[3], d.layers[2]];
    }).next;
    expect(validateGroups(bad)).not.toBeNull();
    const fixed = healAfterProduce(prev, bad);
    expect(fixed).not.toBe(bad);
    expect(validateGroups(fixed)).toBeNull();
    expect(healAfterProduce(bad, fixed)).toBe(fixed);
  });

  it('repairs what code that does not know about groups does: wholesale layer rewrites and removals', () => {
    const prev = mk(['a', ['G', 'b', 'c', 'd'], 'e']);
    // an unaware writer sends one member to the back
    const sent = run(prev, (d) => {
      const [x] = d.layers.splice(2, 1);
      d.layers.unshift(x);
    }).next;
    const h = healAfterProduce(prev, sent);
    expect(validateGroups(h)).toBeNull();
    // an unaware writer removes pieces and leaves their keys behind
    const removed = run(prev, (d) => {
      d.layers = d.layers.filter((l) => l.id !== 'b' && l.id !== 'c' && l.id !== 'd');
    }).next;
    const r = healAfterProduce(prev, removed);
    expect(validateGroups(r)).toBeNull();
    expect('groups' in r).toBe(false);
  });
});

describe('GRP-08 normalizeGroups (loading)', () => {
  const layers = () => ['a', 'b', 'c', 'd'].map((i) => mkLayer(i));
  const raw = (over: Record<string, unknown> = {}) => ({ v: 1, list: [{ id: 'G', name: 'Pair', visible: true, locked: false }], parent: { b: 'G', c: 'G' }, ...over });

  it('a valid set comes through, with no warnings and the same layers array', () => {
    const l = layers();
    const w: string[] = [];
    const r = normalizeGroups(raw(), l, w);
    expect(r.layers).toBe(l);
    expect(r.groups).toEqual({ v: 1, list: [{ id: 'G', name: 'Pair', visible: true, locked: false }], parent: { b: 'G', c: 'G' } });
    expect(w).toEqual([]);
  });

  it('not an object, missing or wrong v: no groups; only a NEWER v warns', () => {
    for (const bad of [undefined, null, 5, 'x', [], true, { list: [] }, { v: 0 }, { v: 'x' }, { v: -1 }, { v: '2' }, { v: NaN }]) {
      const w: string[] = [];
      const r = normalizeGroups(bad, layers(), w);
      expect(r.groups, JSON.stringify(bad)).toBeUndefined();
      expect('groups' in r).toBe(false);
      expect(w).toEqual([]);
    }
    const w: string[] = [];
    expect(normalizeGroups({ v: 2, list: [], parent: {} }, layers(), w).groups).toBeUndefined();
    expect(w).toEqual(['This card has grouping from a newer version; the pieces are shown ungrouped.']);
    expect(NEWER_GROUPS_WARNING).toBe(w[0]);
  });

  it('cleans entries: names, flags, ids', () => {
    const r = normalizeGroups(
      raw({
        list: [
          { id: 'G', name: '  Pair  ', visible: 0, locked: 'yes' },
          { id: 'H', name: 7, extra: 'junk' },
          { id: 'K', name: '   ' },
          { id: 'L', name: 'x'.repeat(200) },
          { id: 'G', name: 'dup' },
          { id: 'a', name: 'piece id' },
          { id: '__proto__', name: 'p' },
          { id: 12 },
          null,
          'str',
        ],
        parent: { b: 'G', c: 'G', d: 'H', a: 'K' },
      }),
      layers(),
      [],
    );
    const list = r.groups!.list;
    expect(list.map((g) => g.id)).toEqual(['G', 'H', 'K']); // L holds nothing
    expect(list[0]).toEqual({ id: 'G', name: 'Pair', visible: false, locked: true });
    expect(Object.keys(list[1])).toEqual(['id', 'name', 'visible', 'locked']);
    expect(list[1].name).toBe('Group 1');
    expect(list[2].name).toBe('Group 2');
  });

  it('keeps only own keys and never pollutes Object.prototype', () => {
    const hostile = JSON.parse('{"v":1,"list":[{"id":"G","name":"g","__proto__":{"polluted":1}}],"parent":{"b":"G","c":"G","__proto__":"G","constructor":"G"}}');
    const r = normalizeGroups(hostile, layers(), []);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(r.groups!.parent)).toEqual(['b', 'c']);
    const inherited = Object.create({ b: 'G', c: 'G' }) as Record<string, string>;
    expect(normalizeGroups({ v: 1, list: [{ id: 'G', name: 'g' }], parent: inherited }, layers(), []).groups).toBeUndefined();
  });

  it('pieces called like Object.prototype members can be grouped (own keys, not inherited ones)', () => {
    const l = ['constructor', 'toString', 'valueOf', 'z'].map((i) => mkLayer(i));
    const r = normalizeGroups({ v: 1, list: [{ id: 'G', name: 'g' }], parent: { constructor: 'G', toString: 'G' } }, l, []);
    expect(r.groups!.parent).toEqual({ constructor: 'G', toString: 'G' });
    expect(Object.keys(r.groups!.parent)).toEqual(['constructor', 'toString']);
  });

  it('stale keys, cycles, over-deep nesting, empty groups and scattered members all come out valid', () => {
    const l = ['a', 'x', 'b', 'c', 'd'].map((i) => mkLayer(i));
    const r = normalizeGroups(
      {
        v: 1,
        list: ['G', 'H', 'E', 'D1', 'D2', 'D3'].map((id) => ({ id, name: id })),
        parent: { a: 'G', b: 'G', gone: 'G', H: 'G', G: 'H', c: 'D3', D3: 'D2', D2: 'D1', D1: 'G' },
      },
      l,
      [],
      3,
    );
    expect(r.groups).toBeDefined();
    expect(validateGroups({ layers: r.layers, groups: r.groups } as Project, 3)).toBeNull();
    const again = normalizeGroups(r.groups, r.layers, [], 3);
    expect(again).toEqual({ layers: r.layers, groups: r.groups });
  });

  it('is idempotent and canonical (key order does not depend on how the file was written)', () => {
    const l = ['a', 'b', 'c', 'd'].map((i) => mkLayer(i));
    const messy = { parent: { c: 'G', G: 'H', b: 'G' }, list: [{ locked: false, visible: true, name: 'G', id: 'G' }, { name: 'H', id: 'H' }], v: 1 };
    const w: string[] = [];
    const once = normalizeGroups(messy, l, w, 2);
    expect(Object.keys(once.groups!)).toEqual(['v', 'list', 'parent']);
    expect(Object.keys(once.groups!.parent)).toEqual(['b', 'c', 'G']); // pieces in z order, then groups in list order
    expect(Object.keys(once.groups!.list[0])).toEqual(['id', 'name', 'visible', 'locked']);
    const twice = normalizeGroups(JSON.parse(JSON.stringify(once.groups)), once.layers, w, 2);
    expect(JSON.stringify(twice.groups)).toBe(JSON.stringify(once.groups));
    expect(twice.layers).toBe(once.layers);
  });

  it('a set that heals to nothing is no set at all, never an empty one', () => {
    const r = normalizeGroups({ v: 1, list: [{ id: 'E', name: 'E' }], parent: {} }, layers(), []);
    expect('groups' in r).toBe(false);
    const stale = normalizeGroups({ v: 1, list: [{ id: 'G', name: 'G' }], parent: { zz: 'G' } }, layers(), []);
    expect('groups' in stale).toBe(false);
  });

  it('repairs scattered members by the window rule and returns the repaired layers', () => {
    const l = ['a', 'x', 'b'].map((i) => mkLayer(i));
    const r = normalizeGroups({ v: 1, list: [{ id: 'G', name: 'G' }], parent: { a: 'G', b: 'G' } }, l, []);
    expect(ids(r)).toEqual(['a', 'b', 'x']);
    expect(r.groups!.parent).toEqual({ a: 'G', b: 'G' });
  });

  it('depth 9 at the first release limit: everything is hoisted into the outermost group', () => {
    const list = Array.from({ length: 9 }, (_, i) => ({ id: `D${i}`, name: `D${i}` }));
    const parent: Record<string, string> = { a: 'D8', b: 'D8' };
    for (let i = 8; i > 0; i--) parent[`D${i}`] = `D${i - 1}`;
    const r = normalizeGroups({ v: 1, list, parent }, [mkLayer('a'), mkLayer('b')], []);
    expect(r.groups!.list.map((g) => g.id)).toEqual(['D0']);
    expect(r.groups!.parent).toEqual({ a: 'D0', b: 'D0' });
  });
});

describe('structure sharing', () => {
  it('a repair that only reorders keeps the groups object and every layer object', () => {
    const p = card(['a', 'x', 'b'], ['G'], { a: 'G', b: 'G' });
    const h = healGroups(p);
    for (const l of h.layers) expect(p.layers.includes(l)).toBe(true);
  });

  it('a repair that only prunes keeps the layers array', () => {
    const p = card(['a', 'b'], ['G'], { a: 'G', b: 'G', gone: 'G' });
    const h = healGroups(p);
    expect(h.layers).toBe(p.layers);
    expect(h.groups!.list[0]).toBe(p.groups!.list[0]);
  });

  it('repairGroups on a bare record', () => {
    const set: GroupSet = { v: 1, list: [grp('G')], parent: { a: 'G' } };
    const r = repairGroups([mkLayer('a')], set);
    expect(r.groups).toBe(set);
    expect(r.gathered).toBe(false);
  });
});

describe('the loader and store seams: groupsDamaged, normalizeProjectGroups', () => {
  const good = () => mk(['a', ['G', 'b', 'c'], 'd']);

  it('groupsDamaged: false for a clean file, a missing value and a newer version; true when anything was lost', () => {
    const p = good();
    const wire = JSON.parse(JSON.stringify(p.groups)) as Record<string, unknown>;
    const out = normalizeGroups(wire, p.layers, []);
    expect(groupsDamaged(wire, out.groups, out.layers !== p.layers)).toBe(false);
    expect(groupsDamaged(undefined, undefined, false)).toBe(false);
    expect(groupsDamaged({ v: 2, list: [], parent: {} }, undefined, false)).toBe(false);
    // a dropped link, a dropped entry, a moved piece, a wrong shape, a value that throws
    expect(groupsDamaged({ ...wire, parent: { ...(wire.parent as object), ghost: 'G' } }, out.groups, false)).toBe(true);
    expect(groupsDamaged({ ...wire, list: [...(wire.list as unknown[]), { id: 'H' }] }, out.groups, false)).toBe(true);
    expect(groupsDamaged(wire, out.groups, true)).toBe(true);
    for (const bad of [null, 'x', 5, [], { v: 1 }, { v: 1, list: [], parent: 3 }, { list: [], parent: {} }]) expect(groupsDamaged(bad, undefined, false), JSON.stringify(bad)).toBe(true);
    const hostile = new Proxy({}, { get: () => { throw new Error('boom'); }, getPrototypeOf: () => { throw new Error('boom'); } });
    expect(groupsDamaged(hostile, undefined, false)).toBe(true);
  });

  it('normalizeProjectGroups: the same object when there are no groups or they are valid; repaired otherwise', () => {
    const p = good();
    expect(normalizeProjectGroups(p)).toBe(p);
    const plain = bare(['a', 'b'].map((i) => mkLayer(i)));
    expect(normalizeProjectGroups(plain)).toBe(plain);
    const w: string[] = [];
    const split = { ...p, layers: [p.layers[0], p.layers[1], p.layers[3], p.layers[2]] }; // G = b, c with d between
    const fixed = normalizeProjectGroups(split, w);
    expect(validateGroups(fixed)).toBeNull();
    expect(fixed.layers).toHaveLength(4);
    const junk = normalizeProjectGroups({ ...p, groups: 'x' } as unknown as Project);
    expect('groups' in junk).toBe(false);
    expect(junk.layers).toBe(p.layers);
    const stale = normalizeProjectGroups({ ...p, groups: { ...p.groups!, parent: { ...p.groups!.parent, ghost: 'G' } } });
    expect(validateGroups(stale)).toBeNull();
    expect(stale.groups!.parent).toEqual({ b: 'G', c: 'G' });
  });
});