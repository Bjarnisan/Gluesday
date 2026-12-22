/** Craft box: buttons, googly eyes, cotton wool and yarn among paper pieces. */
import type { SceneFn } from '../main';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import type { CraftKind, CraftLayer, Project, ShapeKind } from '../../model/types';
import { createCraftLayer } from '../../craftbox/model';

function card(params: URLSearchParams): Project {
  const p = createProject({ styleId: params.get('style') ?? 'diorama' });
  const az = params.get('az');
  if (az) p.lighting = { ...p.lighting, azimuthDeg: +az, elevationDeg: +(params.get('el') ?? 30), rig: undefined };
  p.background.color = params.get('bg') ?? '#f4efe2';
  return p;
}

function shape(p: Project, kind: ShapeKind, color: string, x: number, y: number, scale: number) {
  const s = createShapeLayer(p, kind, color);
  s.transform = { ...s.transform, x: p.canvas.widthPx * x, y: p.canvas.heightPx * y, scale, rotation: 0 };
  p.layers.push(s);
}

/** A craft thing at (x, y), fractions of the card; a line's points are fractions of the card too. */
function thing(p: Project, craft: CraftKind, skill: number, seed: number, x: number, y: number, sizeMm: number, extra: Partial<Pick<CraftLayer, 'color' | 'yarn'>> = {}, line?: [number, number][]): void {
  const W = p.canvas.widthPx, H = p.canvas.heightPx;
  const at = line ? line.reduce((a, q) => [a[0] + q[0] / line.length, a[1] + q[1] / line.length], [0, 0]) : [x, y];
  const l = createCraftLayer(craft, W * at[0], H * at[1], { sizeMm, seed, ...extra, ...(line ? { path: line.map(([u, v]) => [W * (u - at[0]), H * (v - at[1])] as [number, number]) } : {}) });
  l.look = { cut: { skill } };
  p.layers.push(l);
}

export const scenes: Record<string, SceneFn> = {
  /** A whole card: paper pieces with the craft box things among them. */
  craftcard(params) {
    const p = card(params);
    const H = p.canvas.heightPx;
    const skill = parseFloat(params.get('skill') ?? '0.5');
    shape(p, 'tree', '#2f6b45', 0.3, 0.47, 1.45);
    thing(p, 'cotton', skill, 34, 0, 0, 24, {}, [[0.09, 0.745], [0.3, 0.725], [0.55, 0.755], [0.72, 0.735], [0.91, 0.75]]);
    thing(p, 'yarn', skill, 72, 0, 0, 1.6, { color: '#d0a63a' }, [[0.19, 0.44], [0.27, 0.485], [0.36, 0.475], [0.42, 0.43]]);
    thing(p, 'yarn', skill, 93, 0, 0, 1.6, { color: '#d0a63a', yarn: 'cord' }, [[0.14, 0.555], [0.24, 0.615], [0.35, 0.615], [0.46, 0.56]]);
    thing(p, 'button', skill, 43, 0.29, 0.385, 8.5, { color: '#c4352f' });
    thing(p, 'button', skill, 52, 0.385, 0.545, 9.5, { color: '#e6dcc2' });
    thing(p, 'button', skill, 36, 0.215, 0.545, 7.5, { color: '#2f5f9e' });
    shape(p, 'circle', '#b3242c', 0.72, 0.37, 1.0);
    thing(p, 'yarn', skill, 107, 0, 0, 1.8, { color: '#a8262c' }, [[0.62, 0.035], [0.66, 0.12], [0.72, 0.205], [0.725, 0.262]]);
    thing(p, 'cotton', skill, 108, 0, 0, 25, {}, [[0.625, 0.4], [0.66, 0.455], [0.72, 0.475], [0.78, 0.455], [0.815, 0.4]]);
    thing(p, 'eyes', skill, 100, 0.72, 0.335, 8.5);
    shape(p, 'star', '#e8b23a', 0.3, 0.17, 0.45);
    thing(p, 'button', skill, 79, 0.3, 0.175, 10, { color: '#ece8de' });
    const t = createTextLayer(p, 'GOD JUL');
    t.transform = { ...t.transform, y: H * 0.89 };
    p.layers.push(t);
    return p;
  },

  /** Each thing alone, large: careful above, careless below. */
  craftthings(params) {
    const p = card(params);
    p.background.color = params.get('bg') ?? '#7d93a8';
    [0.95, 0.15].forEach((skill, row) => {
      const y = 0.08 + row * 0.46;
      thing(p, 'button', skill, 3 + row * 11, 0.17, y + 0.04, 16, { color: '#c4352f' });
      thing(p, 'button', skill, 4 + row * 11, 0.4, y + 0.04, 13, { color: '#ece8de' });
      thing(p, 'eyes', skill, 5 + row * 11, 0.74, y + 0.04, 13);
      thing(p, 'cotton', skill, 6 + row * 11, 0.27, y + 0.22, 34);
      thing(p, 'yarn', skill, 7 + row * 11, 0, 0, 3, { color: '#b3262c' }, [[0.53, y + 0.17], [0.6, y + 0.12], [0.68, y + 0.17], [0.76, y + 0.21], [0.85, y + 0.17], [0.9, y + 0.11]]);
      thing(p, 'yarn', skill, 8 + row * 11, 0, 0, 2.4, { color: '#2f6b45', yarn: 'cord' }, [[0.53, y + 0.29], [0.62, y + 0.25], [0.72, y + 0.3], [0.82, y + 0.31], [0.9, y + 0.24]]);
    });
    return p;
  },
};
