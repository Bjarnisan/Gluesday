/**
 * The build key of a piece comes from its RESOLVED look (build/builder.ts buildKey -> resolveLook(project, layer)), so a
 * change of a project default rebuilds exactly the pieces that follow it: no code change was needed, this proves it.
 */
import { describe, expect, it } from 'vitest';
import { buildKey } from '../builder';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import type { Layer, Project } from '../../model/types';

function card(styleId = 'diorama'): { p: Project; image: Layer; text: Layer; shape: Layer; own: Layer; tape: Layer; glue: Layer } {
  const p = createProject({ dpi: 60, styleId });
  const image = createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: null, crop: { x: 0, y: 0, w: 100, h: 100 } });
  const text = createTextLayer(p, 'NOEL');
  const shape = createShapeLayer(p, 'star');
  // a piece with its own skill AND its own glue type: both fields custom
  const own = { ...createShapeLayer(p, 'heart'), look: { cut: { skill: 0.3 }, glue: { type: 'pva' as const } } };
  const tape = createTapeLayer(p, 10, 10);
  const glue = createGlueLayer(p);
  p.layers = [image, text, shape, own, tape, glue];
  return { p, image, text, shape, own, tape, glue };
}

describe('buildKey with piece defaults', () => {
  it('a changed default skill or attachment gives a different key for every piece that follows it', () => {
    const { p, image, text, shape } = card();
    for (const pd of [{ skill: 0.9 }, { glueType: 'hot-glue' as const }, { skill: 0.9, glueType: 'none' as const }]) {
      const q: Project = { ...p, pieceDefaults: pd };
      for (const l of [image, text, shape]) expect(buildKey(q, l), `${l.kind} ${JSON.stringify(pd)}`).not.toBe(buildKey(p, l));
    }
    // and a second, different default differs from the first
    const a: Project = { ...p, pieceDefaults: { skill: 0.9 } };
    const b: Project = { ...p, pieceDefaults: { skill: 0.1 } };
    expect(buildKey(a, shape)).not.toBe(buildKey(b, shape));
  });

  it('a piece with its own skill and glue type keeps its key', () => {
    const { p, own } = card();
    expect(buildKey({ ...p, pieceDefaults: { skill: 0.9, glueType: 'hot-glue' } }, own)).toBe(buildKey(p, own));
  });

  it('a piece with only its own skill still rebuilds for a new default glue type, and not for a new default skill', () => {
    const { p } = card();
    const half = { ...createShapeLayer(p, 'moon'), look: { cut: { skill: 0.3 } } };
    expect(buildKey({ ...p, pieceDefaults: { skill: 0.9 } }, half)).toBe(buildKey(p, half));
    expect(buildKey({ ...p, pieceDefaults: { glueType: 'spray' } }, half)).not.toBe(buildKey(p, half));
  });

  it('tape strips and glue smears never rebuild for a default', () => {
    const { p, tape, glue } = card();
    for (const pd of [{ skill: 0.9 }, { glueType: 'hot-glue' as const }, { skill: 0.05, glueType: 'foam-pads' as const }]) {
      for (const l of [tape, glue]) expect(buildKey({ ...p, pieceDefaults: pd }, l), `${l.kind} ${JSON.stringify(pd)}`).toBe(buildKey(p, l));
    }
  });

  it('a default equal to what the style already gives changes nothing', () => {
    const { p, image } = card('cutglue');
    expect(buildKey({ ...p, pieceDefaults: { skill: 0.5, glueType: 'glue-stick' } }, image)).toBe(buildKey(p, image)); // the Cut & Glue values
  });
});
