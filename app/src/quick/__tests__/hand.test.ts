/** A quick card opened in the full program: what the quick card chose follows a change of skill, what a person set does not. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { Layer, Project } from '../../model/types';
import { SKILL_LADDER } from '../../model/skill';
import { useStore } from '../../state/store';
import { makePiecesFollow, setFollow, setPieceDefault } from '../../state/pieceDefaults';
import { setLook } from '../../ui/panels/layerOps';
import { startCard } from '../actions';
import { composeCard, type QuickPhoto } from '../composeCard';
import { HAND, handAt } from '../hand';
import { isAsMade } from '../meta';

const card = (): Project => useStore.getState().project;
const photo: QuickPhoto = {
  asset: { id: 'a1', kind: 'source', name: 'cat', mime: 'image/jpeg', createdAt: 0, width: 1600, height: 2000 },
  cutout: { mask: { id: 'm1', kind: 'mask', name: 'cat', mime: 'image/png', createdAt: 0, width: 1600, height: 2000 }, box: { x: 200, y: 200, w: 1200, h: 1600 } },
};
/** The values the quick card gives its pieces, of the pieces both cards have. */
const values = (p: Project, kind: Layer['kind']) => p.layers.filter((l) => l.kind === kind).map((l) => ({
  rough: l.look.cut?.roughness, wrinkle: l.look.paper?.wrinkle, mess: l.look.glue?.mess, lift: l.look.glue?.lift, amount: l.look.glue?.amount,
  ...(l.kind === 'text' ? { jitter: l.jitter } : {}), ...(l.kind === 'image' ? { margin: l.look.cut?.marginMm } : {}),
}));

beforeEach(() => startCard({ theme: 'birthday', skill: 'weekend', photos: [photo] }));

describe('the hand between the levels', () => {
  it('is the table at every level and in between everywhere else', () => {
    for (const { id, value } of SKILL_LADDER) for (const k of Object.keys(HAND[id]) as (keyof typeof HAND.weekend)[]) expect(handAt(k, value), `${id} ${k}`).toBe(HAND[id][k]);
    expect(handAt('wrinkle', 0.375)).toBeCloseTo(0.13, 6);
  });
});

describe('a quick card in the full program', () => {
  it('works the paper like a quick card made at the new level', () => {
    for (const { id, value } of SKILL_LADDER) {
      startCard({ theme: 'birthday', skill: 'weekend', photos: [photo] });
      setPieceDefault('skill', value);
      const fresh = composeCard({ theme: 'birthday', skill: id, photos: [photo] }) as Project;
      for (const kind of ['shape', 'image', 'text'] as const) {
        const now = values(card(), kind), want = values(fresh, kind)[0];
        expect(now.length, kind).toBeGreaterThan(0);
        for (const v of now) expect(v, `${id} ${kind}`).toEqual(want);
      }
    }
  });

  it('is one undo step, and undo brings every value back', () => {
    const before = card();
    for (const s of [0.4, 0.3, 0.2, 0.1]) setPieceDefault('skill', s, { coalesce: true });
    expect(card().layers).not.toEqual(before.layers);
    useStore.getState().undo();
    expect(card().layers).toEqual(before.layers);
    expect(card().quick).toEqual(before.quick);
    expect(isAsMade(card())).toBe(true);
  });

  it('there and back again is the same card', () => {
    const before = card();
    for (const s of [0.13, 0.77, 0.5]) setPieceDefault('skill', s);
    expect(card().layers).toEqual(before.layers);
  });

  it('leaves a value set by hand alone, even when the slider passes the skill it belongs to', () => {
    const id = card().layers.find((l) => l.kind === 'shape')!.id;
    setLook([id], 'paper', { wrinkle: HAND.kindergarten.wrinkle });
    for (const s of [0.45, 0.35, 0.25, 0.15, 0]) setPieceDefault('skill', s, { coalesce: true });
    const l = card().layers.find((x) => x.id === id)!;
    expect(l.look.paper?.wrinkle).toBe(HAND.kindergarten.wrinkle);
    expect(l.look.glue?.mess).toBe(HAND.daycare.mess);
    // set by hand after a change of skill as well
    setLook([id], 'glue', { mess: 0.33 });
    setPieceDefault('skill', 1);
    expect(card().layers.find((x) => x.id === id)!.look.glue?.mess).toBe(0.33);
  });

  it('one piece with a skill of its own takes only its own values along', () => {
    const [a, b] = card().layers.filter((l) => l.kind === 'shape');
    setLook([a.id], 'cut', { skill: 0 });
    const now = () => new Map(card().layers.map((l) => [l.id, l]));
    expect(now().get(a.id)!.look.glue?.mess).toBe(HAND.daycare.mess);
    expect(now().get(b.id)).toEqual(b);
    // the card's skill passes it by
    setPieceDefault('skill', 0.75);
    expect(now().get(a.id)!.look.glue?.mess).toBe(HAND.daycare.mess);
    expect(now().get(b.id)!.look.glue?.mess).toBe(HAND.master.mess);
    // until it follows the card again
    setFollow([a.id], 'cut', 'skill', true);
    expect(now().get(a.id)!.look.glue?.mess).toBe(HAND.master.mess);
    setLook([a.id], 'cut', { skill: 0 });
    makePiecesFollow('cut', 'skill');
    expect(now().get(a.id)!.look.glue?.mess).toBe(HAND.master.mess);
  });

  it('is no longer as the quick view made it, so that asks before it lays the card out again', () => {
    setPieceDefault('skill', 0.75);
    expect(isAsMade(card())).toBe(false);
  });

  it('a card that was not made by the quick view is not touched', () => {
    const { quick, ...plain } = card();
    expect(quick).toBeDefined();
    useStore.getState().setProject(plain as Project);
    const before = card().layers;
    setPieceDefault('skill', 0);
    expect(card().layers).toEqual(before);
  });
});
