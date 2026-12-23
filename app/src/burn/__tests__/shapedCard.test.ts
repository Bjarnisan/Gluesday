/** Fire on a card with a shape: there is no paper beside its outline, so nothing burns there (CUT-191). */
import { describe, expect, it } from 'vitest';
import { CARD_SHAPE_VERSION } from '../../model/cardShapes';
import { createProject } from '../../model/factory';
import { mat3Identity } from '../../render/glkit';
import { buildGrid, type Shapes } from '../grid';

const bare: Shapes = { built: () => undefined, matrix: () => mat3Identity() };

describe('the fire’s grid', () => {
  it('a rectangle is paper everywhere; a heart only inside its outline', () => {
    const p = createProject({ styleId: 'cutglue' }), whole = buildGrid(p, bare);
    expect(whole.inMm).toBeUndefined();
    expect(whole.sim.mat[0].every((m) => m > 0)).toBe(true);
    p.background = { ...p.background, edge: 'scissors', shape: { v: CARD_SHAPE_VERSION, kind: 'heart' } };
    const g = buildGrid(p, bare), { w, h } = g.sim, paper = g.sim.mat[0].reduce((n, m) => n + (m ? 1 : 0), 0) / (w * h);
    expect(paper).toBeGreaterThan(0.4);
    expect(paper).toBeLessThan(0.62);
    expect(g.sim.mat[0][0]).toBe(0);
    expect(g.sim.mat[0][Math.floor(h / 2) * w + Math.floor(w / 2)]).toBeGreaterThan(0);
  });
});
