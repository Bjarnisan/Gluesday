/**
 * Light realism harness scene (references/research/RENDER_REALISM.md section 6: RG1 to RG3).
 *   whitestack   loose white cards lying across each other, some lifted (after the layout of the REAL photo
 *                16/stack__scattered-white-cards-top-down): only light, contact and paper, no colour to hide behind.
 *                preset=<scene preset id>, style=<id>, paper=<id>, plus every common render parameter.
 */
import type { SceneFn } from '../main';
import type { PaperTypeId } from '../../model/types';
import { createProject, createShapeLayer } from '../../model/factory';
import { isScenePresetId, presetLighting } from '../../model/scene';
import { applySceneParams } from './render';

/** x, y (fraction of the card), rotation (rad), gap under the sheet (mm) */
const CARDS: readonly (readonly [number, number, number, number])[] = [
  [0.1, 0.7, 0.03, 0], [0.45, 0.62, -0.28, 0], [0.24, 0.13, -0.35, 0.4], [0.3, 0.32, 0.26, 0],
  [0.72, 0.18, -0.42, 0.2], [0.35, 0.98, 0.02, 0], [0.7, 0.72, 0.4, 0.3], [0.86, 0.42, -0.3, 0.6],
  [1.02, 0.78, 0.55, 1.6], [0.8, 0.98, -0.25, 0.2], [0.9, 0.0, 0.5, 3],
];

export const scenes: Record<string, SceneFn> = {
  whitestack(params) {
    const p = createProject({ styleId: params.get('style') ?? 'cutglue' });
    p.id = 'scene_whitestack';
    p.background = { ...p.background, color: '#f3f2ee' };
    const preset = params.get('preset');
    if (preset && isScenePresetId(preset)) p.lighting = presetLighting(preset);
    const W = p.canvas.widthPx;
    const H = p.canvas.heightPx;
    CARDS.forEach(([x, y, r, gap], i) => {
      const l = createShapeLayer(p, 'rect', '#f4f3ef');
      l.width = Math.round(W * 0.52);
      l.height = Math.round(W * 0.46);
      l.transform = { ...l.transform, x: W * x, y: H * y, rotation: r, scale: 1 };
      l.elevationMm = gap;
      l.seed = 10 + i;
      l.look = {
        cut: { ...l.look.cut, tool: 'knife', marginMm: 0, roughness: 0 },
        paper: { ...l.look.paper, type: (params.get('paper') as PaperTypeId | null) ?? 'cardstock', printMode: 'auto', wrinkle: 0, aging: 0 },
        glue: { ...l.look.glue, type: 'glue-stick', amount: 0.3, mess: 0, lift: 0.1 },
      };
      p.layers.push(l);
    });
    applySceneParams(p, params);
    return p;
  },
};
