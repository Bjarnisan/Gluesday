/** GLU-149: hot glue on separate layers melts where the beads touch, unless something lies between them in the draw order. */
import { describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer } from '../../model/factory';
import type { GlueLayer, Layer } from '../../model/types';
import { hotCluster } from '../hotMerge';
import { buildHotLayerMap } from '../strokes';

const PPM = 300 / 25.4;
const bead = (id: string, seed: number, y: number, over: Partial<GlueLayer> = {}): GlueLayer => {
  const l = createGlueLayer(createProject());
  return Object.assign(l, { id, seed, glue: 'hot-glue', strokes: [{ points: [[10 * PPM, y * PPM], [60 * PPM, y * PPM]], widthMm: 4 }], ...over });
};
const card = (...layers: Layer[]) => ({ ...createProject(), layers });
const at = (p: ReturnType<typeof card>, id: string) => hotCluster(p, id, PPM, () => 0.5);

describe('hot glue melting across layers', () => {
  it('two touching smears are one mass, drawn by the upper one', () => {
    const p = card(bead('a', 1, 20), bead('b', 2, 23));
    expect(at(p, 'a')).toBeNull();
    expect(at(p, 'b')!.ids).toEqual(['a', 'b']);
    expect(at(p, 'b')!.strokes.map((s) => s.layerSeed)).toEqual([1, 2]);
  });

  it('a chain melts through the middle one; a bead far away stays alone', () => {
    const p = card(bead('a', 1, 20), bead('far', 4, 90), bead('b', 2, 24), bead('c', 3, 28));
    expect(at(p, 'c')!.ids).toEqual(['a', 'b', 'c']);
    expect(at(p, 'far')!.ids).toEqual(['far']);
    expect(at(p, 'a')).toBeNull();
  });

  it('nothing melts through a paper piece (or anything else visible) between them; a hidden one does not count', () => {
    const piece = createShapeLayer(createProject(), 'circle');
    const p = card(bead('a', 1, 20), piece, bead('b', 2, 23));
    expect(at(p, 'a')!.ids).toEqual(['a']);
    expect(at(p, 'b')!.ids).toEqual(['b']);
    expect(at(card(bead('a', 1, 20), { ...piece, visible: false }, bead('b', 2, 23)), 'b')!.ids).toEqual(['a', 'b']);
  });

  it('other glues and other opacities are not melted', () => {
    expect(at(card(bead('a', 1, 20, { glue: 'pva' }), bead('b', 2, 23)), 'b')!.ids).toEqual(['b']);
    expect(at(card(bead('a', 1, 20, { opacity: 0.5 }), bead('b', 2, 23)), 'b')!.ids).toEqual(['b']);
  });

  it('the other layer is placed through its own transform', () => {
    // the same bead shifted 3 mm down by its layer transform
    const moved = bead('a', 1, 20);
    moved.transform = { ...moved.transform, y: 3 * PPM };
    const c = at(card(moved, bead('b', 2, 27)), 'b')!;
    expect(c.ids).toEqual(['a', 'b']);
    expect(c.strokes[0].points[0][1]).toBeCloseTo(23 * PPM, 6);
  });

  it('a lone layer builds exactly the map it built before', () => {
    const a = bead('a', 9, 20);
    const x = buildHotLayerMap(a.strokes, PPM, 9, 0.5)!, y = buildHotLayerMap(at(card(a), 'a')!.strokes, PPM, 9, 0.5)!;
    expect(y.data).toEqual(x.data);
  });
});