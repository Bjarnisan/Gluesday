import { beforeEach, describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { packProject, unpackProject } from '../../project/zip';
import { useStore } from '../../state/store';
import { type SnowRecipe } from '../geometry';
import { surpriseSnips } from '../surprise';
import { isSnipped, putFlake } from '../ops';

const recipe = (snips = surpriseSnips(3, 80, 1)): SnowRecipe => ({ v: 1, id: 'snow_t', seed: 3, sizeMm: 80, skill: 1, snips });
const layers = () => useStore.getState().project.layers;

describe('a snowflake on the card', () => {
  beforeEach(() => useStore.getState().setProject(createProject({ styleId: 'cutglue' }), { resetHistory: true }));

  it('is one piece, and one undo takes it away', () => {
    putFlake(recipe(), { color: '#ffffff' });
    expect(layers()).toHaveLength(1);
    expect(isSnipped(layers()[0])).toBe(true);
    useStore.getState().undo();
    expect(layers()).toHaveLength(0);
  });

  it('is saved with its snips and read back', () => {
    putFlake(recipe(), { color: '#b9d3ea', paper: 'foil' });
    const out = unpackProject(packProject(useStore.getState().project, []));
    expect(out.warnings).toEqual([]);
    expect(out.project.layers[0]).toEqual(layers()[0]);
  });

  it('snipped again, stays the same piece in the same place', () => {
    const [id] = putFlake(recipe(), { color: '#ffffff' });
    useStore.getState().updateProject((d) => void (d.layers[0].transform.x += 100));
    const before = layers()[0].transform;
    putFlake(recipe(surpriseSnips(3, 80, 1).slice(0, 2)), { color: '#ff0000' }, id);
    expect(layers()).toHaveLength(1);
    expect(layers()[0].id).toBe(id);
    expect(layers()[0].transform.x).toBeCloseTo(before.x, 0);
    expect(layers()[0].transform.y).toBeCloseTo(before.y, 0);
  });
});
