import { describe, expect, it } from 'vitest';
import { createProject, createTapeLayer } from '../../model/factory';
import { TAPE_EDGE } from '../../model/newMarks';
import type { TapeLayer } from '../../model/types';
import { offCard } from '../../raytrace/shape/tapeReal';
import type { RtFilm } from '../../raytrace/films';
import { toNewestLook } from '../newestLook';
import { packProject, unpackProject } from '../zip';

/** Clear tape that shows where it leaves the card (TAP-006): new strips do, a strip saved without the mark looks as it did. */
describe('clear tape past the edge of the card', () => {
  const card = (marked: boolean) => {
    const p = createProject();
    const t: TapeLayer = { ...createTapeLayer(p, 100, 100), tape: 'clear' };
    if (!marked) delete t.edgeV;
    p.layers.push(t);
    return p;
  };
  const tape = (p: { layers: unknown[] }): TapeLayer => p.layers[p.layers.length - 1] as TapeLayer;
  const again = (p: ReturnType<typeof card>) => unpackProject(packProject(p, [])).project;

  it('a new strip has the mark, keeps it on saving, and an old one is opened without it', () => {
    expect(tape(again(card(true))).edgeV).toBe(TAPE_EDGE);
    expect('edgeV' in tape(again(card(false)))).toBe(false);
  });
  it('updating the card gives it the mark', () => {
    expect(tape(toNewestLook(again(card(false)))).edgeV).toBe(TAPE_EDGE);
  });
  it('in a photo only the paint past the card counts for more', () => {
    // (two texels, one on a card 10 mm wide and one beside it)
    const film = { tex: { width: 2, height: 1, data: new Uint8Array([100, 100, 100, 200, 100, 100, 100, 200]) }, crop: [0, 0, 1, 1] } as unknown as RtFilm;
    const out = offCard(film, [0, 0, 20, 5], 10, 10).tex.data;
    expect([...out.slice(0, 4)]).toEqual([100, 100, 100, 200]);
    // (a line is made all but solid, the faint film is thinned)
    expect(out[7]).toBeGreaterThanOrEqual(238);
    const faint = { tex: { width: 1, height: 1, data: new Uint8Array([40, 40, 40, 50]) }, crop: [0, 0, 1, 1] } as unknown as RtFilm;
    expect(offCard(faint, [20, 0, 30, 5], 10, 10).tex.data[3]).toBe(30);
    expect(offCard(film, [0, 0, 9, 5], 10, 10)).toBe(film);
  });
});
