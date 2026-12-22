/**
 * EXPERIMENT (crumple it): the card that gets crumpled, printed flat by the ordinary renderer, plus one render with each
 * piece group hidden (the difference is that group's footprint in the sheet). Used by scripts/crumple-film.mjs only.
 */
import type { SceneFn } from '../main';
import type { Layer, Project, ShapeKind } from '../../model/types';
import { createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import { captureFromLegacy } from '../../model/capture';

/** Piece groups in the order the film script reads them (after the full card). */
export const CRUMPLE_GROUPS = ['loose', 'tape', 'tree', 'small', 'title'] as const;

function build(): { p: Project; group: Map<Layer, string> } {
  const p = createProject({ styleId: 'cutglue' });
  p.id = 'scene_crumple';
  p.background = { ...p.background, color: '#8f2b2a', paper: { ...p.background.paper, type: 'cardstock' } };
  p.finish = { ...p.finish, showSurface: false, mode: 'clean', vignette: 0, grain: 0, capture: captureFromLegacy({ mode: 'clean', vignette: 0, grain: 0 }) };
  const W = p.canvas.widthPx;
  const H = p.canvas.heightPx;
  const group = new Map<Layer, string>();
  const shape = (g: string, kind: ShapeKind, color: string, x: number, y: number, w: number, h: number, rot = 0, seed = 1) => {
    const l = createShapeLayer(p, kind, color);
    l.width = Math.round(W * w);
    l.height = Math.round(W * h);
    l.transform = { ...l.transform, x: W * x, y: H * y, rotation: rot };
    l.seed = seed;
    p.layers.push(l);
    group.set(l, g);
    return l;
  };
  shape('tree', 'tree', '#2f6b3f', 0.5, 0.45, 0.72, 0.82, -0.02, 3);
  shape('small', 'circle', '#d8452f', 0.41, 0.44, 0.095, 0.095, 0, 5);
  shape('small', 'circle', '#e9b63c', 0.59, 0.52, 0.1, 0.1, 0, 6);
  shape('small', 'circle', '#4a78a8', 0.46, 0.6, 0.085, 0.085, 0, 7);
  shape('small', 'star', '#f3efe4', 0.83, 0.3, 0.13, 0.13, -0.25, 8);
  shape('loose', 'star', '#f0c24a', 0.19, 0.15, 0.23, 0.23, -0.2, 9);
  shape('tape', 'gift', '#f3efe4', 0.8, 0.66, 0.2, 0.2, 0.12, 10);
  const tape = createTapeLayer(p, W * 0.8, H * 0.597, -0.55);
  tape.lengthMm = 30;
  tape.widthMm = 13;
  tape.seed = 11;
  p.layers.push(tape);
  group.set(tape, 'tape');
  const t = createTextLayer(p, 'MERRY\nCHRISTMAS');
  t.transform = { ...t.transform, x: W * 0.5, y: H * 0.85, rotation: -0.015 };
  t.seed = 12;
  t.palette = ['#f3efe4', '#f0c24a'];
  p.layers.push(t);
  group.set(t, 'title');
  return { p, group };
}

export const scenes: Record<string, SceneFn> = {
  crumplecard() {
    return ['', ...CRUMPLE_GROUPS].map((hide) => {
      const { p, group } = build();
      for (const l of p.layers) if (group.get(l) === hide) l.visible = false;
      return { label: hide || 'full', project: p };
    });
  },
};
