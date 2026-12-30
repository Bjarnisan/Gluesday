/**
 * One card with every kind of thing a card can hold, each in a place of its own: what a render mode is checked with (nothing may be
 * missing in it). `KINDS` says where each one is; its type makes a new kind of layer an error here until it is on the card.
 *
 *   everykind   the card (Standard, as every harness scene; in 3D: import everyKind() from the app's console)
 */
import type { SceneFn } from '../main';
import { packStroke } from '../../build/drawing';
import { createCraftLayer } from '../../craftbox/model';
import { registerAsset } from '../../assets/assetStore';
import { depositIdOf } from '../../glitter/deposit/hash';
import { createGlitterLayer, depositMeta } from '../../glitter/model';
import { runPour } from '../../glitter/sim/port';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import type { CraftKind, GlueTypeId, Layer, LayerKind, Project, ShapeLayer, Vec2 } from '../../model/types';

const DPI = 300;
const px = (mm: number): number => (mm * DPI) / 25.4;

export interface Shown {
  /** Layer id, and where on the card (mm) it surely shows: x0, y0, x1, y1. */
  id: string;
  box: [number, number, number, number];
}

/** Photos need a decoded picture asset, so 'image' is empty here: an image piece is built and drawn exactly as a 'shape' piece is. */
export const KINDS: Record<LayerKind, Shown[]> = {
  image: [],
  shape: [
    { id: 'star', box: [8, 8, 28, 28] },
    { id: 'sticker-white', box: [34, 6, 58, 30] },
    { id: 'sticker-clear', box: [62, 6, 86, 30] },
  ],
  text: [
    { id: 'letters', box: [4, 36, 60, 52] },
    { id: 'hand-felt', box: [64, 34, 116, 44] },
    { id: 'hand-crayon', box: [64, 46, 116, 56] },
    { id: 'drawing', box: [4, 58, 36, 84] },
    // (one line, half on the card and half on the rust-coloured piece)
    { id: 'drawing-over', box: [40, 58, 80, 84] },
  ],
  tape: [{ id: 'tape', box: [92, 10, 114, 22] }],
  glue: [
    { id: 'glue-hot', box: [4, 88, 36, 98] },
    { id: 'glue-pva', box: [42, 88, 74, 98] },
    { id: 'glue-wet', box: [80, 88, 112, 98] },
    { id: 'glue-glitter', box: [4, 102, 36, 112] },
  ],
  glitter: [{ id: 'glitter', box: [80, 102, 112, 112] }],
  craft: [
    { id: 'craft-button', box: [8, 120, 26, 138] },
    { id: 'craft-eyes', box: [32, 120, 54, 138] },
    { id: 'craft-cotton', box: [58, 116, 84, 142] },
    { id: 'craft-yarn', box: [88, 118, 116, 140] },
    { id: 'craft-pompom', box: [52, 101, 64, 113] },
  ],
};

const boxOf = (id: string): Shown['box'] => Object.values(KINDS).flat().find((s) => s.id === id)!.box;
const mid = (id: string): Vec2 => {
  const [x0, y0, x1, y1] = boxOf(id);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};

/** `poured`: with real glitter (needs the asset store of a browser); without, only the layer. */
export async function everyKind(poured = true): Promise<Project> {
  const p = createProject({ styleId: 'cutglue' });
  p.canvas = { widthPx: Math.round(px(120)), heightPx: Math.round(px(146)), dpi: DPI, presetId: 'custom' };
  p.id = 'scene_everykind';
  p.background = { ...p.background, color: '#f3ecdc', imageAssetId: null };
  const add = <L extends Layer>(l: L, id: string, seed: number, at = mid(id)): L => {
    Object.assign(l, { id, name: id, seed });
    l.transform = { ...l.transform, x: px(at[0]), y: px(at[1]), rotation: 0, scale: 1, flipX: false };
    p.layers.push(l);
    return l;
  };
  const piece = (id: string, kind: Parameters<typeof createShapeLayer>[1], color: string, wMm: number, hMm: number, seed: number, at?: Vec2): ShapeLayer => {
    const s = add(createShapeLayer(p, kind, color), id, seed, at);
    s.width = px(wMm);
    s.height = px(hMm);
    return s;
  };

  piece('star', 'star', '#c4352f', 20, 20, 3);
  piece('sticker-white', 'heart', '#d0365f', 18, 18, 4).sticker = { outlineMm: 1.5, backing: 'white', gloss: 0.8 };
  piece('sticker-clear', 'star', '#2f5f9e', 18, 18, 5).sticker = { outlineMm: 2, backing: 'clear', gloss: 0.8 };
  Object.assign(add(createTapeLayer(p, 0, 0), 'tape', 6), { lengthMm: 22, tape: 'washi', color: '#7fb7a8' });
  const letters = add(createTextLayer(p, 'GOD JUL'), 'letters', 7);
  letters.sizeMm = 8;
  for (const [id, tool, color] of [['hand-felt', 'felt', '#1c3f94'], ['hand-crayon', 'crayon', '#c8202c']] as const)
    Object.assign(add(createTextLayer(p, 'Klem fra Ole'), id, 8), { written: { v: 1, tool }, sizeMm: 7, colorMode: 'single', palette: [color], align: 'center' });

  // drawings: four pens on the card; one crayon line from the card up over a piece
  const draw = (id: string, strokes: ReturnType<typeof packStroke>[]) => Object.assign(add(createTextLayer(p, ' '), id, 9), { text: '', written: { v: 1, tool: 'crayon', strokes } });
  const wave = (y: number): number[][] => Array.from({ length: 30 }, (_, i) => [-14 + i, y + 1.6 * Math.sin(i / 2)]);
  draw('drawing', [packStroke('crayon', '#c8202c', 3.5, wave(-9), 0.5, 1), packStroke('felt', '#1b8fc4', 1.6, wave(-3), 0.5, 2), packStroke('pencil', '#1f7a3a', 1, wave(3), 0.5, 3), packStroke('poster', '#e8a400', 4.5, wave(9), 0.5, 4)]);
  const [cx, cy] = mid('drawing-over');
  piece('host', 'rect', '#b5532c', 18, 22, 10, [cx + 9, cy]);
  const over = packStroke('crayon', '#f2e6c4', 3.5, Array.from({ length: 38 }, (_, i) => [-18.5 + i, 5 * Math.sin(i / 4)]), 0.5, 5);
  over.on = [{ id: 'host', m: [1, 0, 0, 0, 1, 0, -px(9), 0, 1], r: [[0, -110, 180, -110, 180, 110, 0, 110]] }];
  draw('drawing-over', [over]);

  const glue = (id: string, type: GlueTypeId, seed: number) => {
    const g = add(createGlueLayer(p), id, seed);
    g.glue = type;
    g.strokes = [{ widthMm: type === 'pva' ? 3 : 4, points: Array.from({ length: 27 }, (_, i): Vec2 => [px(i - 13), px(2 * Math.sin(i / 3))]) }];
    return g;
  };
  glue('glue-hot', 'hot-glue', 11);
  glue('glue-pva', 'pva', 12);
  glue('glue-wet', 'pva', 13).wet = true;
  glue('glue-glitter', 'glitter-glue', 14);

  const g = add(createGlitterLayer(p), 'glitter', 15, [60, 73]);
  if (poured) {
    const [x0, y0, x1, y1] = boxOf('glitter');
    const strokes = [{ points: [[x0 + 3, y0 + 5], [x1 - 3, y0 + 5]] as Vec2[], widthMm: 5 }];
    const path: Vec2[] = [[x0, y0 + 3], [x1, y0 + 3], [x1, y1 - 3], [x0, y1 - 3]];
    const r = await runPour({ scene: { widthMm: 120, heightMm: 146, glue: [{ order: 1, grab: 0.95, strokes }], pieces: [] }, deposit: null, inks: [], action: { k: 'pour', seed: 3, ink: 'gold', size: 'medium', amount: 2, streamMm: 8, path, skill: 0.5 } });
    g.depositId = depositIdOf(r.bytes);
    g.inks = r.inks;
    g.stats = r.stats;
    const meta = depositMeta(g.depositId, 0);
    registerAsset(meta, new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: meta.mime }));
    p.assets[g.depositId] = meta;
  } else g.depositId = 'gd0000000000000000';

  const thing = (kind: CraftKind, sizeMm: number, extra: Parameters<typeof createCraftLayer>[3] = {}) => {
    const id = `craft-${kind}`;
    p.layers.push(Object.assign(createCraftLayer(kind, px(mid(id)[0]), px(mid(id)[1]), { sizeMm, seed: 21, name: id, ...extra }), { id }));
  };
  thing('button', 14);
  thing('eyes', 9);
  thing('cotton', 22);
  thing('pompom', 12);
  thing('yarn', 2.4, { path: Array.from({ length: 13 }, (_, i): Vec2 => [px(-12 + 2 * i), px(6 * Math.sin(i / 2))]) });
  return p;
}

export const scenes: Record<string, SceneFn> = { everykind: () => everyKind() };
