/**
 * A card of 150 pieces for counting what the page does (pageWork.test.tsx, and app/tests/perf/pagework.mjs in the browser): every kind of
 * piece, six groups, tape that holds pieces, fixed ids and seeds, so the same card every time and everywhere. `s149` lies on top of all,
 * alone, in the middle of the card; `s148` beside it.
 */
import { createCraftLayer } from '../../../craftbox/model';
import { createGlitterLayer } from '../../../glitter/model';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import type { AssetMeta, CraftKind, Layer, Project, ShapeKind } from '../../../model/types';

export const CROWDED_PHOTO = 'a_crowded_photo';
/** Two pieces in no group, on top. */
export const TOP = 's149', BESIDE = 's148';
export const GROUPS = 6, PER_GROUP = 15;

export function crowdedCard(): Project {
  const p = createProject({ name: 'Crowded' });
  p.id = 'p_crowded';
  const W = p.canvas.widthPx, H = p.canvas.heightPx;
  let s = 11;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  p.assets[CROWDED_PHOTO] = { id: CROWDED_PHOTO, kind: 'source', name: 'photo', mime: 'image/png', createdAt: 0, width: 400, height: 300 } as AssetMeta;
  const shapes: ShapeKind[] = ['star', 'heart', 'circle', 'rect'], crafts: CraftKind[] = ['button', 'eyes', 'cotton', 'pompom'], colours = ['#2f7d4f', '#c9a227', '#b3202a', '#2a4d8f', '#e8dfc8'];
  const make = (i: number, x: number, y: number): Layer => {
    const kind = i >= 148 ? 0 : i % 15;
    if (kind === 1 || kind === 6) return createImageLayer(p, { sourceAssetId: CROWDED_PHOTO, maskAssetId: null, crop: { x: 20, y: 20, w: 300, h: 220 }, fitFraction: 0.15 });
    if (kind === 2) return createTextLayer(p, ['Merry', 'and a happy', 'new year'][i % 3]);
    if (kind === 3) return createTextLayer(p, `Word ${i}`);
    if (kind === 4 || kind === 9) return { ...createTapeLayer(p, x, y, (rnd() - 0.5) * 3), tape: (['clear', 'masking', 'washi'] as const)[i % 3], lengthMm: 25, widthMm: 12, holds: { v: 1, ids: [`s${i - 1}`], card: i % 2 === 0 } };
    if (kind === 5) return { ...createGlueLayer(p), glue: i % 2 ? 'hot-glue' : 'pva', strokes: [{ widthMm: 5, points: [[x, y], [x + W * 0.05, y + H * 0.02], [x + W * 0.1, y]] }] };
    if (kind === 7) return createCraftLayer(crafts[i % 4], x, y);
    if (i === 40) return createGlitterLayer(p);
    return createShapeLayer(p, shapes[i % 4], colours[i % 5]);
  };
  for (let i = 0; i < 150; i++) {
    // (the two on top stand clear of the rest: the others keep to the upper half)
    const x = i === 149 ? W * 0.5 : i === 148 ? W * 0.15 : W * (0.06 + 0.88 * rnd()), y = i >= 148 ? H * 0.8 : H * (0.05 + 0.5 * rnd());
    const l = make(i, x, y);
    l.id = `s${i}`;
    l.name = `${l.name} ${i}`;
    l.seed = 9000 + i;
    if (l.kind !== 'glue' && l.kind !== 'glitter') l.transform = { ...l.transform, x, y, ...(l.kind === 'tape' ? {} : { rotation: (rnd() - 0.5) * 0.6 }), ...(l.kind === 'shape' ? { scale: i >= 148 ? 0.5 : 0.25 } : {}) };
    p.layers.push(l);
  }
  const list = Array.from({ length: GROUPS }, (_, g) => ({ id: `g${g}`, name: `Group ${g + 1}`, visible: g !== 4, locked: g === 5 }));
  p.groups = { v: 1, list, parent: Object.fromEntries(list.flatMap((g, n) => Array.from({ length: PER_GROUP }, (_, k) => [`s${n * (PER_GROUP + 5) + k}`, g.id]))) };
  p.pieceDefaults = { skill: 0.5, glueType: 'glue-stick' };
  return p;
}
