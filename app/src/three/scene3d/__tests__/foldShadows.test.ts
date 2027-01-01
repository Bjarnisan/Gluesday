/** The trial of three/foldShadows.ts: off, a crumpled card is the scene it was; on, the shadow maps reach over its ridges and it brings its folds along. */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { creaseMeta } from '../../../crumple/apply';
import { encodeSheet } from '../../../crumple/format';
import { creaseHeights, type CreaseHeights } from '../../../crumple/heights';
import { startBake } from '../../../crumple/maps';
import { CREASE_MIME } from '../../../crumple/record';
import { makeSheet } from '../../../crumple/sim';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D } from '..';
import { ridgesOf } from '../../foldShadows';

const on = (v?: boolean): void => void ((globalThis as { __foldShadows?: boolean }).__foldShadows = v);
let renderInput: (p: Project) => RenderInput, card: Project;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  renderInput = (p) => E.engine.renderInput(p);
  const p = createProject({ dpi: 100 }), W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  // a sheet with one long ridge, 6 mm high, that leans to one side
  const s = makeSheet(W, H, 4, 1), N = s.mat.length / 2, n = s.bend.length / 4, z = new Float32Array(N);
  for (let i = 0; i < N; i++) z[i] = Math.max(0, 6 - Math.abs(s.mat[i * 2] - 10) * 0.4) + 0.5 * Math.sin(s.mat[i * 2 + 1] / 20);
  const bytes = encodeSheet({ ...s, z, off: new Float32Array(N * 2), peak: new Float32Array(n), rest: new Float32Array(n), core: { w: 1, h: 1, data: new Uint8Array(1) } });
  await startBake('cr_ridge', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }));
  p.layers = [];
  p.assets = { cr_ridge: creaseMeta('cr_ridge', 1) };
  card = { ...p, crease: { v: 1, sheets: ['cr_ridge'], relief: 1, at: {} } as unknown as Project['crease'] };
}, 120_000);
afterEach(() => on(undefined));

const highest = (p: Project): number => buildScene3D(renderInput(p)).sheets[0].mesh.position.reduce((m, v, k) => (k % 3 === 2 ? Math.max(m, v) : m), 0);

describe('folds of a crumpled card that throw shadows in 3D paper', { timeout: 120_000 }, () => {
  it('off, as it is without asking: the maps begin at the flat card, as before', () => {
    const s = buildScene3D(renderInput(card));
    expect(highest(card)).toBeGreaterThan(4);
    expect(s.topMm).toBe(s.cardThicknessMm);
    expect(s.ridges).toBeUndefined();
    expect(s.sheets.some((q) => q.ridged)).toBe(false);
  });

  it('on: the maps begin over the highest ridge, and the card has its folds with it', () => {
    on(true);
    const s = buildScene3D(renderInput(card));
    expect(s.topMm).toBeCloseTo(highest(card), 5);
    expect(s.sheets[0].ridged).toBe(true);
    expect(s.ridges!.w * s.ridges!.cell).toBeGreaterThanOrEqual(s.widthMm);
  });

  it('on: a piece that was crumpled with the card has them too, one glued on since has not; a flat card is left alone', () => {
    on(true);
    const [a, b] = ['star', 'circle'].map((k, i) => ({ ...createShapeLayer(card, k as 'star'), id: `p${i}` })), at = { p0: { ...a.transform } };
    const s = buildScene3D(renderInput({ ...card, layers: [a, b], crease: { ...card.crease!, at } }));
    const of = (id: string): unknown[] => [...new Set(s.sheets.filter((q) => q.layerId === id && q.kind === 'paper').map((q) => q.ridged))];
    // (the pieces are cut beside the page: only what is there can be asked)
    for (const [id, want] of [['p0', true], ['p1', undefined]] as const) if (of(id).length) expect(of(id), id).toEqual([want]);
    const flat = buildScene3D(renderInput({ ...card, crease: undefined }));
    expect([flat.ridges, flat.sheets[0].ridged]).toEqual([undefined, undefined]);
  });

  it('the slopes are those of the heights, also of a page seen from behind', () => {
    for (const page of [undefined, 'back'] as const) {
      const p = page ? ({ ...card, opening: { fold: 'side', open: page, parked: {} } } as unknown as Project) : card, h = creaseHeights(p) as CreaseHeights;
      let far = 0, n = 0;
      for (let y = 20; y < 150; y += 7.3) for (let x = 12; x < 115; x += 3.1) {
        const [gx, gy] = h.slope!(x, y), e = 0.6, dx = (h.at(x + e, y) - h.at(x - e, y)) / (2 * e), dy = (h.at(x, y + e) - h.at(x, y - e)) / (2 * e);
        far += Math.abs(gx - dx) + Math.abs(gy - dy);
        n++;
      }
      expect(far / n, String(page)).toBeLessThan(0.05);
      const r = ridgesOf(h, 127, 177.8), i = 4 * (300 * r.w + 100), [gx, gy] = h.slope!(100.5 * r.cell, 300.5 * r.cell);
      expect([r.data[i], r.data[i + 1], r.data[i + 2]].map((v) => v.toFixed(4))).toEqual([gx, -gy, h.at(100.5 * r.cell, 300.5 * r.cell)].map((v) => v.toFixed(4)));
    }
  });
});
