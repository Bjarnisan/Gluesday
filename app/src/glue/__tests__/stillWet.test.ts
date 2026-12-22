/** "Still wet" white and glitter glue: it draws differently from dried, and the choice is saved and read back. */
import { describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { GlueLayer, Project } from '../../model/types';
import { normalizeProject, packProject, unpackProject } from '../../project/zip';
import { glueSurface } from '../gluePass';
import { buildStrokeMap } from '../strokes';

const bead = { points: [[10, 10], [90, 30]] as [number, number][], widthMm: 3 };

/** A card with a glue smear and a glued piece, each "Still wet" as given (absent = dried). */
function card(wet?: unknown): Project {
  const p = createProject({ styleId: 'cutglue' });
  const smear = createGlueLayer(p);
  smear.strokes = [bead];
  const piece = createShapeLayer(p, 'rect');
  piece.look = resolveLook(p, piece);
  if (wet !== undefined) {
    smear.wet = wet as boolean;
    piece.look.glue!.wet = wet as boolean;
  }
  p.layers.push(smear, piece);
  return p;
}
const choices = (p: Project) => [(p.layers[0] as GlueLayer).wet, p.layers[1].look?.glue?.wet];

describe('still wet glue: the look', () => {
  it('the surface shader gets a higher, glossy glue when wet', () => {
    for (const type of ['pva', 'glitter-glue'] as const) {
      const dried = glueSurface(type, undefined), wet = glueSurface(type, true);
      expect(dried.wet).toBe(0);
      expect(wet.wet).toBe(1);
      expect(wet.heightMm).toBeGreaterThan(dried.heightMm);
      expect(glueSurface(type, false)).toEqual(dried);
    }
  });

  it('a wet bead of white glue is a full dome, not the sunk dried one', () => {
    const map = (wet: boolean) => buildStrokeMap('pva', bead, 4, 7, 0.5, 0.5, wet)!;
    const dried = map(false), wet = map(true);
    expect(wet.data).not.toEqual(dried.data); // (also wider: the pulled thread)
    expect(map(false).data).toEqual(dried.data);
  });
});

describe('still wet glue: the file', () => {
  it('is saved and read back, on a smear and on a piece', () => {
    const out = unpackProject(packProject(card(true), []));
    expect(choices(out.project)).toEqual([true, true]);
    expect(out.warnings).toEqual([]);
  });

  it('dried is the absent key, and anything but true reads as dried', () => {
    for (const value of [undefined, false, 'yes', 1]) {
      const back = normalizeProject(JSON.parse(JSON.stringify(card(value))));
      expect(choices(back)).toEqual([undefined, undefined]);
      expect('wet' in back.layers[0]).toBe(false);
    }
  });
});
