/**
 * The Edge shadow strip card (docs/EDGE_OCCLUSION.md section 8, tests/edgeao): one straight-edged piece of every paper that
 * matters lying on the card, a printer piece on foam, and a printer piece on a cardstock piece on the card (a stack). Straight
 * edges, plain colours, no print, no wrinkle, no aging: the only thing that varies across an edge is the light and the step.
 *
 * Pure (model/factory only), so the harness scene (scenes/edgeao.ts) and the gate scripts (a page evaluate in the app, which
 * needs window.__engine for the zoom machinery) build the SAME card. Layout is in millimetres (card 148 x 80, 300 dpi).
 */
import { createProject, createShapeLayer } from '../model/factory';
import { captureFinish, captureFor } from '../model/capture';
import { isScenePresetId, presetLighting } from '../model/scene';
import type { Layer, PaperTypeId, Project } from '../model/types';

export const STRIP_DPI = 300;
export const stripMm = (v: number) => Math.round((v * STRIP_DPI) / 25.4);

export interface StripPiece {
  /** Stable key: the paper id, 'foam' (printer on foam pads) or 'stack-top' / 'stack-base'. */
  key: string;
  paper: PaperTypeId;
  /** Centre and size on the card, mm. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** What the piece lies on: the card, or the key of the piece below. */
  on: string;
  /** Foam pads under it (a raised piece). */
  foam?: boolean;
}

export const STRIP_CARD_MM = { w: 148, h: 80 } as const;

/**
 * The pieces, in drawing order (a later piece lies on an earlier one where they overlap). 36 mm between centres: a gap of
 * 24 mm between two pieces of a row, so the ring of one never reaches the other and the middle of the gap is open paper.
 */
export const STRIP_PIECES: readonly StripPiece[] = [
  { key: 'tissue', paper: 'tissue', cx: 20, cy: 20, w: 12, h: 28, on: 'card' },
  { key: 'printer', paper: 'printer', cx: 56, cy: 20, w: 12, h: 28, on: 'card' },
  { key: 'kraft', paper: 'kraft', cx: 92, cy: 20, w: 12, h: 28, on: 'card' },
  { key: 'cardstock', paper: 'cardstock', cx: 128, cy: 20, w: 12, h: 28, on: 'card' },
  { key: 'watercolor', paper: 'watercolor', cx: 20, cy: 58, w: 12, h: 28, on: 'card' },
  { key: 'cardboard', paper: 'cardboard', cx: 56, cy: 58, w: 12, h: 28, on: 'card' },
  { key: 'foam', paper: 'printer', cx: 92, cy: 58, w: 12, h: 28, on: 'card', foam: true },
  { key: 'stack-base', paper: 'cardstock', cx: 128, cy: 58, w: 34, h: 24, on: 'card' },
  { key: 'stack-top', paper: 'printer', cx: 128, cy: 58, w: 14, h: 10, on: 'stack-base' },
];
export interface StripOptions {
  /** Style whose defaults the card starts from (default cutglue: the owner's default look). */
  style?: string;
  /** Scene preset id for lights, room and mood (default: the style's own scene). */
  preset?: string;
  /** Finish.edgeOcclusion override (the harness parameter eao); undefined keeps the style's value. */
  eao?: number;
  /** Card colour (default a light grey so a shadow has room to show). */
  bg?: string;
  /** The card's paper (default cardstock). */
  cardPaper?: PaperTypeId;
  /** Paper look: 0 keeps the render quiet around the edges (default 0: no texture, no handling marks). */
  quiet?: boolean;
  /** Only these piece keys (default all). */
  only?: readonly string[];
  /** Fixed ids and seeds (a stable project for the gates). */
  fixedIds?: boolean;
}

/** Piece key -> layer id, for the scripts (fixed ids). */
export const stripLayerId = (key: string) => `edgeao_${key}`;

export function buildStrip(o: StripOptions = {}): Project {
  const p = createProject({ styleId: o.style ?? 'cutglue' });
  p.name = 'Edge shadow strip';
  p.id = 'edgeao_strip';
  p.canvas = { widthPx: stripMm(STRIP_CARD_MM.w), heightPx: stripMm(STRIP_CARD_MM.h), dpi: STRIP_DPI, presetId: 'custom' };
  p.background = { ...p.background, color: o.bg ?? '#d6d6d6', paper: { ...p.background.paper, type: o.cardPaper ?? 'cardstock', tint: null } };
  if (o.preset) {
    if (isScenePresetId(o.preset)) p.lighting = presetLighting(o.preset);
    else console.warn(`edgeao: unknown preset "${o.preset}" ignored`);
  }
  // a clean, table-less capture with no vignette or grain: only the light and the step differ across an edge
  const quiet = o.quiet !== false;
  p.finish = captureFinish(captureFor('clean', { clean: { vignette: 0, grain: 0 } }), false, {
    paperTexture: quiet ? 0 : (p.finish.paperTexture ?? 1),
    handling: quiet ? 0 : (p.finish.handling ?? 0),
    edgeOcclusion: typeof o.eao === 'number' && Number.isFinite(o.eao) ? o.eao : p.finish.edgeOcclusion,
  });
  // no light drift across the card either: the open paper is one value everywhere (the gates divide by it)
  if (quiet && p.lighting.rig) p.lighting = { ...p.lighting, rig: { ...p.lighting.rig, unevenness: 0 } };  const layers: Layer[] = [];
  let seed = 0;
  for (const piece of STRIP_PIECES) {
    if (o.only && !o.only.includes(piece.key)) continue;
    const l = createShapeLayer(p, 'rect', '#f2f2f2');
    l.name = piece.key;
    l.width = stripMm(piece.w);
    l.height = stripMm(piece.h);
    l.transform = { ...l.transform, x: stripMm(piece.cx), y: stripMm(piece.cy), rotation: 0, scale: 1 };
    l.look = {
      cut: { ...l.look.cut, tool: 'knife', skill: 1, marginMm: 0, roughness: 0 },
      paper: { ...l.look.paper, type: piece.paper, printMode: 'auto', wrinkle: 0, aging: 0 },
      glue: piece.foam
        ? { ...l.look.glue, type: 'foam-pads', amount: 0.5, mess: 0, lift: 0 }
        : { ...l.look.glue, type: 'glue-stick', amount: 0.6, mess: 0, lift: 0 },
    };
    if (o.fixedIds !== false) {
      l.id = stripLayerId(piece.key);
      l.seed = seed++;
    }
    layers.push(l);
  }
  p.layers = layers;
  return p;
}
