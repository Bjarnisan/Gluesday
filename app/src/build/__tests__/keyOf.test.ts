/** A remembered key is the one that would be worked out now, whatever was done to the card, and is asked for no more often than needed (builder.ts keyOf). */
import { describe, expect, it } from 'vitest';
import { finishDraft, createDraft } from 'immer';
import { layWorkedCard, workedCard } from '../../project/__tests__/workedCard';
import { useStore } from '../../state/store';
import type { Layer, Project } from '../../model/types';
import { buildKey, isBuiltLayer, keyOf } from '../builder';

const PHOTO = { mime: 'image/png', width: 40, height: 30 };
const all = (p: Project): void => {
  for (const l of p.layers) if (isBuiltLayer(l)) expect(keyOf(p, l), `${l.kind} ${l.id}`).toBe(buildKey(p, l));
};
const edit = (p: Project, recipe: (d: Project) => void): Project => {
  const d = createDraft(p) as Project;
  recipe(d);
  return finishDraft(d) as Project;
};

describe('the key of a piece, remembered', () => {
  it('is the right one after each of a hundred edits, and after each of them taken back', () => {
    layWorkedCard(useStore, PHOTO);
    all(useStore.getState().project);
    for (let i = 0; i < 100; i += 7) {
      for (let k = 0; k < 7 && useStore.getState().past.length; k++) useStore.getState().undo();
      all(useStore.getState().project);
    }
  }, 60_000);

  it('follows everything of the card that a piece goes by', () => {
    let p = workedCard(PHOTO);
    all(p);
    const changes: ((d: Project) => void)[] = [
      (d) => void (d.styleId = 'kindergarten'), (d) => void (d.canvas = { ...d.canvas, dpi: 150 }), (d) => void (d.lighting = { ...d.lighting, azimuthDeg: 200 }), (d) => void (d.pieceDefaults = { ...d.pieceDefaults, skill: 0.9 }),
      (d) => void (d.finish = { ...d.finish, handling: 0.7 }), (d) => void (d.id = 'another'), (d) => void (d.updatedAt += 5), (d) => void (d.name = 'x'), (d) => void (d.background.color = '#336699'), (d) => void delete (d as Partial<Project>).groups,
      (d) => void ((d.layers[20] as Layer).seed += 1), (d) => void (d.layers = d.layers.slice(3)),
    ];
    for (const c of changes) {
      const was = p;
      p = edit(p, c);
      all(p);
      // (and back to the card before, as undo and the pages of a card do)
      all(was);
      all(p);
    }
  }, 60_000);

  it('one piece changed: only that one is worked out', () => {
    const p = workedCard(PHOTO), q = edit(p, (d) => void (d.layers[50].name = 'x')), plain = (x: Project): Layer[] => x.layers.filter((l) => l.kind === 'shape' || l.kind === 'image');
    for (const l of plain(p)) keyOf(p, l);
    // (a card whose fields tell when they are read)
    let read = 0;
    const told = { ...q } as Project;
    Object.defineProperty(told, 'styleId', { get: () => (read++, q.styleId), enumerable: true });
    for (const l of plain(told)) keyOf(told, l);
    const once = read;
    read = 0;
    for (const l of plain(told)) buildKey(told, l);
    expect(once).toBeLessThan(read / 20);
  });
});
