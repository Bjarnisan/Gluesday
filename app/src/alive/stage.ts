/**
 * Takes the card apart with the real renderer, off screen (the card on screen is not touched): the bare card with the peel
 * marks the change will leave, one picture per piece cut along its own outline (lettering: one per letter), and one per strip
 * of tape, which stays where it is.
 */
import { pieceSides } from '../build/pieceColour';
import { layerMatrix } from '../engine/Engine';
import { createOffscreenEngine } from '../engine/offscreen';
import { mat3Apply } from '../render/glkit';
import { exportSize } from '../render/capture/caps';
import { candleOut } from '../model/candle';
import { captureFor, withCapture } from '../model/capture';
import { asCut, asStraight } from '../model/cardShapes';
import { groupIndex } from '../model/groups';
import type { GlueTypeId, ID, Layer, Project, RGB3 } from '../model/types';
import { resolvePrintMode } from '../render/Renderer';
import { isPiece, peelsAfter, piecesOf, type Change } from './plan';

export type Pt = [number, number];

export interface Actor {
  layerId: ID;
  kind: 'letter' | 'shape' | 'photo' | 'tape';
  char?: string;
  /** Word number and place in it (letters). */
  word?: number;
  slot?: number;
  /** Centre of the piece's box at home, card mm from the card centre, and where (and how turned) it is stuck down again. */
  home: Pt;
  to: Pt;
  turn: number;
  w: number;
  h: number;
  /** Outline rings, mm from the box centre. */
  rings: Pt[][];
  /** The piece's picture: the box grown by PAD px on each side. */
  sprite: HTMLCanvasElement;
  /** The paper from behind, linear; tape has none. */
  back?: RGB3;
  skill: number;
  glue: GlueTypeId;
  loose: number;
  taped: boolean;
  /** Stacking order. */
  order: number;
}

export interface Stage {
  wMm: number;
  hMm: number;
  /** Picture px per mm. */
  k: number;
  ground: HTMLCanvasElement;
  actors: Actor[];
}

export const PAD = 2;
/** With more pieces than this, only the ones on top wake up. */
const MAX_PIECES = 30;

const canvasOf = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
};

/** `scale`: picture px per card px. `stillWanted`: asked between renders (the person may be back). */
export async function buildStage(p: Project, change: Change, scale: number, stillWanted: () => boolean): Promise<Stage | null> {
  p = asStraight(asCut(p));
  const off = createOffscreenEngine();
  off.engine.shapes = true;
  try {
    // the card alone, from straight above, without the camera's effects and the table of its photograph
    const finish = withCapture({ ...p.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' }));
    const card: Project = { ...candleOut(p), finish };
    const want = exportSize(card, scale);
    const render = async (q: Project): Promise<ImageBitmap> => {
      off.engine.setProject(q);
      await off.engine.whenIdle();
      return createImageBitmap(await off.engine.exportPng(scale));
    };
    const pxmm = p.canvas.dpi / 25.4;
    const wMm = p.canvas.widthPx / pxmm, hMm = p.canvas.heightPx / pxmm;
    const k = want.w / wMm;
    const gi = groupIndex(p);
    const infos = new Map(piecesOf(p).slice(-MAX_PIECES).map((i) => [i.layer.id, i] as const));
    const flat = p.layers.filter((l) => gi.visible(l) && ((isPiece(l) && !infos.has(l.id)) || (!isPiece(l) && l.kind !== 'tape')));
    const bare = await render({ ...card, layers: flat, groups: undefined, peels: peelsAfter(p, change) });
    const ground = canvasOf(bare.width, bare.height);
    ground.getContext('2d')!.drawImage(bare, 0, 0);
    // the card with nothing on it at all: what a strip of tape changes on it is the strip
    const plain = canvasOf(bare.width, bare.height);
    if (p.layers.some((l) => l.kind === 'tape')) plain.getContext('2d')!.drawImage(await render({ ...card, layers: [], groups: undefined, peels: p.peels }), 0, 0);

    const actors: Actor[] = [];
    let order = 0;
    for (const layer of p.layers as Layer[]) {
      const info = isPiece(layer) ? infos.get(layer.id) : undefined;
      const tape = layer.kind === 'tape' && gi.visible(layer);
      if (!info && !tape) continue;
      if (!stillWanted()) return null;
      const shot = await render({ ...card, layers: [layer], groups: undefined, peels: tape ? p.peels : undefined });
      const built = info ? off.engine.builder.latest(layer.id) : null;
      if (info && !built) continue;
      let groups: Pt[][][];
      let parts: Pt[][][] | null = null;
      if (built) {
        const m = layerMatrix(layer, built);
        const toMm = (x: number, y: number): Pt => {
          const [cx, cy] = mat3Apply(m, x, y);
          return [cx / pxmm - wMm / 2, cy / pxmm - hMm / 2];
        };
        const each = built.pieces.map((pc) => pc.rings.map((r) => r.map(([x, y]) => toMm(x, y))));
        groups = layer.kind === 'text' ? each : [each.flat()];
        parts = layer.kind === 'text' ? null : each;
      } else {
        const b = off.engine.layerBounds(layer.id);
        if (!b) continue;
        const x0 = b.x0 / pxmm - wMm / 2, y0 = b.y0 / pxmm - hMm / 2, x1 = b.x1 / pxmm - wMm / 2, y1 = b.y1 / pxmm - hMm / 2;
        groups = [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]];
      }
      const chars = layer.kind === 'text' ? [...layer.text].map((c, i) => ({ c, i })).filter((q) => q.c.trim()) : [];
      const t = layer.transform;
      const goes = change.to.get(layer.id);
      const centre: Pt = [t.x / pxmm - wMm / 2, t.y / pxmm - hMm / 2];
      for (let g = 0; g < groups.length; g++) {
        const rings = groups[g];
        if (!rings.length) continue;
        const xs = rings.flat().map((q) => q[0]), ys = rings.flat().map((q) => q[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const home: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
        const w = x1 - x0, h = y1 - y0;
        if (!(w > 0.3 && h > 0.3)) continue;
        const sprite = canvasOf(w * k + 2 * PAD, h * k + 2 * PAD);
        const sg = sprite.getContext('2d', { willReadFrequently: true })!;
        const ox = (home[0] + wMm / 2) * k - sprite.width / 2, oy = (home[1] + hMm / 2) * k - sprite.height / 2;
        if (tape) {
          sg.drawImage(shot, -ox, -oy);
          const a = sg.getImageData(0, 0, sprite.width, sprite.height);
          const b = plain.getContext('2d')!.getImageData(Math.round(ox), Math.round(oy), sprite.width, sprite.height).data;
          for (let i = 0; i < a.data.length; i += 4) {
            const diff = Math.abs(a.data[i] - b[i]) + Math.abs(a.data[i + 1] - b[i + 1]) + Math.abs(a.data[i + 2] - b[i + 2]);
            a.data[i + 3] = diff > 10 ? 255 : 0;
          }
          sg.putImageData(a, 0, 0);
        } else {
          // each part of the piece is clipped on its own (parts of one shape overlap: even-odd across them would punch holes)
          for (const part of parts ?? [rings]) {
            sg.save();
            sg.beginPath();
            for (const r of part) {
              r.forEach(([x, y], i) => sg[i ? 'lineTo' : 'moveTo']((x + wMm / 2) * k - ox, (y + hMm / 2) * k - oy));
              sg.closePath();
            }
            sg.clip('evenodd');
            sg.drawImage(shot, -ox, -oy);
            sg.restore();
          }
        }
        const ch = chars[g];
        let word = 0, slot = 0;
        if (ch && layer.kind === 'text') {
          const before = layer.text.slice(0, ch.i).split(/\s+/);
          word = before.length - 1;
          slot = before[before.length - 1].length;
        }
        // where this part goes: the whole layer moves and turns about its own centre
        let to: Pt = home, turn = 0;
        if (goes) {
          turn = goes.shift.rot;
          const dx = home[0] - centre[0], dy = home[1] - centre[1], c = Math.cos(turn), s = Math.sin(turn);
          to = [centre[0] + goes.shift.dx + dx * c - dy * s, centre[1] + goes.shift.dy + dx * s + dy * c];
        }
        actors.push({
          layerId: layer.id,
          kind: tape ? 'tape' : layer.kind === 'text' ? 'letter' : layer.kind === 'image' ? 'photo' : 'shape',
          ...(ch ? { char: ch.c.toUpperCase(), word: word + order * 100, slot } : {}),
          home,
          to,
          turn,
          w,
          h,
          rings: rings.map((ring) => ring.map(([x, y]): Pt => [x - home[0], y - home[1]])),
          sprite,
          ...(built?.pieces[0] ? { back: pieceSides(layer, built.pieces[0], resolvePrintMode(built.pieces[0].look.paper, built.pieces[0].paper)).back } : {}),
          skill: info?.skill ?? 1,
          glue: info?.glue ?? 'tape-corners',
          loose: info?.loose ?? 0,
          taped: info?.taped ?? false,
          order: order++,
        });
      }
    }
    return stillWanted() ? { wMm, hMm, k, ground, actors } : null;
  } finally {
    off.dispose();
  }
}
