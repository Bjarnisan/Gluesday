import { describe, expect, it } from 'vitest';
import { emptyGrid, encodeBurn } from '../../model/burn';
import type { Project } from '../../model/types';
import { edgeHolds, pinBurnt } from '../burnt';
import { stoppedBy } from '../stopped';
import { card as mechCard, put } from './helpers';

/** A card burnt through everywhere left of x = 100 (canvas px). */
const card = (): Project => {
  const g = emptyGrid(0, 0, 4, 100, 100);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < 25; i++) g.gone[j * g.w + i] = 255;
  return { burn: encodeBurn(g), layers: [] } as unknown as Project;
};

describe('a part that moves, after a fire', () => {
  it('lets go of a pin with no paper round it, and keeps one beside the hole', () => {
    const p = card();
    expect(pinBurnt(p, [], [50, 200], 20)).toBe(true);
    expect(pinBurnt(p, [], [110, 200], 20)).toBe(false);
    expect(pinBurnt({ layers: [] } as unknown as Project, [], [50, 200], 20)).toBe(false);
  });

  it('holds a folded or glued edge only while enough of it is left', () => {
    const p = card();
    const along = (x: number) => Array.from({ length: 10 }, (_, i): [number, number] => [x, 20 + i * 30]);
    expect(edgeHolds(p, [], along(40))).toBe(false);
    expect(edgeHolds(p, [], along(160))).toBe(true);
  });

  it('says which parts the fire has stopped, and why', () => {
    const jack = put(mechCard(), 'jack');
    expect(stoppedBy(jack, jack)).toEqual({ words: '', ids: [] });
    // the whole card burnt through
    const g = emptyGrid(0, 0, 4, jack.canvas.widthPx, jack.canvas.heightPx);
    g.gone.fill(255);
    const burn = encodeBurn(g);
    const ash = { ...jack, burn, layers: jack.layers.map((l) => ({ ...l, burn })) } as Project;
    expect(stoppedBy(jack, ash).words).toBe('The jumping jack’s pins are burnt out, so it no longer moves.');
    expect(stoppedBy(jack, ash).ids).toHaveLength(1);
  });
});
