import { describe, expect, it } from 'vitest';
import { createProject, createTapeLayer } from '../../model/factory';
import { TAPE_FLAKES } from '../../model/newMarks';
import type { TapeLayer } from '../../model/types';
import { toNewestLook } from '../newestLook';
import { packProject, unpackProject } from '../zip';

/** Glitter tape's flakes (RND-233): new strips have today's, a strip saved without the mark keeps its own until the card is updated. */
describe('the flakes of glitter tape', () => {
  const card = (flaked: boolean) => {
    const p = createProject();
    const t: TapeLayer = { ...createTapeLayer(p, 100, 100), tape: 'glitter', color: '#c6c4c3' };
    if (!flaked) delete t.flakeV;
    p.layers.push(t);
    return p;
  };
  const tape = (p: { layers: unknown[] }): TapeLayer => p.layers[p.layers.length - 1] as TapeLayer;
  const again = (p: ReturnType<typeof card>) => unpackProject(packProject(p, [])).project;

  it('a new strip has the mark, and keeps it on saving', () => {
    expect(tape(again(card(true))).flakeV).toBe(TAPE_FLAKES);
  });
  it('an old strip is opened without it', () => {
    expect('flakeV' in tape(again(card(false)))).toBe(false);
  });
  it('updating the card gives it the mark', () => {
    expect(tape(toNewestLook(again(card(false)))).flakeV).toBe(TAPE_FLAKES);
  });
});
