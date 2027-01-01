import { describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../craftbox/model';
import { createProject } from '../../model/factory';
import { pipeMeshes } from '../../raytrace/shape/pipe';
import type { CraftLayer } from '../../model/types';
import { toNewestLook } from '../newestLook';
import { packProject, unpackProject } from '../zip';

/** The fur of a pipe cleaner (RND-233): new ones are dense in a photo, one saved without the mark keeps its thin fur until the card is updated. */
describe('the fur of a pipe cleaner', () => {
  const card = (marked: boolean) => {
    const p = createProject();
    const l = createCraftLayer('yarn', 100, 100, { yarn: 'pipe', path: [[0, 0], [200, 0]] });
    if (!marked) delete l.furV;
    p.layers.push(l);
    return p;
  };
  const last = (p: { layers: unknown[] }): CraftLayer => p.layers[p.layers.length - 1] as CraftLayer;
  const again = (p: ReturnType<typeof card>) => unpackProject(packProject(p, [])).project;

  it('a new one has the mark and keeps it, an old one is opened without it, updating gives it', () => {
    expect(last(again(card(true))).furV).toBe(1);
    expect('furV' in last(again(card(false)))).toBe(false);
    expect(last(toNewestLook(again(card(false)))).furV).toBe(1);
  });
  it('the dense fur is broader hairs and more fuzz; without the mark the hairs are those of before', () => {
    const fur = (dense?: true) => pipeMeshes([{ pts: [[0, 0], [10, 0], [20, 0]], lift: [0, 0, 0] } as never], { sizeMm: 5.5, seed: 3, ...(dense && { dense }) }, 0.5, () => 0, 0);
    expect(fur().body.indices.length).toBeLessThan(fur(true).body.indices.length);
    expect(Array.from(fur().hairs.positions)).not.toEqual(Array.from(fur(true).hairs.positions));
  });
});
