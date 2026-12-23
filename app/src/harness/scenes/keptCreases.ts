/**
 * Pieces fetched back from the desk after they were crumpled into a ball (DOC-168, build/keptPiece.ts).
 *   kept-creases   three pieces, 60 x 45 mm: printer paper, tissue and red card, each crumpled once and flattened out.
 *                  seed=<n> (default 77) the crumple of each; plain=1: the same pieces never crumpled. Every common render
 *                  parameter (preset, surface, finish ...) as in render.ts.
 */
import type { SceneFn } from '../main';
import type { PaperTypeId } from '../../model/types';
import { createProject, createShapeLayer } from '../../model/factory';
import { applySceneParams } from './render';

const PIECES: { paper: PaperTypeId; color: string; x: number; y: number; r: number }[] = [
  { paper: 'printer', color: '#f4f3ef', x: 0.3, y: 0.27, r: -0.06 },
  { paper: 'tissue', color: '#3d7fc4', x: 0.7, y: 0.32, r: 0.08 },
  { paper: 'cardstock', color: '#b3262b', x: 0.5, y: 0.73, r: 0.03 },
];

export const scenes: Record<string, SceneFn> = {
  'kept-creases'(params) {
    const p = createProject({ styleId: params.get('style') ?? 'cutglue' });
    p.id = 'kept_creases';
    const ppm = p.canvas.dpi / 25.4;
    p.canvas = { ...p.canvas, widthPx: Math.round(148 * ppm), heightPx: Math.round(105 * ppm) };
    const seed = parseInt(params.get('seed') ?? '77', 10);
    PIECES.forEach((q, i) => {
      const l = createShapeLayer(p, 'rect', q.color);
      l.width = Math.round(60 * ppm);
      l.height = Math.round(45 * ppm);
      l.transform = { ...l.transform, x: p.canvas.widthPx * q.x, y: p.canvas.heightPx * q.y, rotation: q.r, scale: 1 };
      l.seed = 60 + i;
      l.look = { ...l.look, cut: { ...l.look.cut, marginMm: 0 }, paper: { ...l.look.paper, type: q.paper, wrinkle: 0, aging: 0 } };
      if (params.get('plain') !== '1') l.fromDesk = { v: 1, creased: seed + i };
      p.layers.push(l);
    });
    applySceneParams(p, params);
    return p;
  },
};
