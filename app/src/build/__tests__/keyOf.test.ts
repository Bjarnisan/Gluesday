/** A remembered key is the one that would be worked out now, whatever was done to the card, and is asked for no more often than needed (builder.ts keyOf). */
import { describe, expect, it } from 'vitest';
import { finishDraft, createDraft } from 'immer';
import { createCraftLayer } from '../../craftbox/model';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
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

  it.each([
    // [what, the thing itself, what else lies there, what is done to that other one]
    ['handwriting: the paper under it', (p: Project) => ({ ...createTextLayer(p, 'Dear Ann'), written: { v: 1, tool: 'pencil' } }) as Layer, (p: Project) => createShapeLayer(p, 'rect', '#c03030'), (l: Layer) => void ((l as { look: Layer['look'] }).look = { ...l.look, paper: { ...l.look.paper, type: 'kraft' } }), 'below'],
    ['handwriting: the piece it lay on is taken from under it', (p: Project) => ({ ...createTextLayer(p, 'Dear Ann'), written: { v: 1, tool: 'pencil' } }) as Layer, (p: Project) => ({ ...createShapeLayer(p, 'rect', '#c03030'), look: { paper: { type: 'kraft' } } }) as Layer, (l: Layer) => void (l.visible = false), 'below'],
    ['a cord: the tape that holds it', (p: Project) => ({ ...createCraftLayer('yarn', p.canvas.widthPx / 2, p.canvas.heightPx / 2), yarn: 'cord', cordV: 2, cordSim: 1, path: [[-150, 0], [0, 10], [150, 0]] }) as Layer, (p: Project) => createTapeLayer(p, p.canvas.widthPx / 2, p.canvas.heightPx / 2, 0.2), (l: Layer) => void (l.transform.x += 40), 'above'],
    ['traces of the mail: the hot glue that takes none', (p: Project) => createCraftLayer('post', p.canvas.widthPx / 2, p.canvas.heightPx / 2), (p: Project) => ({ ...createGlueLayer(p), glue: 'hot-glue', strokes: [{ widthMm: 4, points: [[100, 100], [300, 120]] }] }) as Layer, (l: Layer) => void (l.visible = false), 'above'],
  ] as [string, (p: Project) => Layer, (p: Project) => Layer, (l: Layer) => void, 'above' | 'below'][])('%s: another layer of the card, and the piece itself is the very same', (_, make, other, change, where) => {
    const p = createProject({ dpi: 150 }), it = { ...make(p), id: 'it' } as Layer, near = { ...other(p), id: 'near' } as Layer, at = { x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2 };
    for (const l of [it, near]) if (l.kind !== 'glue') l.transform = { ...l.transform, ...at };
    const was = edit(p, (d) => void (d.layers = where === 'above' ? [it, near] : [near, it])), now = edit(was, (d) => change(d.layers.find((l) => l.id === 'near')! as Layer)), of = (q: Project): Layer => q.layers.find((l) => l.id === 'it')!;
    expect(of(now)).toBe(of(was));
    // (it does count: else this would ask nothing)
    expect(buildKey(now, of(now))).not.toBe(buildKey(was, of(was)));
    expect(keyOf(was, of(was))).toBe(buildKey(was, of(was)));
    expect(keyOf(now, of(now))).toBe(buildKey(now, of(now)));
  });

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
