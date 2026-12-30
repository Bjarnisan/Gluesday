/**
 * PAP-35, gate G29: the angle a piece is shaded with (u_grain, and the 3D views' paper millimetres: render/paperGrainAngle.ts)
 * is the angle it was cut with, for every kind of piece, and stable for the same sheet seed. Pieces made before (drawV 5 and
 * less) keep the old look, and a drawV 6 piece is cut exactly as a drawV 5 one.
 */
import { describe, expect, it, vi } from 'vitest';

const cuts = vi.hoisted(() => ({ list: [] as { layerId?: string; key: string; given?: number; seed: number; rings: unknown }[] }));
vi.mock('../../cut', async (load) => {
  const real = await load<typeof import('../../cut')>();
  return {
    ...real,
    cutPiece: (src: Parameters<typeof real.cutPiece>[0], k: number) => {
      const res = real.cutPiece(src, k);
      cuts.list.push({ layerId: src.layerId, key: src.key, given: src.grainAngle, seed: src.paperSeed ?? src.seed, rings: res.rings });
      return res;
    },
  };
});

import { LayerBuilder } from '../builder';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { seedGrainAngle } from '../../model/grain';
import { resolveLook } from '../../model/look';
import { normalizeProject } from '../../project/zip';
import { paperGrainAngle } from '../../render/paperGrainAngle';
import type { Layer, Project, ShapeLayer } from '../../model/types';

const torn = <L extends Layer>(l: L): L => ({ ...l, look: { ...l.look, cut: { ...(l.look.cut ?? {}), tool: 'torn' } } });

function layers(p: Project): [string, Layer][] {
  const shape = createShapeLayer(p, 'star');
  const many = createShapeLayer(p, 'tree');
  return [
    ['shape', torn(shape)],
    ['shape of several pieces', many],
    ['lettering', createTextLayer(p, 'NOEL')],
    ['die-cut sticker', { ...createShapeLayer(p, 'heart'), sticker: { borderMm: 2, finish: 'matte' } } as unknown as ShapeLayer],
  ];
}

async function build(p: Project, l: Layer) {
  cuts.list.length = 0;
  const built = await new LayerBuilder({ workers: false }).ensure({ ...p, layers: [l] }, l);
  return { pieces: built!.pieces, cut: [...cuts.list] };
}

describe('one grain angle per piece (PAP-35, G29)', () => {
  const p = createProject({ dpi: 60 });

  it('new pieces of every kind are shaded with the grain they are cut with', async () => {
    for (const [kind, l] of layers(p)) {
      expect(l.drawV, kind).toBe(7);
      const { pieces, cut } = await build(p, l);
      expect(pieces.length, kind).toBeGreaterThan(0);
      for (const piece of pieces) {
        const c = cut.find((x) => x.key === piece.key)!;
        expect(c.given, `${kind} ${piece.key}`).toBe(seedGrainAngle(c.seed));
        expect(paperGrainAngle(piece, 99), `${kind} ${piece.key}`).toBe(c.given);
      }
    }
  });

  it('the angle is the same every time, and pieces from before keep the old look and the same cut', async () => {
    for (const [kind, l] of layers(p)) {
      const a = await build(p, l), b = await build(p, l);
      expect(b.pieces.map((q) => q.grainAngle), kind).toEqual(a.pieces.map((q) => q.grainAngle));
      const five = await build(p, { ...l, drawV: 5 }), four = await build(p, { ...l, drawV: 4 });
      for (const piece of [...five.pieces, ...four.pieces]) expect(piece.grainAngle, `${kind} ${piece.key}`).toBeUndefined();
      expect(a.cut.map((c) => c.rings), kind).toEqual(five.cut.map((c) => c.rings));
      const { oneGrain, ...paper } = resolveLook(p, l).paper;
      expect(oneGrain, kind).toBe(true);
      // (drawV 7 adds the uneven rim: model/__tests__/rimWander.test.ts)
      const { unevenRim, ...cut } = resolveLook(p, l).cut;
      expect(unevenRim, kind).toBe(true);
      expect({ ...resolveLook(p, l), paper, cut }, kind).toEqual(resolveLook(p, { ...l, drawV: 5 }));
    }
  });

  it('the mark is kept by a saved file, the old one too', () => {
    const l = createShapeLayer(p, 'star');
    for (const drawV of [5, 6, 7] as const) expect(normalizeProject({ ...p, layers: [{ ...l, drawV }] }).layers[0].drawV).toBe(drawV);
  });
  it('a grain angle set on the layer is kept', async () => {
    const [, l] = layers(p)[0];
    const { pieces } = await build(p, { ...l, grainAngle: 0.4 });
    for (const piece of pieces) expect(piece.grainAngle).toBeCloseTo(0.4, 12);
  });
});
