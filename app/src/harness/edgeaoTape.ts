/**
 * The tape edge shadow card (docs/EDGE_FIBRES.md section 9, owner request U069; tests/edgeao/tape.mjs): one straight strip of
 * every tape kind lying on the card, long edges vertical, so an export crop across a long edge at mid-length shows the ring
 * profile and nothing else (the torn ends are 10 mm away). Same card, light and quiet paper as the Edge shadow strip card.
 * Optional: a sheet under the strips (the strip lies partly on it), a hot-glue bead, a piece lying over a strip.
 *
 * Pure (model/factory only): the harness scene and the gate scripts (a page evaluate in the app) build the SAME card.
 * Layout is in millimetres (card 148 x 80, 300 dpi).
 */
import { tapeLaid } from '../glue/tapeSkill';
import { createProject, createShapeLayer, createTapeLayer } from '../model/factory';
import { captureFinish, captureFor } from '../model/capture';
import { isScenePresetId, presetLighting } from '../model/scene';
import type { Layer, PaperTypeId, Project, TapeKind } from '../model/types';

export const TAPE_DPI = 300;
export const tapeMm = (v: number) => Math.round((v * TAPE_DPI) / 25.4);
export const TAPE_CARD_MM = { w: 148, h: 80 } as const;

export interface TapeStripPiece {
  kind: TapeKind;
  /** Centre (mm) and size: width across the strip, length along it (vertical on the card). */
  cx: number;
  cy: number;
  w: number;
  len: number;
}

/** The five strips, 28 mm between centres (16 mm of open card between the edges of two strips). */
export const TAPE_STRIPS: readonly TapeStripPiece[] = [
  { kind: 'clear', cx: 18, cy: 40, w: 12, len: 50 },
  { kind: 'washi', cx: 46, cy: 40, w: 12, len: 50 },
  { kind: 'masking', cx: 74, cy: 40, w: 12, len: 50 },
  { kind: 'electrical', cx: 102, cy: 40, w: 12, len: 50 },
  { kind: 'duct', cx: 130, cy: 40, w: 12, len: 50 },
];
const COLORS: Record<TapeKind, string> = { clear: '#f4f1e6', washi: '#f2b8c0', masking: '#e6d3a3', electrical: '#1c1c1e', duct: '#a7abb0', glitter: '#57b6cc' };

export interface TapeStripOptions {
  style?: string;
  preset?: string;
  /** Finish.edgeOcclusion override (the harness parameter eao). */
  eao?: number;
  bg?: string;
  cardPaper?: PaperTypeId;
  /** Only these kinds (default all five). */
  only?: readonly TapeKind[];
  /** Strip width across (mm, default 12). */
  width?: number;
  /** A sheet under every strip at mid-height: the strip's long edges lie on it (paper type, size mm). */
  under?: { paper: PaperTypeId; w: number; h: number } | null;
  /** A sheet laid OVER the strip with an edge across it: paper, size, centre offset from the strip centre (mm). */
  over?: { paper: PaperTypeId; w: number; h: number; dx: number; dy: number; elevationMm?: number } | null;
  /** The table around the card (the card edge clips): the strips then start at the card's left edge (the first strip hangs over it). */
  table?: boolean;
  /** Shift every strip by this many mm to the left (a strip that crosses the card edge with the table shown). */
  shiftX?: number;
}

export const tapeLayerId = (kind: TapeKind) => `edgeao_tape_${kind}`;
export const tapeUnderId = (kind: TapeKind) => `edgeao_under_${kind}`;
export const tapeOverId = (kind: TapeKind) => `edgeao_over_${kind}`;

export function buildTapeStrip(o: TapeStripOptions = {}): Project {
  const p = createProject({ styleId: o.style ?? 'cutglue' });
  p.name = 'Tape edge shadow strip';
  p.id = 'edgeao_tape';
  p.canvas = { widthPx: tapeMm(TAPE_CARD_MM.w), heightPx: tapeMm(TAPE_CARD_MM.h), dpi: TAPE_DPI, presetId: 'custom' };
  p.background = { ...p.background, color: o.bg ?? '#d6d6d6', paper: { ...p.background.paper, type: o.cardPaper ?? 'cardstock', tint: null } };
  if (o.preset) {
    if (isScenePresetId(o.preset)) p.lighting = presetLighting(o.preset);
    else console.warn(`edgeao-tape: unknown preset "${o.preset}" ignored`);
  }
  p.finish = captureFinish(captureFor('clean', { clean: { vignette: 0, grain: 0 } }), !!o.table, {
    paperTexture: 0,
    handling: 0,
    edgeOcclusion: typeof o.eao === 'number' && Number.isFinite(o.eao) ? o.eao : p.finish.edgeOcclusion,
  });
  if (p.lighting.rig) p.lighting = { ...p.lighting, rig: { ...p.lighting.rig, unevenness: 0 } };
  const layers: Layer[] = [];
  let seed = 0;
  for (const s of TAPE_STRIPS) {
    if (o.only && !o.only.includes(s.kind)) continue;
    const cx = s.cx - (o.shiftX ?? 0);
    if (o.under) {
      const u = createShapeLayer(p, 'rect', o.bg ?? '#d6d6d6'); // (the card's own grey: a brighter sheet would sit higher on the tone curve and show a smaller relative ring)
      u.name = `under ${s.kind}`;
      u.width = tapeMm(o.under.w);
      u.height = tapeMm(o.under.h);
      u.transform = { ...u.transform, x: tapeMm(cx), y: tapeMm(s.cy), rotation: 0, scale: 1 };
      u.look = {
        cut: { ...u.look.cut, tool: 'knife', skill: 1, marginMm: 0, roughness: 0 },
        paper: { ...u.look.paper, type: o.under.paper, printMode: 'auto', wrinkle: 0, aging: 0 },
        glue: { ...u.look.glue, type: 'glue-stick', amount: 0.6, mess: 0, lift: 0 },
      };
      u.id = tapeUnderId(s.kind);
      u.seed = 100 + seed;
      layers.push(u);
    }
    const t = createTapeLayer(p, tapeMm(cx), tapeMm(s.cy), Math.PI / 2);
    t.id = tapeLayerId(s.kind);
    t.seed = 40 + seed++;
    t.tape = s.kind;
    t.lengthMm = s.len;
    t.widthMm = o.width ?? s.w;
    t.color = COLORS[s.kind];
    t.pattern = 0;
    // The gates measure at the NOMINAL edges (cx +- width / 2), so the strips are laid by a God-like hand: dead straight, no
    // taper, no wrinkles. Without this the card's default skill bends the long edges by up to about 0.5 mm (glue/tapeSkill.ts).
    t.laid = tapeLaid(1);
    t.look = { ...t.look, glue: { ...t.look.glue, lift: 0 } };
    layers.push(t);
    if (o.over) {
      const v = createShapeLayer(p, 'rect', '#f2f2f2');
      v.name = `over ${s.kind}`;
      v.width = tapeMm(o.over.w);
      v.height = tapeMm(o.over.h);
      v.transform = { ...v.transform, x: tapeMm(cx + o.over.dx), y: tapeMm(s.cy + o.over.dy), rotation: 0, scale: 1 };
      v.elevationMm = o.over.elevationMm ?? 0;
      v.look = {
        cut: { ...v.look.cut, tool: 'knife', skill: 1, marginMm: 0, roughness: 0 },
        paper: { ...v.look.paper, type: o.over.paper, printMode: 'auto', wrinkle: 0, aging: 0 },
        glue: { ...v.look.glue, type: 'glue-stick', amount: 0.6, mess: 0, lift: 0 },
      };
      v.id = tapeOverId(s.kind);
      v.seed = 200 + seed;
      layers.push(v);
    }
  }
  p.layers = layers;
  return p;
}
