/** EXPERIMENT (craft box): buttons, googly eyes, cotton wool and yarn among paper pieces. */
import type { SceneFn } from '../main';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import type { Project, ShapeKind } from '../../model/types';
import type { CraftItem } from '../../craftbox/model';

function card(params: URLSearchParams): Project {
  const p = createProject({ styleId: params.get('style') ?? 'diorama' });
  const az = params.get('az');
  if (az) p.lighting = { ...p.lighting, azimuthDeg: +az, elevationDeg: +(params.get('el') ?? 30), rig: undefined };
  p.background.color = params.get('bg') ?? '#f4efe2';
  return p;
}

function shape(p: Project, kind: ShapeKind, color: string, x: number, y: number, scale: number, rotation = 0) {
  const s = createShapeLayer(p, kind, color);
  s.transform = { ...s.transform, x: p.canvas.widthPx * x, y: p.canvas.heightPx * y, scale, rotation };
  p.layers.push(s);
  return s;
}

/** Points given as fractions of the card. */
const line = (p: Project, pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [p.canvas.widthPx * x, p.canvas.heightPx * y]);

export const scenes: Record<string, SceneFn> = {
  /** A whole card: paper pieces with the craft-box things among them. */
  craftcard(params) {
    const p = card(params);
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    const skill = parseFloat(params.get('skill') ?? '0.5');
    const item = (id: string, kind: CraftItem['kind'], x: number, y: number, sizeMm: number, extra: Partial<CraftItem> = {}): CraftItem => ({
      id, kind, x: W * x, y: H * y, sizeMm, seed: id.length * 7 + Math.round(x * 100), skill, ...extra,
    });
    // (the harness renames layers to l0, l1, ... in order: harness/determinism.ts)
    const tree = 'l0', red = 'l1', star = 'l2';
    shape(p, 'tree', '#2f6b45', 0.3, 0.47, 1.45);
    shape(p, 'circle', '#b3242c', 0.72, 0.37, 1.0);
    shape(p, 'star', '#e8b23a', 0.3, 0.17, 0.45);
    const t = createTextLayer(p, 'GOD JUL');
    t.transform = { ...t.transform, y: H * 0.89 };
    p.layers.push(t);
    p.craft = [
      item('snow', 'cotton', 0.34, 0.73, 24, { path: line(p, [[0.09, 0.745], [0.3, 0.725], [0.55, 0.755], [0.72, 0.735], [0.91, 0.75]]), after: tree }),
      item('garland', 'yarn', 0.3, 0.5, 1.5, { color: '#c8a23c', path: line(p, [[0.19, 0.44], [0.27, 0.485], [0.36, 0.475], [0.42, 0.43]]), after: tree }),
      item('garland2', 'yarn', 0.3, 0.6, 1.5, { color: '#c8a23c', path: line(p, [[0.14, 0.555], [0.24, 0.615], [0.35, 0.615], [0.46, 0.56]]), after: tree }),
      item('b1', 'button', 0.29, 0.385, 8.5, { color: '#c4352f', after: tree }),
      item('b2', 'button', 0.385, 0.545, 9.5, { color: '#d9caa8', after: tree }),
      item('b3', 'button', 0.215, 0.545, 7.5, { color: '#2f5f9e', after: tree }),
      item('string', 'yarn', 0.72, 0.2, 1.7, { color: '#a8262c', path: line(p, [[0.62, 0.035], [0.66, 0.12], [0.72, 0.205], [0.725, 0.262]]), after: red }),
      item('beard', 'cotton', 0.72, 0.435, 25, { path: line(p, [[0.625, 0.4], [0.66, 0.455], [0.72, 0.475], [0.78, 0.455], [0.815, 0.4]]), after: red }),
      item('eyes', 'eyes', 0.72, 0.335, 8.5, { after: red }),
      item('starbtn', 'button', 0.3, 0.175, 10, { color: '#d6cfbd', after: star }),
    ];
    return p;
  },

  /** Each thing alone, large, on a mid coloured card: careful above, careless below. */
  craftthings(params) {
    const p = card(params);
    p.background.color = params.get('bg') ?? '#7d93a8';
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    const items: CraftItem[] = [];
    [0.9, 0.15].forEach((skill, row) => {
      const y = 0.08 + row * 0.46;
      const item = (id: string, kind: CraftItem['kind'], x: number, dy: number, sizeMm: number, extra: Partial<CraftItem> = {}) =>
        items.push({ id: id + row, kind, x: W * x, y: H * (y + dy), sizeMm, seed: 3 + row * 11 + items.length, skill, ...extra });
      item('b', 'button', 0.17, 0.04, 16, { color: '#c4352f' });
      item('b2', 'button', 0.4, 0.04, 13, { color: '#d9caa8' });
      item('e', 'eyes', 0.74, 0.04, 13);
      item('c', 'cotton', 0.27, 0.21, 34);
      item('y', 'yarn', 0.7, 0.2, 2.6, { color: '#b3262c', path: line(p, [[0.53, y + 0.2], [0.6, y + 0.14], [0.68, y + 0.21], [0.76, y + 0.29], [0.85, y + 0.23], [0.9, y + 0.14]]) });
    });
    p.craft = items;
    return p;
  },
};
