/**
 * What the build bakes into a piece from its place on the sheet follows the layer id, not layer.seed (which copies keep):
 * handmade paper (papermill/maps.ts) and pencil / crayon marks on the paper's tooth (marks/media.ts).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { HandSheet, Project, ShapeLayer } from '../../model/types';
import rasterizeSrc from '../rasterize.ts?raw';
import jobsSrc from '../pieceJobs.ts?raw';
import handlerSrc from '../worker/handler.ts?raw';

/** Which seed each handmade-paper call got, per piece rect. */
const seeds: { what: 'albedo' | 'relief'; seed: number }[] = [];
vi.mock('../../papermill/maps', async (orig) => {
  const m = await orig<typeof import('../../papermill/maps')>();
  return {
    ...m,
    sheetAlbedo: (...a: Parameters<typeof m.sheetAlbedo>) => void seeds.push({ what: 'albedo', seed: a[7] }),
    sheetRelief: (...a: Parameters<typeof m.sheetRelief>) => void seeds.push({ what: 'relief', seed: a[7] }),
  };
});

type EngineModule = typeof import('../../engine/Engine');
let E: EngineModule;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
});

const SHEET: HandSheet = { id: 'hs-1', seed: 5, skill: 0.5, ground: '#d9ccb4', flecks: [], x: 0, y: 0 };

/** Squares of one handmade sheet with ONE layer.seed and cut seed, as copies have; each its own id. */
function card(ids: string[], cardId = 'spot-build-test'): Project {
  const p = createProject({ dpi: 100 });
  p.id = cardId;
  p.sheets = { v: 1, list: [SHEET] };
  p.layers = ids.map((id, i) => {
    const l = createShapeLayer(p, 'rect', '#b48c64') as ShapeLayer;
    l.id = id;
    l.seed = 4242;
    l.transform = { ...l.transform, x: ((i + 0.5) / ids.length) * p.canvas.widthPx, y: 0.5 * p.canvas.heightPx, rotation: 0, scale: 0.3 };
    l.look = { ...l.look, cut: { ...l.look.cut, seed: 7 }, paper: { ...l.look.paper, type: 'handmade', sheetId: SHEET.id } };
    return l;
  });
  return p;
}

/** The places on the sheet, per layer (a build may run twice when it starts with a quick preview). */
async function sheetSeeds(p: Project): Promise<number[]> {
  const per: number[] = [];
  for (const l of p.layers) {
    seeds.length = 0;
    await E.engine.builder.ensure(p, l);
    const albedo = new Set(seeds.filter((s) => s.what === 'albedo').map((s) => s.seed)), relief = new Set(seeds.filter((s) => s.what === 'relief').map((s) => s.seed));
    // colour and relief of one piece come from one place
    expect([...albedo]).toHaveLength(1);
    expect([...relief]).toEqual([...albedo]);
    per.push(...albedo);
  }
  return per;
}

describe('the build places a piece on its sheet by its layer id', { timeout: 60000 }, () => {
  it('copies of a piece of handmade paper are cut from other places of the sheet, the same after a reload', async () => {
    const [a, b] = await sheetSeeds(card(['hm-a', 'hm-b']));
    expect(a).not.toBe(b);
    // (read back: another card id only makes the builder build them again, the place stays)
    expect(await sheetSeeds(card(['hm-a', 'hm-b'], 'spot-build-test-reloaded'))).toEqual([a, b]);
  });

  it('pencil and crayon follow the tooth of the place they lie on (the tooth is baked on a canvas: not in this test, see the pictures)', () => {
    // rasterize hands the marks the spot Standard draws the tooth at, and the workers get the layer id
    expect(rasterizeSrc).toMatch(/applyMarks\([^;]*paperSpot\(src\.layerId, src\.key\)/);
    expect(jobsSrc).toMatch(/layerId: src\.layerId,/);
    expect(handlerSrc).toMatch(/layerId: w\.layerId,/);
  });
});
