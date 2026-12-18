/**
 * Undo and redo of grouping go through the real history codec (project/history/diff.ts): a grouped card must diff,
 * survive a trip through JSON, and apply back to a deep-equal card, in both directions.
 */
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../factory';
import { apply, decodeSide, deepEqualJson, diff, encodeHistorySides, validateStepNode } from '../../project/history/diff';
import type { HistoryEntryV2 } from '../../project/history/format';
import { mulberry32 } from '../../util/random';
import { newGroupId, validateGroups, type GroupedProject } from '../groups';
import { healGroups, normalizeGroups } from '../groupsHeal';
import {
  applyDeleteGroups,
  applyDuplicate,
  applyGroup,
  applyMoveRelative,
  applyRename,
  applyRestackWithinParent,
  applySetLocked,
  applySetVisible,
  applyUngroup,
  planDuplicate,
} from '../groupsOps';
import { ids, makeCloner, run } from './groupsKit';

/** A small real card: lettering, a shape, tape, a glue smear and another shape. */
function realCard(): GroupedProject {
  const p = createProject({ name: 'Family', styleId: 'zine' });
  p.id = 'p_group_hist';
  p.createdAt = 1_797_000_000_000;
  p.updatedAt = 1_797_000_000_000;
  const txt = createTextLayer(p, 'Merry Christmas');
  txt.id = 'l_txt';
  const star = createShapeLayer(p, 'star', '#e8b23a');
  star.id = 'l_star';
  const tape = createTapeLayer(p, 100, 200, 0.3);
  tape.id = 'l_tape';
  const glue = createGlueLayer(p);
  glue.id = 'l_glue';
  glue.strokes = [{ points: [[1, 2], [3, 4]], widthMm: 9 }];
  const heart = createShapeLayer(p, 'heart', '#b3202a');
  heart.id = 'l_heart';
  p.layers.push(txt, star, tape, glue, heart);
  return p as GroupedProject;
}

/** Hands the next state to the codec the way the history does and checks every way back. */
function roundTrip(prev: GroupedProject, next: GroupedProject, tag: string, depth = 1): void {
  const node = diff(prev, next);
  expect(validateStepNode(node), tag).toBeNull();
  const forward = apply(prev, node) as GroupedProject;
  expect(deepEqualJson(forward, next), `${tag} forward`).toBe(true);
  // as a file stores it
  const stored = JSON.parse(JSON.stringify(node)) as typeof node;
  expect(validateStepNode(stored), `${tag} stored`).toBeNull();
  expect(deepEqualJson(apply(prev, stored), next), `${tag} stored forward`).toBe(true);
  // undo: the diff the other way
  const back = diff(next, prev);
  expect(validateStepNode(back), `${tag} back`).toBeNull();
  const undone = apply(next, back) as GroupedProject;
  expect(deepEqualJson(undone, prev), `${tag} undo`).toBe(true);
  // whatever history restores is a card the groups accept
  expect(validateGroups(forward, depth), `${tag} valid`).toBeNull();
  expect(validateGroups(undone, depth), `${tag} valid undo`).toBeNull();
  expect(healGroups(forward, depth), `${tag} heal`).toBe(forward);
}

describe('history round trip of grouping (the real codec)', () => {
  it('group, rename, hide, lock, ungroup on a real card: each step diffs and applies back deep-equal', () => {
    const states: GroupedProject[] = [realCard()];
    const step = (label: string, fn: Parameters<typeof run>[1]): void => {
      const prev = states[states.length - 1];
      const out = run(prev, fn);
      expect(out.next, label).not.toBe(prev);
      roundTrip(prev, out.next, label);
      states.push(out.next);
    };
    step('group two', (d) => applyGroup(d, ['l_star', 'l_tape'], 'g_1'));
    expect(states[1].groups).toBeDefined();
    step('group two more', (d) => applyGroup(d, ['l_glue', 'l_heart'], 'g_2'));
    step('rename', (d) => applyRename(d, 'g_2', 'Hearts'));
    step('hide', (d) => applySetVisible(d, ['g_1'], false));
    step('lock', (d) => applySetLocked(d, ['g_2'], true));
    step('restack a group', (d) => applyRestackWithinParent(d, ['g_1'], 'top'));
    step('move out', (d) => applyMoveRelative(d, ['l_star'], 'l_txt', 'below'));
    step('ungroup', (d) => applyUngroup(d, ['g_2']));
    step('ungroup the last', (d) => applyUngroup(d, ['g_1']));
    expect(states[states.length - 1].groups).toBeUndefined(); // the key is gone, not an empty set
    step('duplicate', (d) => applyDuplicate(d, planDuplicate(states[states.length - 1], ['l_txt'], makeCloner('dup')) as never));
  });

  it('a card with groups, then without (the key is added and removed), both ways', () => {
    const flat = realCard();
    const grouped = run(flat, (d) => applyGroup(d, ['l_tape', 'l_glue'], 'g_1')).next;
    roundTrip(flat, grouped, 'add');
    roundTrip(grouped, flat, 'remove');
    const deleted = run(grouped, (d) => applyDeleteGroups(d, ['g_1'])).next;
    expect(ids(deleted)).toEqual(['l_txt', 'l_star', 'l_heart']);
    roundTrip(grouped, deleted, 'delete the group');
  });

  it('a flag toggle is a small step, not a copy of the groups', () => {
    let p = realCard();
    p = run(p, (d) => applyGroup(d, ['l_txt', 'l_star'], 'g_1')).next;
    p = run(p, (d) => applyGroup(d, ['l_tape', 'l_glue'], 'g_2')).next;
    const hidden = run(p, (d) => applySetVisible(d, ['g_2'], false)).next;
    const node = diff(p, hidden);
    expect(JSON.stringify(node).length).toBeLessThan(200);
    expect(JSON.stringify(node)).toContain('g_2');
    expect(JSON.stringify(node)).not.toContain('g_1');
    // and the rest of the card is shared, not rebuilt
    const again = apply(p, node) as GroupedProject;
    expect(again.layers).toBe(p.layers);
    expect(again.groups!.parent).toBe(p.groups!.parent);
    expect(again.groups!.list[0]).toBe(p.groups!.list[0]);
  });

  it('an encoded history of grouping edits decodes to the very same states, newest first', () => {
    const states: GroupedProject[] = [realCard()];
    const edits: Parameters<typeof run>[1][] = [
      (d) => applyGroup(d, ['l_star', 'l_tape'], 'g_1'),
      (d) => applyGroup(d, ['l_glue', 'l_heart'], 'g_2'),
      (d) => applyMoveRelative(d, ['g_1'], 'g_2', 'above'),
      (d) => applySetVisible(d, ['g_1'], false),
      (d) => applyRename(d, 'g_2', 'Pair'),
      (d) => applyUngroup(d, ['g_1']),
      (d) => applyUngroup(d, ['g_2']),
    ];
    for (const e of edits) states.push(run(states[states.length - 1], e).next);
    const base = states[states.length - 1];
    const past: HistoryEntryV2<GroupedProject>[] = states.slice(0, -1).map((project, i) => ({ id: `h_${i}`, label: `Step ${i}`, at: 1000 + i, project }));
    const enc = encodeHistorySides(base, past, []);
    expect(enc.stopped).toEqual({ undo: null, redo: null });
    const stored = JSON.parse(JSON.stringify(enc.undo)) as typeof enc.undo;
    const dec = decodeSide(base, stored);
    expect(dec.problem).toBeNull();
    expect(dec.states).toHaveLength(past.length);
    dec.states.forEach((s, k) => expect(deepEqualJson(s, states[states.length - 2 - k]), `state ${k}`).toBe(true));
    // and the redo side the same way
    const redo: HistoryEntryV2<GroupedProject>[] = states.slice(1).map((project, i) => ({ id: `f_${i}`, label: `Redo ${i}`, at: 5000 + i, project }));
    const encRedo = encodeHistorySides(states[0], [], redo);
    expect(encRedo.stopped.redo).toBeNull();
    const decRedo = decodeSide(states[0], JSON.parse(JSON.stringify(encRedo.redo)) as typeof encRedo.redo);
    expect(decRedo.problem).toBeNull();
    decRedo.states.forEach((s, k) => expect(deepEqualJson(s, states[k + 1]), `redo ${k}`).toBe(true));
  });

  it('random sessions (300 x 16 steps, depth 3): every step round-trips through the codec', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = mulberry32(seed * 977);
      const int = (n: number): number => Math.floor(rnd() * n);
      const cloner = makeCloner(`h${seed}_`);
      let p = realCard();
      for (let i = 0; i < 16; i++) {
        const layerIds = ids(p);
        const gIds = p.groups?.list.map((g) => g.id) ?? [];
        const all = [...layerIds, ...gIds];
        const pick = (a: string[]): string => a[int(a.length)];
        const prev = p;
        let next = prev;
        switch (int(9)) {
          case 0:
          case 1:
            next = run(prev, (d) => applyGroup(d, [pick(layerIds), pick(layerIds), pick(layerIds)], newGroupId(prev), 3)).next;
            break;
          case 2:
            next = run(prev, (d) => applyUngroup(d, gIds.length ? [pick(gIds)] : [])).next;
            break;
          case 3:
          case 4:
            next = run(prev, (d) => applyMoveRelative(d, [pick(all)], int(6) ? pick(all) : null, (['above', 'below', 'into'] as const)[int(3)], 3)).next;
            break;
          case 5:
            next = run(prev, (d) => applyRestackWithinParent(d, [pick(all)], int(2) ? 1 : 'top')).next;
            break;
          case 6:
            next = run(prev, (d) => (int(2) ? applySetVisible(d, gIds.length ? [pick(gIds)] : [], rnd() < 0.5) : applySetLocked(d, gIds.length ? [pick(gIds)] : [], rnd() < 0.5))).next;
            break;
          case 7: {
            const plan = planDuplicate(prev, [pick(all)], cloner);
            if (plan.ok) next = run(prev, (d) => applyDuplicate(d, plan)).next;
            break;
          }
          default:
            if (layerIds.length > 4) next = run(prev, (d) => applyDeleteGroups(d, [pick(all)])).next;
        }
        if (next !== prev) roundTrip(prev, next, `seed ${seed} step ${i}`, 3);
        p = next;
      }
    }
  }, 120_000);

  it('a load of hostile groups gives a card the codec can store (no "__proto__" key survives)', () => {
    const hostile = { v: 1, list: [{ id: 'G', name: 'g' }, { id: '__proto__', name: 'bad' }], parent: {} as Record<string, unknown> };
    Object.defineProperty(hostile.parent, '__proto__', { value: 'G', enumerable: true, configurable: true, writable: true });
    hostile.parent.l_star = 'G';
    hostile.parent.l_tape = 'G';
    const base = realCard();
    const loaded = normalizeGroups(hostile, base.layers, []);
    const card: GroupedProject = { ...base, layers: loaded.layers };
    if (loaded.groups) card.groups = loaded.groups;
    expect(Object.keys(card.groups!.parent)).toEqual(['l_star', 'l_tape']);
    const edited = produce(card, (d) => void (d.updatedAt += 1));
    expect(() => diff(base, card)).not.toThrow();
    roundTrip(card, edited, 'edit after load');
  });
});
