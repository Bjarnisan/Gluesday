/**
 * Image layers: "re-cut" (a new look.cut.seed) must give a new cut outline but keep the sheet the
 * photo was printed on: its grain direction and its paper texture offset (BuiltPiece.seed).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../assets/assetStore', () => ({
  getAssetBitmap: async () => ({ width: 400, height: 300 }),
  getMaskData: async () => null,
}));

import { imagePaperSeed, imageSources, layerCutGrain, layerGrainAngle } from '../imageSources';
import { cutPiece } from '../../cut';
import { rasterizePiece } from '../rasterize';
import type { ImageLayer, PieceLook } from '../../model/types';
import type { PieceSource, SourceContext } from '../types';
import { lookFor } from '../../cut/__tests__/fixtures';

const MM = 300 / 25.4;

function layer(id: string): ImageLayer {
  return {
    id,
    kind: 'image',
    name: 'photo',
    visible: true,
    locked: false,
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: {},
    seed: 5,
    sourceAssetId: 'a1',
    maskAssetId: null,
    crop: { x: 0, y: 0, w: 400, h: 300 },
    sourceScale: 0.5,
  } as unknown as ImageLayer;
}

function ctx(look: PieceLook): SourceContext {
  return { project: {} as SourceContext['project'], style: {} as SourceContext['style'], pxPerMm: MM, buildScale: 1, look };
}

/** The source with a plain colour fill (node has no canvas for picture fills). */
async function source(l: ImageLayer, look: PieceLook): Promise<PieceSource> {
  const [s] = await imageSources(l, ctx(look));
  return { ...s, fill: { kind: 'color', color: '#c0392b' } };
}

describe('image sources: sheet vs cut seed', () => {
  it('keeps paperSeed and grain when the cut seed changes', async () => {
    const l = layer('img-1');
    const a = await source(l, lookFor('torn', 0.5, { seed: 11, marginMm: 2 }));
    const b = await source(l, lookFor('torn', 0.5, { seed: 12, marginMm: 2 }));
    expect(a.seed).not.toBe(b.seed); // the cut seed
    expect(a.paperSeed).toBe(b.paperSeed);
    expect(a.paperSeed).toBe(imagePaperSeed(l));
    expect(a.grainAngle).toBe(b.grainAngle);
    expect(a.grainAngle).toBe(layerGrainAngle('img-1', 'main'));
    // another layer: (usually) another sheet
    expect((await source(layer('img-2'), lookFor('torn', 0.5, { seed: 11 }))).paperSeed).not.toBe(a.paperSeed);
  });

  it('re-cut: new outline, same paper texture offset', async () => {
    const l = layer('img-1');
    const a = await source(l, lookFor('torn', 0.5, { seed: 11, marginMm: 2 }));
    const b = await source(l, lookFor('torn', 0.5, { seed: 12, marginMm: 2 }));
    const ca = cutPiece(a, MM), cb = cutPiece(b, MM);
    expect(JSON.stringify(ca.rings)).not.toBe(JSON.stringify(cb.rings));
    const pa = rasterizePiece(a, ca, MM), pb = rasterizePiece(b, cb, MM);
    expect(pa.seed).toBe(pb.seed);
    expect(pa.seed).toBe(imagePaperSeed(l));
  });

  it('the grain angle drives the cut (torn wander follows it)', async () => {
    const s = await source(layer('img-1'), lookFor('torn', 0.4, { seed: 11, marginMm: 2 }));
    const r0 = cutPiece({ ...s, grainAngle: 0 }, MM).rings;
    const r1 = cutPiece({ ...s, grainAngle: Math.PI / 2 }, MM).rings;
    const r0b = cutPiece({ ...s, grainAngle: 0 }, MM).rings;
    expect(JSON.stringify(r0)).toBe(JSON.stringify(r0b));
    expect(JSON.stringify(r0)).not.toBe(JSON.stringify(r1));
  });

  it('layer.grainAngle sets the cut grain; absent keeps the seed-derived grain', async () => {
    const look = lookFor('torn', 0.5, { seed: 11, marginMm: 2 });
    const base = layer('img-1');
    expect(layerCutGrain(base)).toBeUndefined();
    expect((await source(base, look)).grainAngle).toBe(layerGrainAngle('img-1', 'main'));
    // rotation / flip do not enter the piece-frame grain
    const set = { ...base, grainAngle: 0.4, transform: { ...base.transform, rotation: 1, flipX: true } } as ImageLayer;
    expect((await source(set, look)).grainAngle).toBeCloseTo(0.4, 12);
    const quarter = { ...base, grainAngle: Math.PI / 2 + 0.1 } as ImageLayer;
    expect((await source(quarter, look)).grainAngle).toBeCloseTo(0.1 - Math.PI / 2, 12);
    expect(layerCutGrain({ grainAngle: Number.NaN })).toBeUndefined();
  });

  it('sources without a paperSeed keep BuiltPiece.seed = seed (lettering, shapes, old behaviour)', async () => {
    const s = await source(layer('img-1'), lookFor('scissors', 0.5, { seed: 11 }));
    const plain: PieceSource = { ...s, paperSeed: undefined, grainAngle: undefined };
    const p = rasterizePiece(plain, cutPiece(plain, MM), MM);
    expect(p.seed).toBe(plain.seed);
  });
});
