/**
 * Reads the card before it is crumpled: where glued pieces stiffen it, where the paper on top has a white core under its print, and,
 * spot by spot, the glue under every piece. Everything comes from the built pieces the renderer draws (build/types.ts), so what holds
 * is what can be seen when a piece is lifted. No DOM, no GL.
 */
import { pieceSides } from '../build/pieceColour';
import type { BuiltLayer, BuiltPiece } from '../build/types';
import { tapeLocalBox } from '../engine/layerGeometry';
import { glueGrip } from '../model/glueCure';
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import { colouredThrough } from '../model/paperSides';
import type { ID, Layer, PrintModeId, Project, RGB } from '../model/types';
import { mat3Apply, mat3Invert, type Mat3 } from '../render/glkit';
import type { Spot, StuckPiece } from './loosen';

export interface Survey {
  w: number;
  h: number;
  /** 0..255 per cell, first row = top of the card. */
  solid: { w: number; h: number; data: Uint8Array };
  /** 0..255 on the same cells: how much there is to look at that will probably stay on when the card is crumpled. */
  sight: { w: number; h: number; data: Uint8Array };
  /** How a sharp fold shows there: 0 not at all, 1 the print cracks to the pale core, 2 one colour all through: loosened fibres, paler than the face. */
  core: { w: number; h: number; data: Uint8Array };
  /** Bottom to top. Lettering: a piece per letter, everything else one per layer. */
  pieces: StuckPiece[];
}
/** Key of a piece in `pieces`. */
export const pieceKey = (layer: ID, letter?: string): string => (letter === undefined ? layer : `${layer}#${letter}`);
export const keyParts = (key: string): { layer: ID; letter?: string } => {
  const i = key.lastIndexOf('#');
  return i < 0 ? { layer: key } : { layer: key.slice(0, i), letter: key.slice(i + 1) };
};
/** Letters come off one by one. */
export const byLetter = (l: Layer): boolean => l.kind === 'text' && !l.written;

/** A letter comes as 'g3', for some styles with a backing 'chip3': one piece of paper. */
export const letterNo = (key: string): string => /\d+$/.exec(key)?.[0] ?? key;

const SPOT_MM = 1.25;
const CORE_PER_MM = 2;
const SOLID_MM = 2;
/** The glue under a strip of tape that crosses a piece. */
const TAPE_GRIP = 0.6;

const hex = (c: RGB): number[] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0);
/** Another colour than the paper's inside. */
const coloured = (r: number, g: number, b: number, core: number[]): boolean => Math.abs(r - core[0]) + Math.abs(g - core[1]) + Math.abs(b - core[2]) > 48;
/** Paper without a dye: a fold in it has only its shade. */
const UNDYED = [251, 250, 245];
/** (as the renderer's resolvePrintMode, without the renderer) */
const printOf = ({ look, paper }: BuiltPiece): PrintModeId => (look.paper.printMode && look.paper.printMode !== 'auto' ? look.paper.printMode : paper.defaultPrint) as PrintModeId;

export function surveyCard(project: Project, layers: readonly { layer: Layer; built: BuiltLayer | null; layerMatrix: Mat3 }[], printed: boolean, now: number): Survey {
  const perMm = project.canvas.dpi / 25.4;
  const w = project.canvas.widthPx / perMm, h = project.canvas.heightPx / perMm;
  const cw = Math.round(w * CORE_PER_MM), ch = Math.round(h * CORE_PER_MM);
  const cardPaper = getPaperType(project.background.paper.type);
  const face = hex(project.background.color) as [number, number, number];
  const core = new Uint8Array(cw * ch).fill(printed ? (cardPaper.dyedThrough ? 0 : 1) : colouredThrough(cardPaper, false) ? (coloured(...face, UNDYED) ? 2 : 0) : coloured(...face, hex(cardPaper.coreColor)) ? 1 : 0);
  const sw = Math.ceil(w / SOLID_MM), sh = Math.ceil(h / SOLID_MM);
  const solid = new Uint8Array(sw * sh);
  const sight = new Uint8Array(sw * sh).fill(printed ? 90 : 0);
  const solidAt = (x: number, y: number) => Math.min(sh - 1, Math.floor(y / SOLID_MM)) * sw + Math.min(sw - 1, Math.floor(x / SOLID_MM));
  // what lies on top at every spot of the card so far
  const top: (string | null)[] = new Array(Math.ceil(w / SPOT_MM) * Math.ceil(h / SPOT_MM)).fill(null);
  const tw = Math.ceil(w / SPOT_MM);
  const spotsAt = new Map<number, { piece: StuckPiece; spot: Spot }>();
  const pieces: StuckPiece[] = [];
  const dry = project.editMode === 'dry-fit';

  for (const { layer, built, layerMatrix } of layers) {
    if (layer.kind === 'tape') {
      // a strip holds down whatever it crosses, and hides the paper under it
      const box = tapeLocalBox(layer, perMm);
      const back = mat3Invert(layerMatrix);
      const under = (x: number, y: number): boolean => {
        const [u, v] = mat3Apply(back, x * perMm, y * perMm);
        return u > box.x0 && u < box.x1 && v > box.y0 && v < box.y1;
      };
      for (const [at, { spot }] of spotsAt) if (under(((at % tw) + 0.5) * SPOT_MM, (Math.floor(at / tw) + 0.5) * SPOT_MM)) (spot.grip = Math.max(spot.grip, TAPE_GRIP)), (spot.on = null);
      for (let i = 0; i < core.length; i++) if (core[i] && under(((i % cw) + 0.5) / CORE_PER_MM, (Math.floor(i / cw) + 0.5) / CORE_PER_MM)) core[i] = 0;
      continue;
    }
    if (!built || built.craft) continue;
    const look = resolveLook(project, layer);
    const loose = dry || look.glue.type === 'none';
    const age = layer.gluedAt === undefined ? Infinity : (now - layer.gluedAt) / 1000;
    const strength = loose ? 0 : glueGrip(look.glue.type, look.glue.wet ? 0 : age);
    const back = mat3Invert(layerMatrix);
    const letters = byLetter(layer);
    let whole: StuckPiece | null = null;
    for (const p of built.pieces) {
      if (p.ink || !p.width) continue;
      const mine: StuckPiece = !whole || (letters && whole.key !== pieceKey(layer.id, letterNo(p.key))) ? { key: pieceKey(layer.id, letters ? letterNo(p.key) : undefined), stiff: p.paper.stiffness, cell: SPOT_MM * SPOT_MM, spots: [] } : whole;
      if (mine !== whole) pieces.push(mine);
      whole = mine;
      const inner = hex(p.paper.coreColor), { own } = pieceSides(layer, p, printOf(p));
      // the piece's own pixel at a place of the card, or -1 outside its outline
      const at = (x: number, y: number): number => {
        const [u, v] = mat3Apply(back, x * perMm, y * perMm);
        const i = Math.floor(u - p.x), j = Math.floor(v - p.y);
        if (i < 0 || j < 0 || i >= p.width || j >= p.height) return -1;
        const o = j * p.width + i;
        return p.fields[o * 4] > 0 ? o : -1;
      };
      const corners = [[p.x, p.y], [p.x + p.width, p.y], [p.x, p.y + p.height], [p.x + p.width, p.y + p.height]].map(([x, y]) => mat3Apply(layerMatrix, x, y));
      const x0 = Math.max(0, Math.min(...corners.map((c) => c[0])) / perMm), x1 = Math.min(w, Math.max(...corners.map((c) => c[0])) / perMm);
      const y0 = Math.max(0, Math.min(...corners.map((c) => c[1])) / perMm), y1 = Math.min(h, Math.max(...corners.map((c) => c[1])) / perMm);
      for (let j = Math.floor(y0 / SPOT_MM); (j + 0.5) * SPOT_MM < y1; j++)
        for (let i = Math.floor(x0 / SPOT_MM); (i + 0.5) * SPOT_MM < x1; i++) {
          const x = (i + 0.5) * SPOT_MM, y = (j + 0.5) * SPOT_MM;
          const o = at(x, y);
          if (o < 0) continue;
          const cell = j * tw + i;
          const own = top[cell] === mine.key;
          if (own) continue; // (a part of the same piece on another: one sheet as far as this goes)
          const spot: Spot = { x, y, grip: p.glue ? (strength * p.glue[o * 4]) / 255 : strength * look.glue.amount, on: top[cell] };
          mine.spots.push(spot);
          spotsAt.set(cell, { piece: mine, spot });
          top[cell] = mine.key;
          if (spot.grip > 0.05) solid[solidAt(x, y)] = 255;
          sight[solidAt(x, y)] = Math.round(255 * Math.min(1, 0.3 + spot.grip * 2));
        }
      for (let j = Math.floor(y0 * CORE_PER_MM); j < y1 * CORE_PER_MM; j++)
        for (let i = Math.floor(x0 * CORE_PER_MM); i < x1 * CORE_PER_MM; i++) {
          if (i < 0 || j < 0 || i >= cw || j >= ch) continue;
          const o = at((i + 0.5) / CORE_PER_MM, (j + 0.5) / CORE_PER_MM);
          if (o < 0) continue;
          const c = p.albedo.data;
          core[j * cw + i] = own ? (coloured(c[o * 4], c[o * 4 + 1], c[o * 4 + 2], UNDYED) ? 2 : 0) : !p.paper.dyedThrough && coloured(c[o * 4], c[o * 4 + 1], c[o * 4 + 2], inner) ? 1 : 0;
        }
    }
  }
  return { w, h, solid: { w: sw, h: sh, data: solid }, sight: { w: sw, h: sh, data: sight }, core: { w: cw, h: ch, data: core }, pieces };
}
