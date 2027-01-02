/**
 * Three cards on which hands should show (NFR: marks of making), at any level. RENDERED pictures only.
 *   making-marks  &card=pot|tree|snowman  &skill=0..1 (Daycare 0, Kindergarten 0.25, Weekend crafter 0.5, Master 0.75)  &before=1: a card from before the marks
 *     &as=standard|photo|close  &px  &samples  &ax &ay &span &tilt &yaw (close: where it looks, how wide, how low)  &glue=pva|glue-stick|none  &handling
 */
import type { SceneFn } from '../main';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import type { GlueTypeId, Project, ShapeKind, Vec2 } from '../../model/types';

const DPI = 300, mm = (v: number): number => (v * DPI) / 25.4;
export const MARK_CARDS = ['pot', 'tree', 'snowman'] as const;
export type MarkCard = (typeof MARK_CARDS)[number];

export function markCard(which: MarkCard, o: { skill: number; before?: boolean; glue?: GlueTypeId; handling?: number; mess?: number }): Project {
  const wide = which === 'pot';
  const p = createProject({ styleId: 'kindergarten', name: { pot: 'Flower pot', tree: 'Tree of strips', snowman: 'Snowman' }[which], sizeMm: wide ? { w: 127, h: 127 } : { w: 127, h: 178 }, dpi: DPI });
  p.id = `p_marks_${which}`;
  p.pieceDefaults = { skill: o.skill, glueType: o.glue ?? 'pva' };
  const card = { pot: '#f3ecd9', tree: '#7a1c20', snowman: '#3f78b5' }[which];
  p.background = { ...p.background, color: card, imageAssetId: null, overEdge: 'out', paper: { ...p.background.paper, type: which === 'pot' ? 'cardstock' : 'construction', tint: null } };
  if (o.handling !== undefined) p.finish = { ...p.finish, handling: o.handling };
  let n = 0;
  const add = (shape: ShapeKind, color: string, x: number, y: number, w: number, h: number, turn = 0, points?: Vec2[]): void => {
    const l = createShapeLayer(p, shape, color);
    n++;
    l.id = `${which}${n}`;
    l.seed = 1000 * (MARK_CARDS.indexOf(which) + 1) + 37 * n;
    l.width = Math.round(mm(w));
    l.height = Math.round(mm(h));
    if (points) l.points = points.map(([a, b]) => [mm(a), mm(b)]);
    l.transform = { ...l.transform, x: mm(x), y: mm(y), rotation: turn };
    if (o.mess !== undefined) l.look = { ...l.look, glue: { ...l.look.glue, mess: o.mess } };
    p.layers.push(l);
  };
  const BLACK = '#1d1b1c';
  if (which === 'pot') {
    // (a light sheet framed in black paper, as on the real card the owner named)
    add('rect', BLACK, 63.5, 8, 119, 9, 0.006);
    add('rect', BLACK, 63.5, 119, 119, 9, -0.008);
    add('rect', BLACK, 8, 63.5, 9, 104, 0.005);
    add('rect', BLACK, 119, 63.5, 9, 104, -0.006);
    for (const [x, turn, h] of [[46, -0.16, 42], [63, 0.02, 50], [81, 0.18, 40]] as const) add('rect', '#3c7a3a', x, 62, 3.2, h, turn);
    add('leaf', '#4c8f45', 55, 70, 9, 16, -0.9);
    add('leaf', '#4c8f45', 73, 68, 9, 16, 0.9);
    add('flower', '#c9312f', 41, 41, 24, 24, 0.2);
    add('flower', '#e9b93a', 64, 32, 26, 26, 0);
    add('flower', '#7a4a9c', 87, 42, 24, 24, -0.3);
    for (const [x, y] of [[41, 41], [64, 32], [87, 42]] as const) add('circle', BLACK, x, y, 7, 7);
    add('polygon', '#a5532f', 63.5, 95, 40, 28, 0.01, [[-20, -14], [20, -14], [14, 14], [-14, 14]]);
    add('rect', '#8c4325', 63.5, 81, 46, 8, -0.015);
  } else if (which === 'tree') {
    add('rect', '#5b3a22', 63.5, 146, 11, 18, 0.02);
    for (let i = 0; i < 9; i++) add('rect', i % 2 ? '#2f6b35' : '#4f8f3f', 63.5 + [1, -1.5, 0.5, 1.5, -1, 0, 1, -0.5, 0.5][i]!, 133 - i * 11, 84 - i * 8.6, 8, [0.01, -0.02, 0.015, -0.01, 0.03, -0.02, 0.01, 0.02, -0.03][i]!);
    add('star', '#f0c63d', 64, 31, 19, 19, 0.1);
  } else {
    add('cloud', '#f6f4ee', 63.5, 160, 118, 34, 0);
    add('circle', '#f8f6f1', 63.5, 125, 58, 56);
    add('circle', '#f8f6f1', 64.5, 84, 42, 40);
    add('circle', '#f8f6f1', 63, 54, 30, 29);
    add('rect', BLACK, 63, 40, 34, 4.5, -0.04);
    add('rect', BLACK, 63.5, 30, 20, 19, -0.03);
    add('rect', '#c4302e', 64, 68, 33, 6, 0.05);
    add('polygon', '#e5792b', 68, 56, 13, 5, 0.05, [[-6, -2.4], [6.5, 0.4], [-6, 2.4]]);
    for (const [x, y] of [[57.5, 50], [67, 49.5], [64, 79], [64.5, 88], [63.5, 97]] as const) add('circle', BLACK, x, y, 3.6, 3.6);
    for (const [x, y] of [[20, 30], [102, 24], [28, 70], [106, 74], [18, 108], [110, 116]] as const) add('snowflake', '#f6f4ee', x, y, 13, 13, x);
  }
  if (which === 'tree') {
    const t = createTextLayer(p, 'JOY');
    t.id = 'tree-text';
    t.seed = 4242;
    t.sizeMm = 13;
    t.transform = { ...t.transform, x: mm(104), y: mm(163), rotation: -0.05 };
    p.layers.push(t);
  }
  if (o.before) delete (p as { markedAs?: number }).markedAs;
  return p;
}

const num = (q: URLSearchParams, k: string, d: number): number => (q.get(k) === null ? d : parseFloat(q.get(k)!));

export const scenes: Record<string, SceneFn> = {
  async 'making-marks'(q) {
    const as = q.get('as') ?? 'standard', p = markCard((q.get('card') as MarkCard | null) ?? 'pot', { skill: num(q, 'skill', 0.25), before: q.get('before') === '1', ...(q.get('glue') ? { glue: q.get('glue') as GlueTypeId } : {}), ...(q.get('handling') ? { handling: num(q, 'handling', 0.25) } : {}), ...(q.get('mess') ? { mess: num(q, 'mess', 0) } : {}) });
    if (as !== 'photo' && as !== 'close') return [{ label: '', project: p }];
    const { openStudio } = await import('../../raytrace/photo/session');
    const { ANGLES } = await import('../../raytrace/photo/camera');
    const studio = await openStudio(p), flat = ANGLES.find((a) => a.id === 'card')!, width = Math.round(num(q, 'px', 900)), height = Math.round(width * (as === 'photo' ? p.canvas.heightPx / p.canvas.widthPx : 0.7));
    const close = { ...ANGLES.find((a) => a.id === 'close')!, yaw: num(q, 'yaw', -14), tilt: num(q, 'tilt', 50), at: [num(q, 'ax', 0.4), num(q, 'ay', 0.4)] as [number, number], span: num(q, 'span', 0.5), blur: 0.0008 };
    const px = await studio.take(as === 'photo' ? flat : close, { width, height, samples: Math.round(num(q, 'samples', 10)) }, {});
    studio.close();
    const c = Object.assign(document.createElement('canvas'), { width: px.width, height: px.height, id: 'photo' });
    c.style.cssText = 'display:block;margin:10px';
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    document.getElementById('stage')!.appendChild(c);
    return [];
  },
};
