/** What a crumpled card does to the parts of a mechanism: held by pins and pockets, not by glue. */
import { describe, expect, it } from 'vitest';
import { applyCrumple, outcomeOf } from '../../crumple/apply';
import type { Fate } from '../../crumple/loosen';
import type { MechKind, Project } from '../../model/types';
import { keepPinned } from '../pinned';
import { fixings } from '../tag';
import { card, put } from './helpers';

const hangs: Fate = { is: 'hangs', lost: 0.8, px: 60, py: 60, turn: 0.3, dx: 1, dy: 1 };
const stays: Fate = { is: 'stays', lost: 0 };
const falls: Fate = { is: 'falls', lost: 1 };
const id = (p: Project, part: string) => p.layers.find((l) => l.moves?.part === part && !l.moves.on)!.id;
/** Every piece of paper gets `rest`, but for the named parts. */
const fates = (p: Project, some: Record<string, Fate>, rest: Fate = stays) => {
  const own = new Map(Object.entries(some).map(([part, f]) => [id(p, part), f]));
  return new Map(p.layers.filter((l) => l.kind !== 'craft').map((l): [string, Fate] => [l.id, own.get(l.id) ?? rest]));
};
const crumple = (p: Project, f: Map<string, Fate>) => {
  const d = structuredClone(p);
  applyCrumple(d, { id: 'cr_1', kind: 'crease', name: 'creases', mime: '', width: 0, height: 0, createdAt: 0 }, keepPinned(d.layers, f));
  return d;
};
const turns = (p: Project, d: Project) => p.layers.map((l) => +(((d.layers.find((o) => o.id === l.id)?.transform.rotation ?? NaN) - l.transform.rotation).toFixed(3)));

describe('a crumpled card with a mechanism', () => {
  it('nothing slips off its pin or out of its pocket when its own glue would have let go', () => {
    for (const [kind, loose] of [['jack', ['armL', 'legR']], ['pullup', ['slider']], ['wheel', ['disc']]] as [MechKind, string[]][])
      for (const f of [hangs, falls]) {
        const p = put(card(), kind);
        const d = crumple(p, fates(p, Object.fromEntries(loose.map((k) => [k, f]))));
        expect(d.layers.map((l) => l.id), kind).toEqual(p.layers.map((l) => l.id));
        expect(turns(p, d).every((t) => t === 0), kind).toBe(true);
      }
  });
  it('a body that hangs takes arms, pins, string and eyes with it', () => {
    const p = put(card(), 'jack');
    expect(new Set(turns(p, crumple(p, fates(p, { body: hangs }))))).toEqual(new Set([0.3]));
  });
  it('a body that comes off takes everything with it, and undoing one thing is enough', () => {
    const p = put(card(), 'jack');
    const f = keepPinned(p.layers, fates(p, { body: falls }));
    expect(outcomeOf(f).fell).toBe(p.layers.length);
    expect(crumple(p, fates(p, { body: falls })).layers).toHaveLength(0);
  });
  it('a body does not hang on its own arm', () => {
    const p = put(card(), 'jack');
    const f = keepPinned(p.layers, fates(p, { armL: falls, body: { is: 'goes along', lost: 0.2, with: id(p, 'armL') } }));
    expect(outcomeOf(f)).toMatchObject({ fell: 0, hangs: 0 });
  });
  it('pins, eyes and string go where the paper goes (the pop-up card)', () => {
    const p = put(put(card(), 'jack'), 'wheel');
    const jack = p.layers.find((l) => l.moves?.kind === 'jack')!.moves!.id;
    const got = fixings(p.layers, [id(p, 'body')]);
    expect(got.size).toBeGreaterThan(5);
    expect(p.layers.filter((l) => got.has(l.id)).every((l) => l.kind === 'craft' && l.moves!.id === jack)).toBe(true);
    expect(fixings(p.layers, []).size).toBe(0);
  });
  it('a card without a mechanism is left alone', () => {
    const f = new Map<string, Fate>([['a', falls]]);
    expect(keepPinned(card().layers, f)).toBe(f);
  });
});
