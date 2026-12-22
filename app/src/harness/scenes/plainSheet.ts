/**
 * A plain sheet of paper (RND-179): nothing on it, so there is nothing to hide behind.
 *   sheet   a bare card. paper=<PaperTypeId>, w, h (mm), bg=<hex>, seed=<n>, skill=<0..1> and every common render parameter
 *           (preset, surface, finish, handling, uneven ...). surface=<kind>: on a table. pieces=1: some white pieces glued on.
 */
import type { SceneFn } from '../main';
import type { PaperTypeId, Project, SurfaceKind } from '../../model/types';
import { createProject, createShapeLayer } from '../../model/factory';
import { getPaperType } from '../../model/papers';
import { applySceneParams } from './render';

const num = (p: URLSearchParams, k: string, d: number): number => {
  const v = parseFloat(p.get(k) ?? '');
  return Number.isFinite(v) ? v : d;
};

/** x, y (of the card), width, height (of the card), turn. */
const PIECES = [[0.32, 0.24, 0.42, 0.26, -0.1], [0.68, 0.45, 0.5, 0.22, 0.14], [0.36, 0.74, 0.55, 0.3, 0.05]];

export const scenes: Record<string, SceneFn> = {
  sheet(params) {
    const p = createProject({ styleId: params.get('style') ?? 'cutglue' });
    // (a card's shape follows its id: the same seed is the same sheet, whatever else the address says)
    p.id = `sheet_${params.get('seed') ?? 1}`;
    const paper = (params.get('paper') as PaperTypeId | null) ?? 'cardstock';
    const ppm = p.canvas.dpi / 25.4;
    p.canvas = { ...p.canvas, widthPx: Math.round(num(params, 'w', 127) * ppm), heightPx: Math.round(num(params, 'h', 178) * ppm) };
    const tint = params.get('bg') ?? (paper === 'cardstock' ? p.background.color : getPaperType(paper).baseColor);
    p.background = { ...p.background, color: tint, paper: { ...p.background.paper, type: paper, tint } };
    const skill = num(params, 'skill', 0.5);
    p.pieceDefaults = { ...p.pieceDefaults, skill } as Project['pieceDefaults'];
    if (params.get('pieces') === '1') {
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      PIECES.forEach(([x, y, w, h, r], i) => {
        const l = createShapeLayer(p, 'rect', '#f4f3ef');
        l.width = Math.round(W * w);
        l.height = Math.round(H * h);
        l.transform = { ...l.transform, x: W * x, y: H * y, rotation: r, scale: 1 };
        l.seed = 40 + i;
        const type = (params.get('ppaper') as PaperTypeId | null) ?? paper;
        l.look = { ...l.look, cut: { ...l.look.cut, skill, marginMm: 0 }, paper: { ...l.look.paper, type, wrinkle: 0, aging: 0 } };
        p.layers.push(l);
      });
    }
    const finish = params.get('finish') as Project['finish']['mode'] | null;
    if (finish) p.finish = { ...p.finish, mode: finish, capture: undefined, vignette: 0, grain: 0 };
    const surface = params.get('surface') as SurfaceKind | null;
    if (surface) {
      p.finish = { ...p.finish, showSurface: true };
      p.background = { ...p.background, surface };
    }
    applySceneParams(p, params);
    return p;
  },
};
