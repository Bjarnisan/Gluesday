import { describe, expect, it } from 'vitest';
import { createProject, createTapeLayer } from '../../model/factory';
import { TAPE_EDGE } from '../../model/newMarks';
import type { TapeLayer } from '../../model/types';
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
});
