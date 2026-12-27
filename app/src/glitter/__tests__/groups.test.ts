/**
 * A glitter layer inside a group (docs/GLITTER.md 1.3, known limitation Q9): it hides, shows and locks with the group, but
 * every group move, turn, flip and stretch skips it, and no group invariant breaks.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});

import { groupIndex, piecesOf, validateGroups } from '../../model/groups';
import { applyDuplicate, applyFlip, applyGroup, applyUngroup, planDuplicate } from '../../model/groupsOps';
import { bare, mk, mkLayer, run } from '../../model/__tests__/groupsKit';
import type { GlitterLayer, Layer, Project } from '../../model/types';
import { createProject } from '../../model/factory';
import { createGlitterLayer } from '../model';
import { frameMemberIds, handlesLocked, isTransformable, transformPlan } from '../../ui/viewport/groupCanvas';
import { compositionLine } from '../../ui/panels/groupCardText';
import { endCoalesce, useStore } from '../../state/store';
import { turnPicked } from '../../state/groupTurn';
import { cloneLayer, nudgeSelection } from '../../ui/panels/layerOps';

const glitter = (id: string, over: Partial<GlitterLayer> = {}): GlitterLayer => ({ ...createGlitterLayer(createProject()), id, name: id, ...over });

/** star, [G: a, glit, b], moon: a glitter layer between two paper pieces of one group. */
function card(): Project {
  const g = glitter('glit');
  return mk(['star', ['G', 'a', 'glit', 'b'], 'moon'], { objects: { glit: g as Layer }, layers: { a: { transform: { x: 100, y: 0, rotation: 0, scale: 1, flipX: false } }, b: { transform: { x: 300, y: 0, rotation: 0.5, scale: 1, flipX: false } } } });
}

const st = () => useStore.getState();
const layer = (id: string) => st().project.layers.find((l) => l.id === id)!;
function open(p: Project): void {
  st().setProject(p, { savedName: 'Glitter', resetHistory: true });
  endCoalesce();
  st().setUi({ status: 'Ready' });
}

describe('a glitter layer in a group: the invariants', () => {
  it('it is a member like any other: the group is valid, pieceOf lists it, hide and lock follow the group', () => {
    const p = card();
    expect(validateGroups(p)).toBeNull();
    expect(piecesOf(p, 'G')).toEqual(['a', 'glit', 'b']);
    const hidden = { ...p, groups: { ...p.groups!, list: p.groups!.list.map((g) => ({ ...g, visible: false, locked: true })) } };
    const gi = groupIndex(hidden);
    expect(gi.visible(hidden.layers[2])).toBe(false);
    expect(gi.locked(hidden.layers[2])).toBe(true);
  });

  it('grouping and ungrouping with a glitter layer in the pick keeps the set valid', () => {
    const p = bare([mkLayer('a'), glitter('glit'), mkLayer('b')]);
    const { next, result } = run(p, (d) => applyGroup(d as never, ['a', 'glit', 'b'], 'G1'));
    expect('ok' in result && result.ok).toBe(true);
    expect(validateGroups(next)).toBeNull();
    expect(piecesOf(next, 'G1')).toEqual(['a', 'glit', 'b']);
    const un = run(next, (d) => applyUngroup(d as never, ['G1']));
    expect(validateGroups(un.next)).toBeNull();
    expect(un.next.layers.map((l) => l.id)).toEqual(['a', 'glit', 'b']);
  });

  it('a duplicated group copies the glitter layer with the same deposit and the identity transform', () => {
    const p = card();
    const p2 = { ...p, layers: p.layers.map((l) => (l.id === 'glit' ? ({ ...l, depositId: 'gd0123456789abcdef' } as Layer) : l)) };
    let n = 0;
    const cloner = (l: Layer): Layer => {
      const c = cloneLayer(p2, l, 4);
      c.id = `c${++n}`;
      return c;
    };
    const plan = planDuplicate(p2, ['G'], cloner);
    expect(plan.ok).toBe(true);
    const out = run(p2, (d) => applyDuplicate(d as never, plan as never));
    expect(validateGroups(out.next)).toBeNull();
    const copy = out.next.layers.filter((l) => l.kind === 'glitter');
    expect(copy).toHaveLength(2);
    for (const l of copy as GlitterLayer[]) {
      expect(l.transform).toEqual({ x: 0, y: 0, rotation: 0, scale: 1, flipX: false });
      expect(l.depositId).toBe('gd0123456789abcdef');
    }
  });
});

describe('a glitter layer in a group: transforms skip it', () => {
  it('flip: the piece mirror leaves the glitter alone and does not list it', () => {
    const p = card();
    const { next, result } = run(p, (d) => applyFlip(d as never, ['G'], 200));
    expect(result.flipped).toEqual(['a', 'b']);
    expect(result.skippedLocked).toEqual([]);
    expect(next.layers.find((l) => l.id === 'glit')).toBe(p.layers.find((l) => l.id === 'glit'));
    expect(next.layers.find((l) => l.id === 'a')!.transform.x).toBe(300);
  });

  it('transformPlan: a move, turn, scale or stretch of the pick never includes it, and it never counts as "stayed"', () => {
    const p = card();
    const plan = transformPlan(p, ['a', 'glit', 'b']);
    expect(plan.ids).toEqual(['a', 'b']);
    expect(plan.stayed).toBe(0);
    expect(plan.message).toBeNull();
    // a pick of only glitter has nothing to move and nothing to refuse
    expect(transformPlan(p, ['glit'])).toEqual({ ids: [], stayed: 0, message: null, refusal: null });
    expect(isTransformable(p.layers[2])).toBe(false);
    expect(isTransformable(p.layers[0])).toBe(true);
  });

  it('the box and the handles come from the pieces that can move', () => {
    const p = card();
    expect(frameMemberIds(p, ['a', 'glit', 'b'])).toEqual(['a', 'b']);
    // a locked glitter layer does not lock the handles of the pieces beside it
    const q = { ...p, layers: p.layers.map((l) => (l.id === 'glit' ? { ...l, locked: true } : l)) };
    expect(handlesLocked(q, ['a', 'glit', 'b'])).toBe(false);
  });

  it('the composition line names it plainly', () => {
    expect(compositionLine(card().layers)).toBe('4 paper shapes, 1 glitter');
  });
});

describe('a glitter layer in a group: the store actions', () => {
  beforeEach(() => {
    open(card());
  });

  it('turn: the pieces turn, the glitter stays put, one undo step', () => {
    const before = layer('glit');
    st().select(['a', 'glit', 'b']);
    const r = turnPicked(0.2, [200, 0]);
    expect(r).toMatchObject({ ok: true, changed: true, turned: ['a', 'b'] });
    expect(layer('glit')).toBe(before);
    expect(layer('a').transform.rotation).toBeCloseTo(0.2, 9);
    expect(st().past).toHaveLength(1);
    expect(validateGroups(st().project)).toBeNull();
  });

  it('turning a pick of only glitter does nothing and says nothing', () => {
    st().select(['glit']);
    expect(turnPicked(0.2, [200, 0])).toEqual({ ok: true, changed: false, turned: [] });
    expect(st().past).toHaveLength(0);
  });

  it('nudge: the arrow keys move the pieces and not the glitter', () => {
    const before = layer('glit');
    st().select(['a', 'glit']);
    nudgeSelection(5, 7); // (stuck down: the first press only says what it will cost)
    expect(layer('a').transform.x).toBe(100);
    nudgeSelection(5, 7);
    expect(layer('a').transform.x).toBe(105);
    expect(layer('glit')).toBe(before);
    st().select(['glit']);
    const steps = st().past.length;
    nudgeSelection(5, 7);
    expect(st().past).toHaveLength(steps);
  });

  it('cloneLayer keeps the identity transform of a glitter layer', () => {
    const c = cloneLayer(st().project, layer('glit'), 4);
    expect(c.transform).toEqual({ x: 0, y: 0, rotation: 0, scale: 1, flipX: false });
    expect(c.id).not.toBe('glit');
    expect(c.name).toBe('glit copy');
  });
});
