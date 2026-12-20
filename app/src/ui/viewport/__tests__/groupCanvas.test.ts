/**
 * The canvas rules of layer groups (ui/viewport/groupCanvas.ts, docs/LAYER_GROUPS.md section 5): which pieces a transform moves
 * and which stay behind, the one box of a pick, the side-handle rule, the marquee and hover rules, the tag words, and the
 * recipes of the move / scale / turn gestures. Plain data in, plain data out; the property tests run a seeded random card
 * through the same functions and check the model's invariants.
 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});

import { mk, mkGlue, mkLayer, mkTape, type MkOpts, type Spec } from '../../../model/__tests__/groupsKit';
import { groupIndex, piecesOf, selectionUnits, unitFor, validateGroups } from '../../../model/groups';
import type { Project, ShapeLayer, TapeLayer } from '../../../model/types';
import {
  clampScale,
  frameMemberIds,
  groupPickedMessage,
  groupTag,
  groupTagText,
  handlesLocked,
  hoverIdsFor,
  isQuarterTurn,
  marqueePick,
  memberOutlineIds,
  moveTo,
  rotateTo,
  scaleBoundsFor,
  scaleTo,
  sideHandlesAllowed,
  singlePickedGroup,
  snapshotOf,
  transformPlan,
  wrapAngle,
} from '../groupCanvas';

const at = (x: number, y: number, rotation = 0) => ({ transform: { x, y, rotation, scale: 1, flipX: false } });
const snow = (opts: MkOpts = {}) => mk(['star', ['G', 'a', 'b', 'c'], 'moon'], { ...opts, groups: { G: { name: 'Snowman', ...opts.groups?.G } } });

/** A small seeded random number generator (mulberry32), so a failing case can be replayed. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random card: loose pieces and groups of 2 to 4 pieces, random flags, positions and turns. */
function randomCard(seed: number): Project {
  const r = rng(seed);
  const spec: Spec[] = [];
  const layers: Record<string, Partial<ShapeLayer>> = {};
  const groups: Record<string, { visible?: boolean; locked?: boolean }> = {};
  let n = 0;
  const piece = (): string => {
    const id = `p${n++}`;
    layers[id] = { visible: r() > 0.15, locked: r() < 0.2, ...at(r() * 1000, r() * 800, r() < 0.5 ? 0 : (r() - 0.5) * 3) };
    return id;
  };
  const count = 2 + Math.floor(r() * 5);
  for (let i = 0; i < count; i++) {
    if (r() < 0.5) {
      const gid = `g${i}`;
      groups[gid] = { visible: r() > 0.15, locked: r() < 0.2 };
      spec.push([gid, ...Array.from({ length: 2 + Math.floor(r() * 3) }, piece)]);
    } else spec.push(piece());
  }
  return mk(spec, { layers, groups });
}

const allIds = (p: Project) => p.layers.map((l) => l.id);

describe('transformPlan: what a move, turn or scale acts on', () => {
  it('every unlocked picked piece moves; hidden ones ride along', () => {
    const p = snow({ layers: { b: { visible: false } } });
    expect(transformPlan(p, ['a', 'b', 'c'])).toEqual({ ids: ['a', 'b', 'c'], stayed: 0, message: null, refusal: null });
  });

  it('locked pieces stay behind and the line says how many', () => {
    const p = snow({ layers: { a: { locked: true }, c: { locked: true } } });
    expect(transformPlan(p, ['a', 'b', 'c'])).toEqual({ ids: ['b'], stayed: 2, message: '2 locked pieces stayed', refusal: null });
    const one = snow({ layers: { a: { locked: true } } });
    expect(transformPlan(one, ['a', 'b', 'c']).message).toBe('1 locked piece stayed');
  });

  it('a locked group does not move at all, and the refusal names it', () => {
    const p = snow({ groups: { G: { locked: true } } });
    expect(transformPlan(p, ['a', 'b', 'c'])).toEqual({ ids: [], stayed: 3, message: null, refusal: '“Snowman” is locked — unlock it to move it' });
  });

  it('a pick of locked loose pieces is refused with the count', () => {
    const p = snow({ layers: { star: { locked: true }, moon: { locked: true } } });
    expect(transformPlan(p, ['star', 'moon']).refusal).toBe('2 locked pieces stayed');
  });

  it('nothing picked, nothing to do', () => {
    expect(transformPlan(snow(), [])).toEqual({ ids: [], stayed: 0, message: null, refusal: null });
  });
});

describe('the one box: frameMemberIds and handlesLocked', () => {
  it('the box covers the unlocked visible members; locked ones stay out of it', () => {
    const p = snow({ layers: { a: { locked: true }, b: { visible: false } } });
    expect(frameMemberIds(p, ['a', 'b', 'c'])).toEqual(['c']);
  });

  it('a pick with nothing unlocked still shows its box, from the locked visible pieces', () => {
    const p = snow({ groups: { G: { locked: true } }, layers: { b: { visible: false } } });
    expect(frameMemberIds(p, ['a', 'b', 'c'])).toEqual(['a', 'c']);
  });

  it('a hidden group has no box at all', () => {
    expect(frameMemberIds(snow({ groups: { G: { visible: false } } }), ['a', 'b', 'c'])).toEqual([]);
  });

  it('with a group picked the handles are locked only when nothing can move; without one, as soon as a piece is locked', () => {
    expect(handlesLocked(snow({ layers: { a: { locked: true } } }), ['a', 'b', 'c'])).toBe(false);
    expect(handlesLocked(snow({ groups: { G: { locked: true } } }), ['a', 'b', 'c'])).toBe(true);
    expect(handlesLocked(snow({ layers: { star: { locked: true } } }), ['star', 'moon'])).toBe(true);
    expect(handlesLocked(snow(), ['star', 'moon'])).toBe(false);
    expect(handlesLocked(snow(), [])).toBe(false);
  });
});

describe('side handles of a picked group (amendment G12)', () => {
  it('quarter turns are exact; anything else is not', () => {
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 3 * Math.PI / 2]) expect(isQuarterTurn(r)).toBe(true);
    for (const r of [0.1, Math.PI / 4, 1]) expect(isQuarterTurn(r)).toBe(false);
  });

  it('a group of straight and quarter-turned pieces has side handles; one turned piece takes them away', () => {
    const straight = snow({ layers: { a: at(0, 0, 0), b: at(0, 0, Math.PI / 2), c: at(0, 0, Math.PI) } });
    expect(sideHandlesAllowed(straight, ['a', 'b', 'c'])).toBe(true);
    const turned = snow({ layers: { a: at(0, 0, 0), b: at(0, 0, 0.4), c: at(0, 0, 0) } });
    expect(sideHandlesAllowed(turned, ['a', 'b', 'c'])).toBe(false);
  });

  it('a locked turned piece does not count: it stays behind', () => {
    const p = snow({ layers: { b: { ...at(0, 0, 0.4), locked: true } } });
    expect(sideHandlesAllowed(p, ['a', 'b', 'c'])).toBe(true);
  });

  it('a pick without a group keeps the old rule: always', () => {
    const p = snow({ layers: { star: at(0, 0, 0.4) } });
    expect(sideHandlesAllowed(p, ['star'])).toBe(true);
  });
});

describe('marqueePick: whole groups, or pieces with Alt', () => {
  const p = snow();
  it('touching one member picks the whole group', () => {
    expect(marqueePick(p, ['b'], [], false)).toEqual(['a', 'b', 'c']);
  });
  it('Alt picks just the piece', () => {
    expect(marqueePick(p, ['b'], [], true)).toEqual(['b']);
  });
  it('loose pieces and groups together, in z order, each once', () => {
    expect(marqueePick(p, ['moon', 'c', 'a', 'star'], [], false)).toEqual(['star', 'a', 'b', 'c', 'moon']);
  });
  it('the base stays first (Shift or Ctrl held)', () => {
    expect(marqueePick(p, ['b'], ['moon'], false)).toEqual(['moon', 'a', 'b', 'c']);
    expect(marqueePick(p, ['star'], ['star'], false)).toEqual(['star']);
  });
  it('a piece that is hidden or locked inside the group still comes along with the group', () => {
    const q = snow({ layers: { a: { locked: true }, c: { visible: false } } });
    expect(marqueePick(q, ['b'], [], false)).toEqual(['a', 'b', 'c']);
  });
  it('touching nothing picks the base only', () => {
    expect(marqueePick(p, [], ['moon'], false)).toEqual(['moon']);
  });
});

describe('hoverIdsFor', () => {
  const p = snow();
  it('outlines the whole group of the piece under the pointer, minus what is picked already', () => {
    expect(hoverIdsFor(p, 'b', [])).toEqual(['a', 'b', 'c']);
    expect(hoverIdsFor(p, 'b', ['a'])).toEqual(['b', 'c']);
  });
  it('a loose piece, Alt, or nothing', () => {
    expect(hoverIdsFor(p, 'star', [])).toEqual(['star']);
    expect(hoverIdsFor(p, 'b', [], true)).toEqual(['b']);
    expect(hoverIdsFor(p, null, [])).toEqual([]);
    expect(hoverIdsFor(p, 'star', ['star'])).toEqual([]);
  });
});

describe('the tag, the member outlines and the status words', () => {
  it('tag text is "Name · N pieces", with the lock note', () => {
    expect(groupTagText('Snowman', 4, null)).toBe('Snowman · 4 pieces');
    expect(groupTagText('Snowman', 1, null)).toBe('Snowman · 1 piece');
    expect(groupTagText('Snowman', 4, 'all')).toBe('Snowman · 4 pieces · locked');
    expect(groupTagText('Snowman', 4, 'some')).toBe('Snowman · 4 pieces · some pieces are locked');
  });
  it('long names are cut like the undo labels', () => {
    const long = 'A very long name for a group of Christmas pieces';
    expect(groupTagText(long, 2, null)).toBe('A very long name for a… · 2 pieces');
  });
  it('the tag exists only for a pick of exactly one whole group', () => {
    expect(groupTag(snow(), ['a', 'b', 'c'])?.text).toBe('Snowman · 3 pieces');
    expect(groupTag(snow(), ['a', 'b', 'c', 'moon'])).toBeNull();
    expect(groupTag(snow(), ['a', 'b'])).toBeNull();
    expect(groupTag(snow(), ['star'])).toBeNull();
    expect(groupTag(snow({ groups: { G: { locked: true } } }), ['a', 'b', 'c'])?.text).toBe('Snowman · 3 pieces · locked');
    expect(groupTag(snow({ layers: { b: { locked: true } } }), ['a', 'b', 'c'])?.text).toBe('Snowman · 3 pieces · some pieces are locked');
  });
  it('member outlines are the pieces of every whole picked group, and only then', () => {
    expect(memberOutlineIds(snow(), ['a', 'b', 'c', 'moon'])).toEqual(['a', 'b', 'c']);
    expect(memberOutlineIds(snow(), ['a', 'b'])).toEqual([]);
    expect(memberOutlineIds(snow(), ['star'])).toEqual([]);
  });
  it('the pick line says how to get to a piece', () => {
    expect(groupPickedMessage('Snowman')).toBe('Group “Snowman” — click a piece again to pick it, Alt+click picks just the piece');
  });
  it('singlePickedGroup', () => {
    expect(singlePickedGroup(snow(), ['a', 'b', 'c'])).toBe('G');
    expect(singlePickedGroup(snow(), ['a'])).toBeNull();
    expect(singlePickedGroup(mk(['x', 'y']), ['x'])).toBeNull();
  });
});

describe('the click rule at the canvas (model unitFor): hit narrowing', () => {
  const p = snow();
  it('a click on a grouped piece picks the group; a second click without a drag narrows to the piece', () => {
    const first = unitFor(p, 'b', [], {});
    expect(first.down).toEqual(['a', 'b', 'c']);
    const second = unitFor(p, 'b', first.down, {});
    expect(second.down).toEqual(first.down);
    expect(second.up).toEqual(['b']);
  });
  it('Alt picks just the piece, a loose piece is just itself', () => {
    expect(unitFor(p, 'b', [], { alt: true }).down).toEqual(['b']);
    expect(unitFor(p, 'star', [], {}).down).toEqual(['star']);
  });
  it('a click that picks a new group replaces the pick; Shift adds it', () => {
    expect(unitFor(p, 'b', ['moon'], {}).down).toEqual(['a', 'b', 'c']);
    expect([...unitFor(p, 'b', ['moon'], { shift: true }).down].sort()).toEqual(['a', 'b', 'c', 'moon']);
  });
});

describe('the recipes of the gestures', () => {
  const shape = (id: string, x: number, y: number, rotation = 0, scale = 1): ShapeLayer => mkLayer(id, { transform: { x, y, rotation, scale, flipX: false } });

  it('move', () => {
    const l = shape('a', 10, 20);
    moveTo(l, snapshotOf(l), 5, -7);
    expect([l.transform.x, l.transform.y]).toEqual([15, 13]);
  });

  it('scale about a centre moves the position and grows the scale; one piece scales about its own origin', () => {
    const l = shape('a', 110, 100, 0, 2);
    const t = snapshotOf(l);
    expect(scaleTo(l, t, [100, 100], 3, false)).toBe(6);
    expect([l.transform.x, l.transform.y]).toEqual([130, 100]);
    const m = shape('b', 110, 100, 0, 2);
    scaleTo(m, snapshotOf(m), [0, 0], 3, true);
    expect([m.transform.x, m.transform.y]).toEqual([110, 100]);
    expect(m.transform.scale).toBe(6);
  });

  it('a tape grows its lengths, not its scale', () => {
    const t = mkTape('t', { lengthMm: 40, widthMm: 19 });
    scaleTo(t, snapshotOf(t), [0, 0], 0.5, true);
    expect([t.lengthMm, t.widthMm, t.transform.scale]).toEqual([20, 9.5, 1]);
    scaleTo(t, snapshotOf(t), [0, 0], 0.01, true);
    expect([t.lengthMm, t.widthMm]).toEqual([3, 2]);
  });

  it('turn about a centre carries the position round and grows the piece\'s own turn; Shift snaps', () => {
    const l = shape('a', 200, 100, 0.1);
    const t = snapshotOf(l);
    const a = (90 * Math.PI) / 180;
    rotateTo(l, t, [100, 100], a, false, null);
    expect(l.transform.x).toBeCloseTo(100, 9);
    expect(l.transform.y).toBeCloseTo(200, 9);
    expect(l.transform.rotation).toBeCloseTo(0.1 + a, 9);
    const m = shape('b', 200, 100, 0);
    rotateTo(m, snapshotOf(m), [100, 100], 0.3, true, (15 * Math.PI) / 180);
    expect(m.transform.rotation).toBeCloseTo((15 * Math.PI) / 180, 9);
    expect(m.transform.x).toBe(200);
  });

  it('a glue smear turns and scales with a pick of several (owner answer layers-glue-turn); its strokes never change', () => {
    const g = mkGlue('g', { transform: { x: 200, y: 100, rotation: 0, scale: 1, flipX: false } });
    const strokes = g.strokes;
    const pt = (l: typeof g): [number, number] => {
      const t = l.transform;
      const [px, py] = g.strokes[0].points[1];
      const x = px * t.scale;
      const y = py * t.scale;
      return [t.x + x * Math.cos(t.rotation) - y * Math.sin(t.rotation), t.y + x * Math.sin(t.rotation) + y * Math.cos(t.rotation)];
    };
    const w0 = pt(g);
    const a = (90 * Math.PI) / 180;
    rotateTo(g, snapshotOf(g), [100, 100], a, false, null);
    // a quarter turn about (100, 100): (x, y) -> (100 - (y - 100), 100 + (x - 100))
    const w1 = pt(g);
    expect(w1[0]).toBeCloseTo(100 - (w0[1] - 100), 9);
    expect(w1[1]).toBeCloseTo(100 + (w0[0] - 100), 9);
    expect(g.transform.rotation).toBeCloseTo(a, 9);
    // scale: every point moves away from the centre by the factor
    const h = mkGlue('h', { transform: { x: 200, y: 100, rotation: 0, scale: 1, flipX: false } });
    const v0 = pt(h);
    expect(scaleTo(h, snapshotOf(h), [100, 100], 2, false)).toBe(2);
    const v1 = pt(h);
    expect(v1[0]).toBeCloseTo(100 + (v0[0] - 100) * 2, 9);
    expect(v1[1]).toBeCloseTo(100 + (v0[1] - 100) * 2, 9);
    // a lone smear has no scale handle: the single path leaves its scale
    const s = mkGlue('s');
    scaleTo(s, snapshotOf(s), [0, 0], 3, true);
    expect(s.transform.scale).toBe(1);
    expect(g.strokes).toBe(strokes);
    // glue counts for the factor bounds and for the side-handle rule like any piece
    const small = mkGlue('k', { transform: { x: 0, y: 0, rotation: 0, scale: 0.1, flipX: false } });
    expect(scaleBoundsFor([small], new Map([['k', snapshotOf(small)]])).min).toBeCloseTo(0.2, 9);
  });

  it('a group turned a little by a smear: side handles stay off (the smear is not a quarter turn)', () => {
    const p = mk(['star', ['G', 'a', 'g']], { layers: { a: at(10, 10) }, objects: { g: mkGlue('g', { transform: { x: 0, y: 0, rotation: 0.4, scale: 1, flipX: false } }) } });
    expect(sideHandlesAllowed(p, ['a', 'g'])).toBe(false);
    const q = mk(['star', ['G', 'a', 'g']], { layers: { a: at(10, 10) }, objects: { g: mkGlue('g') } });
    expect(sideHandlesAllowed(q, ['a', 'g'])).toBe(true);
  });

  it('wrapAngle keeps the angle in (-PI, PI]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(-3 * Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(0.5)).toBe(0.5);
  });

  it('the scale factor is clamped once against the most restrictive piece, so the shape of a group holds', () => {
    const big = shape('a', 0, 0, 0, 10);
    const small = shape('b', 0, 0, 0, 0.1);
    const tape = mkTape('t', { lengthMm: 6, widthMm: 4 });
    const layers = [big, small, tape];
    const t0 = new Map(layers.map((l) => [l.id, snapshotOf(l)]));
    const b = scaleBoundsFor(layers, t0);
    expect(b.max).toBeCloseTo(2, 9); // 20 / 10
    expect(b.min).toBeCloseTo(0.5, 9); // tape: 3 / 6 and 2 / 4
    expect(clampScale(100, b)).toBeCloseTo(2, 9);
    expect(clampScale(0.001, b)).toBeCloseTo(0.5, 9);
    expect(clampScale(1, b)).toBe(1);
    // a piece already beyond a limit can still go back (1 is always allowed)
    const over = shape('c', 0, 0, 0, 25);
    const bo = scaleBoundsFor([over], new Map([['c', snapshotOf(over)]]));
    expect(bo.max).toBe(1);
  });
});

describe('property tests over random cards (seeded)', () => {
  const SEEDS = Array.from({ length: 60 }, (_, i) => 1000 + i);
  const pickOf = (p: Project, r: () => number): string[] => {
    const units = [...p.layers.map((l) => l.id)];
    const out: string[] = [];
    for (const id of units) if (r() < 0.5) out.push(id);
    return out;
  };

  it('every random card is a valid group structure (the generator and the kit agree)', () => {
    for (const s of SEEDS) expect(validateGroups(randomCard(s)), `seed ${s}`).toBeNull();
  });

  it('transformPlan: moved plus stayed is the pick; locked pieces never move; unlocked ones always do', () => {
    for (const s of SEEDS) {
      const p = randomCard(s);
      const gi = groupIndex(p);
      const sel = pickOf(p, rng(s * 7));
      const plan = transformPlan(p, sel);
      expect(plan.ids.length + plan.stayed, `seed ${s}`).toBe(sel.length);
      for (const id of plan.ids) expect(gi.locked(p.layers.find((l) => l.id === id)!), `seed ${s} ${id}`).toBe(false);
      expect(plan.message === null || plan.stayed > 0).toBe(true);
      expect(plan.refusal === null || plan.ids.length === 0).toBe(true);
    }
  });

  it('applying move, scale and turn through the plan leaves locked pieces exactly as they were', () => {
    for (const s of SEEDS) {
      const p = structuredClone(randomCard(s));
      const r = rng(s * 13);
      const sel = pickOf(p, r);
      const plan = transformPlan(p, sel);
      const moving = new Set(plan.ids);
      const before = new Map(p.layers.map((l) => [l.id, JSON.stringify(l)]));
      for (const l of p.layers) {
        if (!moving.has(l.id)) continue;
        const t = snapshotOf(l);
        moveTo(l, t, 12, -5);
        scaleTo(l, snapshotOf(l), [300, 300], 1.2, false);
        rotateTo(l, snapshotOf(l), [300, 300], 0.4, false, null);
      }
      for (const l of p.layers) if (!moving.has(l.id)) expect(JSON.stringify(l), `seed ${s} ${l.id}`).toBe(before.get(l.id));
      expect(validateGroups(p), `seed ${s}`).toBeNull();
    }
  });

  it('turn by a then back by -a, and scale by f then 1/f, return to where they started', () => {
    for (const s of SEEDS) {
      const r = rng(s * 17);
      const l = mkLayer('x', { ...at(r() * 900, r() * 700, (r() - 0.5) * 3) });
      const c: [number, number] = [r() * 900, r() * 700];
      const start = snapshotOf(l);
      const a = (r() - 0.5) * 3;
      rotateTo(l, start, c, a, false, null);
      rotateTo(l, snapshotOf(l), c, -a, false, null);
      expect(l.transform.x).toBeCloseTo(start.x, 6);
      expect(l.transform.y).toBeCloseTo(start.y, 6);
      expect(wrapAngle(l.transform.rotation - start.rotation)).toBeCloseTo(0, 6);
      const f = 0.5 + r() * 1.5;
      scaleTo(l, snapshotOf(l), c, f, false);
      scaleTo(l, snapshotOf(l), c, 1 / f, false);
      expect(l.transform.x).toBeCloseTo(start.x, 6);
      expect(l.transform.y).toBeCloseTo(start.y, 6);
      expect(l.transform.scale).toBeCloseTo(start.scale, 6);
    }
  });

  it('a clamped group scale keeps every piece within its limits and the relative distances scaled by the one factor', () => {
    for (const s of SEEDS) {
      const r = rng(s * 19);
      const layers: (ShapeLayer | TapeLayer)[] = [
        mkLayer('a', at(r() * 500, r() * 500, 0)),
        mkLayer('b', { ...at(r() * 500, r() * 500, 0), transform: { x: r() * 500, y: r() * 500, rotation: 0, scale: 0.05 + r() * 15, flipX: false } }),
        mkTape('t', { lengthMm: 3 + r() * 80, widthMm: 2 + r() * 20, ...at(r() * 500, r() * 500, 0) }),
      ];
      const t0 = new Map(layers.map((l) => [l.id, snapshotOf(l)]));
      const f = clampScale(Math.exp((r() - 0.5) * 8), scaleBoundsFor(layers, t0));
      const c: [number, number] = [250, 250];
      for (const l of layers) scaleTo(l, t0.get(l.id)!, c, f, false);
      for (const l of layers) {
        const t = t0.get(l.id)!;
        expect(l.transform.x - c[0], `seed ${s}`).toBeCloseTo((t.x - c[0]) * f, 6);
        if (l.kind === 'tape') {
          expect(l.lengthMm, `seed ${s}`).toBeGreaterThanOrEqual(3 - 1e-9);
          expect(l.widthMm).toBeGreaterThanOrEqual(2 - 1e-9);
          expect(l.lengthMm / t.lengthMm!).toBeCloseTo(f, 6);
        } else {
          expect(l.transform.scale).toBeGreaterThanOrEqual(0.02 - 1e-9);
          expect(l.transform.scale).toBeLessThanOrEqual(20 + 1e-9);
          expect(l.transform.scale / t.scale).toBeCloseTo(f, 6);
        }
      }
    }
  });

  it('a marquee picks unions of whole groups; with Alt exactly the touched pieces', () => {
    for (const s of SEEDS) {
      const p = randomCard(s);
      const r = rng(s * 23);
      const touched = pickOf(p, r);
      const picked = marqueePick(p, touched, [], false);
      // a group is in the pick whole or not at all
      expect(selectionUnits(p, picked).every((u) => piecesOf(p, u).every((x) => picked.includes(x))), `seed ${s}`).toBe(true);
      for (const id of touched) expect(picked).toContain(id);
      expect(new Set(picked).size).toBe(picked.length);
      expect(marqueePick(p, touched, [], true).sort(), `seed ${s}`).toEqual([...touched].sort());
      // z order
      const order = allIds(p);
      const idx = picked.map((id) => order.indexOf(id));
      expect([...idx].sort((x, y) => x - y)).toEqual(idx);
    }
  });

  it('frameMemberIds are always picked, visible, and unlocked whenever any such piece exists', () => {
    for (const s of SEEDS) {
      const p = randomCard(s);
      const gi = groupIndex(p);
      const sel = pickOf(p, rng(s * 29));
      const ids = frameMemberIds(p, sel);
      for (const id of ids) {
        expect(sel).toContain(id);
        expect(gi.visible(p.layers.find((l) => l.id === id)!)).toBe(true);
      }
      const free = p.layers.filter((l) => sel.includes(l.id) && gi.visible(l) && !gi.locked(l));
      if (free.length) expect(ids.sort()).toEqual(free.map((l) => l.id).sort());
    }
  });
});
