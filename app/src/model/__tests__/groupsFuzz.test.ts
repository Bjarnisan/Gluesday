/**
 * Seeded random runs over the group model. Every run is reproducible from its seed (the seed is in every failure message),
 * and nothing here uses Math.random: the operations never mint random ids, and the runs draw from mulberry32.
 */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../util/random';
import { groupIndex, newGroupId, validateGroups, type Group, type GroupSet } from '../groups';
import { healAfterProduce, healGroups, normalizeGroups, repairGroups } from '../groupsHeal';
import {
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
  planDuplicate,
  planPaste,
  type MoveWhere,
  type RestackHow,
} from '../groupsOps';
import type { Layer, Project } from '../types';
import { bare, ids, makeCloner, membersOf, mk, mkLayer, run } from './groupsKit';

// ---------------------------------------------------------------------------
// The driver
// ---------------------------------------------------------------------------

const RUNS = 3000;
const STEPS = 40;

type OpName = 'group' | 'ungroup' | 'move' | 'restack' | 'delete' | 'duplicate' | 'paste' | 'rename' | 'visible' | 'locked' | 'flip';

const WEIGHTS: [OpName, number][] = [
  ['group', 18],
  ['ungroup', 8],
  ['move', 18],
  ['restack', 10],
  ['delete', 6],
  ['duplicate', 8],
  ['paste', 6],
  ['rename', 3],
  ['visible', 5],
  ['locked', 5],
  ['flip', 4],
];
const TOTAL_WEIGHT = WEIGHTS.reduce((s, [, w]) => s + w, 0);

interface Stats {
  ok: Record<string, number>;
  refused: Record<string, number>;
  /** The most group levels any card reached (a flat group is 1). */
  nest: number;
  /** Steps after which the card had at least one group. */
  grouped: number;
  steps: number;
}
const newStats = (): Stats => ({ ok: {}, refused: {}, nest: 0, grouped: 0, steps: 0 });
const bump = (o: Record<string, number>, k: string): void => void (o[k] = (o[k] ?? 0) + 1);

function fail(seed: number, step: number, op: string, why: string, p: Project): never {
  throw new Error(`seed ${seed} step ${step} (${op}): ${why}\nlayers: ${ids(p).join(' ')}\ngroups: ${JSON.stringify(p.groups)}`);
}

/** The groups of the card asked about last, by id: every piece of a card asks. (A list is never changed, a change is a new one.) */
let last: { list: unknown; byId: Map<string, NonNullable<Project['groups']>['list'][number]> } = { list: null, byId: new Map() };
/** What the card says about a piece, read without the memoised index (a cross-check of it). */
function effective(p: Project, l: Layer, key: 'visible' | 'locked'): boolean {
  const par = p.groups?.parent ?? {};
  const list = p.groups?.list ?? [];
  if (list !== last.list) last = { list, byId: new Map(list.map((g) => [g.id, g] as const)) };
  const { byId } = last;
  let on = key === 'visible' ? l.visible : !l.locked; // "on" = shown / free to edit
  for (let g = par[l.id], n = 0; g !== undefined && n < 40; g = par[g], n++) {
    const grp = byId.get(g)!;
    if (key === 'visible' ? !grp.visible : grp.locked) on = false;
  }
  return key === 'visible' ? on : !on;
}

/** Every operation result: valid, a fixpoint of the heal, and the index agrees with the raw record. */
function checkCard(seed: number, step: number, op: string, prev: Project, next: Project, depth: number, stats: Stats): void {
  const bad = validateGroups(next, depth);
  if (bad !== null) fail(seed, step, op, `validateGroups: ${bad}`, next);
  if (healGroups(next, depth) !== next) fail(seed, step, op, 'the heal changed an operation result', next);
  if (healAfterProduce(prev, next, depth) !== next) fail(seed, step, op, 'healAfterProduce changed an operation result', next);
  const gi = groupIndex(next);
  for (const l of next.layers) {
    if (gi.visible(l) !== effective(next, l, 'visible')) fail(seed, step, op, `index.visible differs for ${l.id}`, next);
    if (gi.locked(l) !== effective(next, l, 'locked')) fail(seed, step, op, `index.locked differs for ${l.id}`, next);
  }
  stats.steps++;
  if (next.groups) {
    stats.grouped++;
    for (const g of next.groups.list) stats.nest = Math.max(stats.nest, gi.depthOf(g.id) + 1);
  }
}

/** Layer objects: moved or kept, never copied, unless the operation is allowed to bake a flag (then only visible / locked differ). */
function checkObjects(seed: number, step: number, op: string, prev: Project, next: Project, mayBake: boolean): void {
  if (next.layers.length !== prev.layers.length) fail(seed, step, op, 'the piece count changed', next);
  const before = new Map(prev.layers.map((l) => [l.id, l] as const));
  for (const l of next.layers) {
    const was = before.get(l.id);
    if (!was) fail(seed, step, op, `${l.id} appeared`, next);
    if (l === was) continue;
    if (!mayBake) fail(seed, step, op, `${l.id} was copied`, next);
    if (JSON.stringify({ ...l, visible: was.visible, locked: was.locked }) !== JSON.stringify(was)) fail(seed, step, op, `${l.id} changed beyond visible/locked`, next);
  }
}

/** Survivors keep their relative order and their objects (delete). */
function checkSurvivors(seed: number, step: number, op: string, prev: Project, next: Project): void {
  const was = new Map(prev.layers.map((l) => [l.id, l] as const));
  let at = -1;
  for (const l of next.layers) {
    if (was.get(l.id) !== l) fail(seed, step, op, `${l.id} is not the original object`, next);
    const i = prev.layers.indexOf(l);
    if (i < at) fail(seed, step, op, 'survivors changed order', next);
    at = i;
  }
}

/** One seeded run of STEPS random operations. */
function fuzzRun(seed: number, depth: number, stats: Stats, steps = STEPS): void {
  const rnd = mulberry32(seed);
  const int = (n: number): number => Math.floor(rnd() * n);
  const pick = <T>(a: readonly T[]): T => a[int(a.length)];
  const some = (a: readonly string[], lo: number, hi: number): string[] => {
    if (!a.length) return [];
    const want = lo + int(hi - lo + 1);
    const out = new Set<string>();
    for (let i = 0; i < want * 3 && out.size < want; i++) out.add(pick(a));
    return [...out];
  };
  const cloner = makeCloner(`c${seed}_`);

  let p: Project = mk(Array.from({ length: 5 + int(8) }, (_, i) => `p${i}`));
  for (let step = 0; step < steps; step++) {
    const layerIds = ids(p);
    const groupIds = p.groups?.list.map((g) => g.id) ?? [];
    const everything = [...layerIds, ...groupIds];
    let r = rnd() * TOTAL_WEIGHT;
    let op: OpName = 'group';
    for (const [name, w] of WEIGHTS) {
      r -= w;
      if (r <= 0) {
        op = name;
        break;
      }
    }
    if (layerIds.length > 28 && (op === 'duplicate' || op === 'paste' || op === 'group')) op = 'delete';
    if (layerIds.length < 4 && op === 'delete') op = 'duplicate';

    const prev = p;
    let next: Project = prev;
    let accepted = true;
    switch (op) {
      case 'group': {
        let pieces = some(layerIds, 2, 4);
        if (groupIds.length && rnd() < 0.4) pieces = [...new Set([...membersOf(prev, pick(groupIds)), ...some(layerIds, 0, 2)])]; // a whole group among them
        if (rnd() < 0.05) pieces.push('ghost');
        const out = run(prev, (d) => applyGroup(d, pieces, newGroupId(prev), depth));
        next = out.next;
        accepted = out.result.ok;
        if (accepted) checkObjects(seed, step, op, prev, next, false);
        break;
      }
      case 'ungroup': {
        const pick1 = rnd() < 0.9 ? some(groupIds, 1, 2) : some(layerIds, 1, 1);
        const out = run(prev, (d) => applyUngroup(d, pick1));
        next = out.next;
        accepted = out.result.ok;
        if (accepted) {
          checkObjects(seed, step, op, prev, next, true);
          // dissolving a group never makes anything appear or become movable
          const gi0 = groupIndex(prev);
          const gi1 = groupIndex(next);
          const was = new Map(prev.layers.map((l) => [l.id, l] as const));
          for (const l of next.layers) {
            const w = was.get(l.id)!;
            if (gi0.visible(w) !== gi1.visible(l)) fail(seed, step, op, `${l.id} changed visibility`, next);
            if (gi0.locked(w) !== gi1.locked(l)) fail(seed, step, op, `${l.id} changed locking`, next);
          }
          if (next.layers.some((l, i) => ids(prev)[i] !== l.id)) fail(seed, step, op, 'ungroup reordered the pieces', next);
        }
        break;
      }
      case 'move': {
        const nodes = some(everything, 1, 3);
        const target = rnd() < 0.15 ? null : pick(everything);
        const where = pick<MoveWhere>(['above', 'below', 'into']);
        const out = run(prev, (d) => applyMoveRelative(d, nodes, target, where, depth));
        next = out.next;
        accepted = out.result.ok;
        if (accepted) checkObjects(seed, step, op, prev, next, true);
        break;
      }
      case 'restack': {
        const nodes = some(everything, 1, 3);
        const how = pick<RestackHow>([1, -1, 'top', 'bottom']);
        const out = run(prev, (d) => applyRestackWithinParent(d, nodes, how));
        next = out.next;
        checkObjects(seed, step, op, prev, next, false);
        if (next.groups !== prev.groups) fail(seed, step, op, 'restack replaced the groups', next);
        break;
      }
      case 'delete': {
        const out = run(prev, (d) => applyDeleteGroups(d, some(everything, 1, 2)));
        next = out.next;
        const removed = new Set(out.result.removed);
        if (next.layers.length !== prev.layers.length - removed.size) fail(seed, step, op, 'removed count does not match', next);
        checkSurvivors(seed, step, op, prev, next);
        break;
      }
      case 'duplicate': {
        const plan = planDuplicate(prev, some(everything, 1, 3), cloner);
        if (!plan.ok) {
          accepted = false;
          break;
        }
        const out = run(prev, (d) => applyDuplicate(d, plan));
        next = out.next;
        accepted = out.result.ok;
        if (accepted) checkGrew(seed, step, op, prev, next, plan.layers.length);
        break;
      }
      case 'paste': {
        const plan = planPaste(prev, clipboardFor(prev, some(everything, 1, 4)), cloner, depth);
        if (!plan.ok) {
          accepted = false;
          break;
        }
        const out = run(prev, (d) => applyPaste(d, plan));
        next = out.next;
        accepted = out.result.ok;
        if (accepted) {
          checkGrew(seed, step, op, prev, next, plan.layers.length);
          const tail = next.layers.slice(prev.layers.length).map((l) => l.id);
          if (tail.join() !== plan.layers.map((x) => x.layer.id).join()) fail(seed, step, op, 'the pasted block is not on top', next);
        }
        break;
      }
      case 'rename': {
        const out = run(prev, (d) => applyRename(d, pick(groupIds.length ? groupIds : ['ghost']), pick(['', '  x  ', 'Sleigh', 'y'.repeat(120)])));
        next = out.next;
        accepted = out.result.ok;
        if (next.layers !== prev.layers) fail(seed, step, op, 'rename touched the layers', next);
        break;
      }
      case 'visible':
      case 'locked': {
        const on = rnd() < 0.5;
        const target = some(groupIds, 1, 2);
        const out = run(prev, (d) => (op === 'visible' ? applySetVisible(d, target, on) : applySetLocked(d, target, on)));
        next = out.next;
        if (next.layers !== prev.layers) fail(seed, step, op, 'a flag change touched the layers', next);
        break;
      }
      case 'flip': {
        const out = run(prev, (d) => applyFlip(d, some(everything, 1, 3), 750));
        next = out.next;
        if (next.groups !== prev.groups) fail(seed, step, op, 'flip touched the groups', next);
        if (ids(next).join() !== ids(prev).join()) fail(seed, step, op, 'flip reordered the pieces', next);
        break;
      }
    }
    if (op === 'group' || op === 'ungroup' || op === 'move') {
      if (!accepted && next !== prev) fail(seed, step, op, 'a refused operation changed the card', next);
    }
    bump(accepted ? stats.ok : stats.refused, op);
    checkCard(seed, step, op, prev, next, depth, stats);
    p = next;
  }
}

/** Duplicate / paste: every original is still there, untouched and in order; the clones are new. */
function checkGrew(seed: number, step: number, op: string, prev: Project, next: Project, clones: number): void {
  if (next.layers.length !== prev.layers.length + clones) fail(seed, step, op, 'wrong number of new pieces', next);
  const kept = next.layers.filter((l) => prev.layers.includes(l));
  if (kept.length !== prev.layers.length) fail(seed, step, op, 'an original was replaced', next);
  let at = -1;
  for (const l of kept) {
    const i = prev.layers.indexOf(l);
    if (i < at) fail(seed, step, op, 'the originals changed order', next);
    at = i;
  }
}

// ---------------------------------------------------------------------------
// GRP-06
// ---------------------------------------------------------------------------

describe('GRP-06 random sessions: the invariants hold after every step', () => {
  for (const depth of [1, 3]) {
    it(`${RUNS} runs x ${STEPS} steps at depth ${depth}: valid, a fixpoint of the heal, and the index agrees`, () => {
      const stats = newStats();
      for (let seed = 1; seed <= RUNS; seed++) fuzzRun(seed * 7919 + depth, depth, stats);
      expect(stats.steps).toBe(RUNS * STEPS);

      // the runs are not vacuous: every operation was accepted and refused a good number of times, with groups on the card
      for (const [op] of WEIGHTS) {
        expect(stats.ok[op] ?? 0, `${op} accepted`).toBeGreaterThan(150);
      }
      expect(stats.grouped).toBeGreaterThan(stats.steps * 0.5);
      expect(stats.nest).toBe(depth);
      for (const op of ['group', 'move'] as const) expect(stats.refused[op] ?? 0, `${op} refused`).toBeGreaterThan(50);
    }, 600_000);
  }

  it('is reproducible: the same seed gives the same card', () => {
    const final = (seed: number): string => {
      const rnd = mulberry32(seed);
      let p: Project = mk(['a', 'b', 'c', 'd', 'e', 'f']);
      for (let i = 0; i < 25; i++) {
        const some = p.layers.map((l) => l.id).filter(() => rnd() < 0.4);
        p = run(p, (d) => (rnd() < 0.5 ? applyGroup(d, some, newGroupId(p), 3) : applyMoveRelative(d, some, null, 'above', 3))).next;
      }
      return JSON.stringify(p);
    };
    expect(final(42)).toBe(final(42));
    expect(final(42)).not.toBe(final(43));
  });
});

// ---------------------------------------------------------------------------
// GRP-07 heal fuzz: random damage
// ---------------------------------------------------------------------------

/** A grouped card made by a few valid operations. */
function randomValidCard(rnd: () => number, depth: number): Project {
  const int = (n: number): number => Math.floor(rnd() * n);
  let p: Project = mk(Array.from({ length: 6 + int(6) }, (_, i) => `q${i}`));
  for (let i = 0; i < 14; i++) {
    const layerIds = ids(p);
    const gIds = p.groups?.list.map((g) => g.id) ?? [];
    const all = [...layerIds, ...gIds];
    const pick = (a: string[]): string => a[int(a.length)];
    const k = int(4);
    if (k <= 1) {
      const pieces = [pick(layerIds), pick(layerIds), pick(layerIds)];
      p = run(p, (d) => applyGroup(d, pieces, newGroupId(p), depth)).next;
    } else if (k === 2) p = run(p, (d) => applyMoveRelative(d, [pick(all)], rnd() < 0.2 ? null : pick(all), (['above', 'below', 'into'] as const)[int(3)], depth)).next;
    else p = run(p, (d) => applyRestackWithinParent(d, [pick(all)], int(2) ? 1 : -1)).next;
  }
  return p;
}

/** A random wound to the layers / groups, the kind a hand-edited file or a careless writer could leave. */
function damage(rnd: () => number, p: Project): Project {
  const int = (n: number): number => Math.floor(rnd() * n);
  let layers = p.layers.slice();
  const list: Group[] = (p.groups?.list ?? []).map((g) => ({ ...g }));
  const parent: Record<string, string> = { ...(p.groups?.parent ?? {}) };
  const names = (): string[] => [...layers.map((l) => l.id), ...list.map((g) => g.id), 'ghost', 'zzz'];
  const hits = 1 + int(4);
  for (let h = 0; h < hits; h++) {
    switch (int(11)) {
      case 0: // move one piece somewhere else
        if (layers.length > 1) {
          const [x] = layers.splice(int(layers.length), 1);
          layers.splice(int(layers.length + 1), 0, x);
        }
        break;
      case 1: // shuffle everything
        layers = layers.map((l) => [rnd(), l] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
        break;
      case 2: // remove a piece, leaving its key behind
        if (layers.length > 2) layers.splice(int(layers.length), 1);
        break;
      case 3: // a key for something that is not there
        parent[`stale${int(5)}`] = list.length ? list[int(list.length)].id : 'ghost';
        break;
      case 4: // any link to any group, which can make cycles, scatter members and nest too deep
        if (list.length) parent[names()[int(names().length)]] = list[int(list.length)].id;
        break;
      case 5: // an empty group
        list.push({ id: `empty${int(3)}`, name: 'Empty', visible: true, locked: false });
        break;
      case 6: // a repeated group
        if (list.length) list.push({ ...list[int(list.length)], name: 'again' });
        break;
      case 7: // a group missing from the list
        if (list.length) list.splice(int(list.length), 1);
        break;
      case 8: // a link to a piece
        if (layers.length) parent[names()[int(names().length)]] = layers[int(layers.length)].id;
        break;
      case 9: // a group with a piece's id
        if (layers.length) list.push({ id: layers[int(layers.length)].id, name: 'clash', visible: true, locked: false });
        break;
      case 10: // a link taken away
        {
          const keys = Object.keys(parent);
          if (keys.length) delete parent[keys[int(keys.length)]];
        }
        break;
    }
  }
  const set: GroupSet = { v: 1, list, parent };
  return bare(layers, set);
}

describe('GRP-07 the heal after random damage', () => {
  for (const depth of [1, 2, 3]) {
    it(`depth ${depth}: always valid, idempotent, no gather, no copied pieces, no invented groups`, () => {
      let wounded = 0;
      for (let seed = 1; seed <= 4000; seed++) {
        const rnd = mulberry32(seed * 31 + depth);
        const card = damage(rnd, randomValidCard(rnd, depth));
        const h = healGroups(card, depth);
        const tag = `seed ${seed}`;
        expect(validateGroups(h, depth), tag).toBeNull();
        expect(healGroups(h, depth), tag).toBe(h);
        expect(healAfterProduce(card, h, depth), tag).toBe(h);
        const r = repairGroups(card.layers, card.groups, depth);
        expect(r.gathered, tag).toBe(false);
        if (h !== card) wounded++;

        // the pieces are the same objects, none lost or made
        expect(h.layers.length, tag).toBe(card.layers.length);
        for (const l of h.layers) expect(card.layers.includes(l), tag).toBe(true);
        // a repair that keeps every piece's slot also keeps the array
        if (validateGroups(card, depth) === null) expect(h, tag).toBe(card);
        // only groups the card already had (the first of a repeated id), unchanged
        const before = new Map<string, Group>();
        for (const g of card.groups?.list ?? []) if (!before.has(g.id)) before.set(g.id, g);
        for (const g of h.groups?.list ?? []) {
          const was = before.get(g.id);
          expect(was, `${tag} invented ${g.id}`).toBeDefined();
          expect([g.name, g.visible, g.locked], tag).toEqual([was!.name, was!.visible, was!.locked]);
        }
        // the pieces of a group that holds no group keep their relative order (a nested group's pieces may move to meet each other)
        const holders = new Set(Object.values(h.groups?.parent ?? {}));
        for (const g of h.groups?.list ?? []) {
          if (holders.has(g.id)) continue;
          const members = new Set(membersOf(h, g.id));
          const was = card.layers.map((l) => l.id).filter((id) => members.has(id));
          expect(membersOf(h, g.id), `${tag} order in ${g.id}`).toEqual(was);
        }
      }
      expect(wounded).toBeGreaterThan(1500); // most random wounds really needed a repair
    }, 120_000);
  }
});

// ---------------------------------------------------------------------------
// GRP-08 normalizeGroups: garbage
// ---------------------------------------------------------------------------

const HOSTILE = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', '', ' ', 'G', 'H', 'K', 'a', 'b', 'c', 'd', 'ghost', 'x'.repeat(200)];

function hostileObject(entries: [string, unknown][]): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of entries) Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true }); // a real own "__proto__"
  return o;
}

function garbage(rnd: () => number, level = 0): unknown {
  const int = (n: number): number => Math.floor(rnd() * n);
  const pick = <T>(a: readonly T[]): T => a[int(a.length)];
  switch (level > 3 ? int(6) : int(12)) {
    case 0:
      return null;
    case 1:
      return int(200) - 50;
    case 2:
      return rnd() < 0.5;
    case 3:
      return pick(HOSTILE);
    case 4:
      return pick([NaN, Infinity, -Infinity, 1e308, -0, undefined]);
    case 5:
      return pick(['x', 1, true, null]);
    case 6:
      return Array.from({ length: int(5) }, () => garbage(rnd, level + 1));
    case 7:
      return hostileObject(Array.from({ length: int(5) }, () => [pick(HOSTILE), garbage(rnd, level + 1)]));
    case 8:
      return { id: pick(HOSTILE), name: garbage(rnd, level + 1), visible: garbage(rnd, level + 1), locked: garbage(rnd, level + 1) };
    default:
      return { v: pick([1, 1, 1, 2, 3, '1', 0, null]), list: garbage(rnd, level + 1), parent: garbage(rnd, level + 1) };
  }
}

/** Plausible: ordinary ids and links, but nothing says they fit the pieces (stale keys, cycles, scattered members, too deep). */
function plausible(rnd: () => number): unknown {
  const int = (n: number): number => Math.floor(rnd() * n);
  const gids = ['G', 'H', 'K'].slice(0, 1 + int(3));
  const list = gids.map((id) => ({ id, name: rnd() < 0.5 ? `Name ${id}` : '', visible: rnd() < 0.8, locked: rnd() < 0.2 }));
  const parent: Record<string, string> = {};
  for (const piece of ['a', 'b', 'c', 'd']) if (rnd() < 0.7) parent[piece] = gids[int(gids.length)];
  for (const g of gids) if (rnd() < 0.4) parent[g] = gids[int(gids.length)];
  return { v: 1, list, parent };
}

/** Near-valid: the right shape with hostile and wrong contents. */
function nearValid(rnd: () => number): unknown {
  const int = (n: number): number => Math.floor(rnd() * n);
  const pick = <T>(a: readonly T[]): T => a[int(a.length)];
  const entryOf = (): unknown =>
    rnd() < 0.85
      ? hostileObject([
          ['id', pick(HOSTILE)],
          ['name', rnd() < 0.7 ? pick(['Pair', ' padded ', '', 'n'.repeat(300), 7]) : undefined],
          ['visible', rnd() < 0.8 ? pick([true, false, 0, 1, 'no']) : undefined],
          ['locked', rnd() < 0.8 ? pick([true, false, null]) : undefined],
          ...(rnd() < 0.2 ? ([['__proto__', { polluted: 1 }]] as [string, unknown][]) : []),
        ])
      : garbage(rnd, 2);
  const list = Array.from({ length: int(6) }, entryOf);
  const parent = hostileObject(Array.from({ length: int(10) }, () => [pick(HOSTILE), rnd() < 0.9 ? pick(HOSTILE) : garbage(rnd, 2)]));
  return { v: rnd() < 0.9 ? 1 : pick([2, 'x', 1.5, null, 0]), list: rnd() < 0.95 ? list : garbage(rnd, 2), parent: rnd() < 0.95 ? parent : garbage(rnd, 2) };
}

describe('GRP-08 normalizeGroups on garbage', () => {
  const layerSets = (): Layer[][] => [
    ['a', 'b', 'c', 'd'].map((i) => mkLayer(i)),
    ['constructor', 'toString', 'a', 'b', 'prototype'].map((i) => mkLayer(i)),
    [],
    ['a'].map((i) => mkLayer(i)),
  ];

  it('never throws, never pollutes Object.prototype, always valid, always idempotent (6000 inputs, depth 1 and 3)', () => {
    const protoKeys = Object.getOwnPropertyNames(Object.prototype).sort().join();
    let kept = 0;
    let warned = 0;
    for (let seed = 1; seed <= 6000; seed++) {
      const rnd = mulberry32(seed * 17);
      const raw = seed % 3 === 0 ? garbage(rnd) : seed % 3 === 1 ? nearValid(rnd) : plausible(rnd);
      const depth = seed % 2 ? 1 : 3;
      const layers = layerSets()[seed % 4];
      const warnings: string[] = [];
      let out: { layers: Layer[]; groups?: GroupSet };
      try {
        out = normalizeGroups(raw, layers, warnings, depth);
      } catch (e) {
        throw new Error(`seed ${seed}: normalizeGroups threw ${String(e)} for ${safeShow(raw)}`);
      }
      const tag = `seed ${seed}`;
      expect(({} as Record<string, unknown>).polluted, tag).toBeUndefined();
      expect(Object.getOwnPropertyNames(Object.prototype).sort().join(), tag).toBe(protoKeys);
      expect(out.layers.length, tag).toBe(layers.length);
      for (const l of out.layers) expect(layers.includes(l), tag).toBe(true);
      for (const w of warnings) expect(typeof w, tag).toBe('string');
      if (warnings.length) warned++;

      expect(validateGroups({ layers: out.layers, groups: out.groups }, depth), tag).toBeNull();
      if (out.groups) {
        kept++;
        expect(Object.keys(out), tag).toContain('groups');
        expect(out.groups.list.length, tag).toBeGreaterThan(0);
        expect(Object.getPrototypeOf(out.groups.parent), tag).toBe(Object.prototype);
        expect(Object.keys(out.groups.parent).includes('__proto__'), tag).toBe(false);
      } else {
        expect('groups' in out, tag).toBe(false);
      }

      // loading what a save of the result would write gives the very same thing
      const saved: unknown = out.groups ? JSON.parse(JSON.stringify(out.groups)) : undefined;
      const again = normalizeGroups(saved, out.layers, [], depth);
      expect(again.layers, tag).toBe(out.layers);
      expect(JSON.stringify(again.groups), tag).toBe(JSON.stringify(out.groups));
    }
    expect(kept).toBeGreaterThan(300); // some of the garbage really did hold a usable group
    expect(warned).toBeGreaterThan(0); // and newer files were noticed
  }, 120_000);

  it('a valid session saved and loaded is untouched (every state of random runs, depth 3)', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = mulberry32(seed * 101);
      const card = randomValidCard(rnd, 3);
      const wire: unknown = card.groups ? JSON.parse(JSON.stringify(card.groups)) : undefined;
      const warnings: string[] = [];
      const out = normalizeGroups(wire, card.layers, warnings, 3);
      expect(out.layers, `seed ${seed}`).toBe(card.layers);
      expect(out.groups, `seed ${seed}`).toEqual(card.groups); // (loading writes the keys in a fixed order, so compare the values)
      expect(warnings).toEqual([]);
    }
  });

  it('the same garbage at the first release limit is no deeper than one level', () => {
    for (let seed = 1; seed <= 800; seed++) {
      const rnd = mulberry32(seed * 23);
      const out = normalizeGroups(nearValid(rnd), layerSets()[seed % 4], [], 1);
      const gi = groupIndex({ groups: out.groups });
      for (const g of out.groups?.list ?? []) expect(gi.depthOf(g.id), `seed ${seed}`).toBe(0);
    }
  });
});

function safeShow(v: unknown): string {
  try {
    return JSON.stringify(v)?.slice(0, 300) ?? String(v);
  } catch {
    return '[unprintable]';
  }
}

describe('the fuzz uses a deterministic id source', () => {
  it('no operation draws on the seeded random source the rest of the app uses', async () => {
    const { setSeededRandom, newId } = await import('../../util/random');
    setSeededRandom(12345);
    const a = newId('x');
    setSeededRandom(12345);
    fuzzRun(99, 3, newStats(), 25);
    const b = newId('x');
    setSeededRandom(null);
    expect(b).toBe(a);
  });
});
