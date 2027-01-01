/** For the tests that compare two ways of working out the same burn: cards and pieces to burn, and a comparison of every bit. */
import { layerMatrix } from '../../engine/Engine';
import { LayerBuilder } from '../../build/builder';
import type { BuiltLayer } from '../../build/types';
import { emptyGrid, encodeBurn, type BurnMap } from '../../model/burn';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { Layer, Project } from '../../model/types';
import { fbm } from '../noise';
import type { Shapes } from '../grid';

/** The first place where two results differ, or ''. Numbers are compared as bits, so -0 is not 0. */
export function differs(a: unknown, b: unknown, at = ''): string {
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    if (a.constructor !== b.constructor || a.byteLength !== b.byteLength) return `${at}: ${a.constructor.name} ${a.byteLength}, ${b.constructor.name} ${b.byteLength}`;
    const p = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), q = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    let i = 0;
    while (i < p.length && p[i] === q[i]) i++;
    return i === p.length ? '' : `${at}: byte ${i} of ${p.length}`;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      const d = differs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`);
      if (d) return d;
    }
    return '';
  }
  return Object.is(a, b) ? '' : `${at}: ${String(a).slice(0, 60)} and ${String(b).slice(0, 60)}`;
}

/** Marks of a fire over a box (local units): one ragged hole, brown round it, some of it molten. `old`: as 1.0.0 saved them. */
export function marks(x0: number, y0: number, w: number, h: number, cells: number, seed: number, how: { met?: boolean; old?: boolean } = {}): BurnMap {
  const cell = w / cells, g = emptyGrid(x0, y0, cell, cells, Math.ceil(h / cell)), cx = (0.25 + 0.5 * fbm(seed, 1, 3)) * g.w, cy = (0.25 + 0.5 * fbm(seed, 7, 4)) * g.h, r = 0.22 * Math.min(g.w, g.h);
  for (let j = 0; j < g.h; j++)
    for (let i = 0; i < g.w; i++) {
      const k = j * g.w + i, d = Math.hypot(i - cx, j - cy) + r * (fbm(i / 6, j / 6, seed) - 0.5);
      g.gone[k] = 255 * Math.min(1, Math.max(0, (r - d) / 1.5));
      g.scorch[k] = 255 * Math.min(1, Math.max(0, 1 - (d - r) / (0.9 * r)));
      g.melt[k] = 255 * Math.min(1, Math.max(0, 1.2 - d / (1.6 * r)));
    }
  const { edge, ...m } = encodeBurn(g);
  return { ...m, ...(how.old ? {} : { edge }), ...(how.met ? { met: 1 as const } : {}) };
}

export interface Case {
  name: string;
  project: Project;
  shapes: Shapes;
}

/** A card with paper over paper, a strip of clear and one of paper tape, glue and a piece that sticks out, built here and now. `as`: Project.burnedAs (1: a card from before it). */
export async function cardToBurn(o: { seed: number; skill: number; as: 1 | 2 | 3; sizeMm: { w: number; h: number }; shape?: boolean; opens?: boolean; burnt?: 'new' | 'old' }): Promise<Case> {
  const p: Project = { ...createProject({ dpi: 90, sizeMm: o.sizeMm }), id: `burnt ${o.seed}` };
  const { widthPx: W, heightPx: H } = p.canvas;
  p.pieceDefaults = { ...p.pieceDefaults, skill: o.skill };
  if (o.as === 1) delete p.burnedAs;
  else p.burnedAs = o.as;
  if (o.shape) p.background.shape = { v: 1, kind: 'heart' };
  const put = (n: number, kind: 'rect' | 'star', w: number, h: number, x: number, y: number): Layer => {
    const l = createShapeLayer(p, kind, ['#b03a2e', '#2e6b3a', '#caa24a'][n % 3]);
    return { ...l, id: `l${n}`, seed: o.seed * 10 + n, width: w * W, height: h * H, transform: { ...l.transform, x: x * W, y: y * H, rotation: 0.2 * n } };
  };
  const tape = { ...createTapeLayer(p, 0.05 * W, 0.4 * H, 0.4), id: 'tape' }, paperTape: Layer = { ...createTapeLayer(p, 0.4 * W, 0.98 * H, 1.3), id: 'paper tape', tape: 'masking', seed: o.seed, overEdge: 'out' };
  const base = createGlueLayer(p), glue = { ...base, id: 'glue', strokes: [{ points: [[0, 0], [0.3 * W, 0.1 * H], [0.6 * W, 0.05 * H]] as [number, number][], widthMm: 4 }], transform: { ...base.transform, x: 0.2 * W, y: 0.03 * H } };
  p.layers = [glue as unknown as Layer, put(0, 'rect', 0.6, 0.5, 0.3, 0.3), put(1, 'star', 0.5, 0.4, 0.35, 0.35), put(2, 'rect', 0.3, 0.3, 0.9, 0.8), tape, paperTape];
  if (o.opens) p.opening = { v: 1, fold: 'side', open: 'front', parked: {} };
  if (o.burnt) {
    p.burn = marks(0, 0, W, H, 90, o.seed, { old: o.burnt === 'old', met: o.burnt === 'new' });
    p.layers[1].burn = marks(-0.3 * W, -0.25 * H, 0.6 * W, 0.5 * H, 60, o.seed + 1, { old: o.burnt === 'old', met: o.burnt === 'new' });
  }
  const builder = new LayerBuilder({ workers: false, quickLooks: false }), built = new Map<string, BuiltLayer>();
  for (const l of p.layers) {
    const b = await builder.ensure(p, l);
    if (b) built.set(l.id, b);
  }
  return { name: JSON.stringify(o), project: p, shapes: { built: (l) => built.get(l.id), matrix: (l, b) => layerMatrix(l, b) } };
}
