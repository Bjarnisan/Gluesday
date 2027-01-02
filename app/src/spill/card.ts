/**
 * The user's own card as ground for the liquid, and the pictures the live view draws it from.
 * Who lies where comes from the fire's grid (burn/grid.ts); wax and felt tip are found in the app's own pictures, as
 * what changes when that layer is left out.
 */
import { engine, layerMatrix } from '../engine/Engine';
import { mat3Apply } from '../render/glkit';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { cardGrid } from '../burn/actions';
import { asRectangle, asStraight } from '../model/cardShapes';
import { allGone } from '../model/burn';
import { layoutOf } from '../render/capture/caps';
import { resolveLook } from '../model/look';
import { pxPerMm } from '../model/units';
import { yieldToMain } from '../build/pieceJobs';
import type { Layer, Project } from '../model/types';
import { emptyGround, type Ground } from './sim';

/** Desk round the card that the liquid can run onto, mm. */
export const MARGIN = 34;
export const MAX_PIECES = 16;

export interface Piece {
  id: string;
  /** 1.. in the meta picture */
  slot: number;
  level: number;
  /** centre, mm on the card */
  cx: number;
  cy: number;
  /** how readily its glue gives way to water, 0..1 */
  soluble: number;
  cells: number[];
}

export interface Card {
  project: Project;
  ground: Ground;
  /** pictures of the card up to each stacking level (the bare card first) */
  levels: ImageBitmap[];
  under: ImageBitmap;
  /** r = piece slot, g = stacking level, b = wax, per ground cell */
  meta: Uint8Array;
  /** slot x 10 and level x 40 as drawn outlines, finer than the cells */
  ids: HTMLCanvasElement;
  pieces: Piece[];
  /** Everything that lies on the card, lowest first: its box in its own coordinates, and whether cocoa stays on it. */
  owners: { id: string; takes: boolean; box: [number, number, number, number] }[];
  /** Who lies on top, `fine` places per mm: 0 = the bare card, else 1 + the place in `owners`. */
  owner: Uint16Array;
  ownerW: number;
  ownerH: number;
  fine: number;
  w: number;
  h: number;
}

const PAPER: Record<string, { cap: number; rate: number; dye: number }> = {
  cardstock: { cap: 0.2, rate: 0.3, dye: 0.35 },
  'cardstock-ribbed': { cap: 0.2, rate: 0.3, dye: 0.35 },
  'cardstock-canvas': { cap: 0.2, rate: 0.3, dye: 0.35 },
  construction: { cap: 0.3, rate: 0.7, dye: 1.1 },
  printer: { cap: 0.13, rate: 0.8, dye: 0.4 },
  'glossy-photo': { cap: 0.03, rate: 0.08, dye: 0.1 },
  'matte-photo': { cap: 0.08, rate: 0.2, dye: 0.25 },
  magazine: { cap: 0.06, rate: 0.15, dye: 0.25 },
  tissue: { cap: 0.1, rate: 1.2, dye: 1.6 },
  crepe: { cap: 0.25, rate: 1.1, dye: 1.7 },
  washi: { cap: 0.16, rate: 1.1, dye: 0.4 },
  recycled: { cap: 0.2, rate: 0.7, dye: 0.3 },
  laid: { cap: 0.14, rate: 0.5, dye: 0.3 },
  linen: { cap: 0.2, rate: 0.35, dye: 0.25 },
  greyboard: { cap: 0.5, rate: 0.8, dye: 0.3 },
  vellum: { cap: 0.05, rate: 0.1, dye: 0.2 },
};
const paperOf = (id: string) => PAPER[id] ?? { cap: 0.16, rate: 0.4, dye: 0.3 };

const SOLUBLE: Record<string, number> = { 'glue-stick': 1, 'glitter-glue': 0.6, pva: 0.55, none: 1 };

const plain = (p: Project): Project['finish'] => ({ mode: 'clean', vignette: 0, grain: 0, showSurface: false, paperTexture: p.finish.paperTexture, handling: p.finish.handling });

function read(bmp: ImageBitmap, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

const marksOf = (l: Layer): 'wax' | 'ink' | null => {
  const written = l.kind === 'text' ? l.written?.tool : undefined;
  const tools = written ? [written] : (l.look.paper?.marks?.strokes ?? []).map((s) => s.tool);
  if (!tools.length) return null;
  return tools.some((t) => t === 'crayon') ? 'wax' : tools.some((t) => t === 'felt' || t === 'poster') ? 'ink' : null;
};

export async function readCard(widthPx: number): Promise<Card> {
  const burn = await cardGrid();
  const p = burn.project;
  const k = pxPerMm(p.canvas.dpi);
  const cardW = p.canvas.widthPx / k, cardH = p.canvas.heightPx / k;
  const cell = Math.max(0.7, Math.sqrt(((cardW + 2 * MARGIN) * (cardH + 2 * MARGIN)) / 85000));
  const w = Math.ceil((cardW + 2 * MARGIN) / cell), h = Math.ceil((cardH + 2 * MARGIN) / cell);
  const ground = emptyGround(w, h, cell, -MARGIN, -MARGIN);
  const n = w * h;
  const meta = new Uint8Array(n * 4);
  const bare = paperOf(p.background.paper.type);

  const scale = Math.min(1, widthPx / p.canvas.widthPx);
  const finish = plain(p);
  // (one picture per task: the window must answer between them)
  const shoot = async (layers: Layer[]) => {
    await yieldToMain();
    return engine.exportCard(scale, asStraight({ ...p, finish, layers }));
  };
  const top = Math.max(0, ...burn.level.values());
  const levels: ImageBitmap[] = [];
  for (let l = 0; l <= top; l++) levels.push(await shoot(p.layers.filter((x) => (burn.level.get(x.id) ?? 0) <= l)));
  const table = layoutOf(p).surround === 'table';
  const under = await engine.exportCard(scale, asRectangle({ ...p, finish: table ? p.finish : finish, layers: [], burn: allGone(p.canvas.widthPx, p.canvas.heightPx) }));

  // the card's cells (the desk round it takes nothing)
  const colW = Math.max(1, Math.round(cardW / cell)), colH = Math.max(1, Math.round(cardH / cell));
  const at = (i: number, j: number): [number, number] => [(i + 0.5) * cell - MARGIN, (j + 0.5) * cell - MARGIN];
  const picture = read(levels[top], colW, colH);
  const pixel = (x: number, y: number): number => 4 * (Math.min(colH - 1, Math.max(0, Math.floor((y / cardH) * colH))) * colW + Math.min(colW - 1, Math.max(0, Math.floor((x / cardW) * colW))));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [x, y] = at(i, j);
      if (x < 0 || y < 0 || x > cardW || y > cardH) continue;
      // (beside a card with a shape the picture is see-through)
      if (picture[pixel(x, y) + 3] < 128) continue;
      const c = j * w + i;
      ground.onCard[c] = 1;
      ground.z[c] = 0.35;
      ground.cap[c] = bare.cap;
      ground.rate[c] = bare.rate;
    }

  const fine = 5; // px per mm
  const ids = document.createElement('canvas');
  ids.width = Math.ceil(cardW * fine);
  ids.height = Math.ceil(cardH * fine);
  const order = [...p.layers].filter((l) => burn.level.has(l.id)).sort((a, b) => burn.level.get(a.id)! - burn.level.get(b.id)!);
  // who lies on top, finer than the cells: what a piece covers stays clean on the card
  const ownerW = ids.width, ownerH = ids.height;
  const owner = new Uint16Array(ownerW * ownerH);
  const owners: Card['owners'] = [];
  const sheet = document.createElement('canvas');
  sheet.width = ownerW;
  sheet.height = ownerH;
  const og = sheet.getContext('2d', { willReadFrequently: true })!;
  const covers = new Map<string, Uint8Array>();
  for (const layer of order) {
    await yieldToMain();
    const built = layer.kind === 'tape' ? undefined : engine.builder.latest(layer.id);
    const m = layerMatrix(layer, built);
    og.clearRect(0, 0, ownerW, ownerH);
    const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
    const fill = (ring: [number, number][]) => {
      og.beginPath();
      for (const [x, y] of ring) og.lineTo((x / k) * fine, (y / k) * fine);
      og.closePath();
      og.fill();
    };
    const grow = (x: number, y: number) => {
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    };
    let takes = layer.kind !== 'tape' && !('sticker' in layer && layer.sticker);
    if (layer.kind === 'tape') fill(tapeOutline(tapePose(layer), layer.lengthMm, layer.widthMm).map(([x, y]) => mat3Apply(m, x * k, y * k)));
    else if (built?.craft) {
      const s = built.craft, b = built.buildScale;
      const corners: [number, number][] = [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]].map(([x, y]) => [s.x0 + x, s.y0 + y]);
      for (const [x, y] of corners) grow(x / b, y / b);
      fill(corners.map(([x, y]) => mat3Apply(m, x, y)));
    } else {
      for (const q of built?.pieces ?? [])
        if (!q.ink) {
          if (q.paper.metallic) takes = false;
          for (const ring of q.rings) {
            for (const [x, y] of ring) grow(x / built!.buildScale, y / built!.buildScale);
            fill(ring.map(([x, y]) => mat3Apply(m, x, y)));
          }
        }
    }
    const a = og.getImageData(0, 0, ownerW, ownerH).data;
    owners.push({ id: layer.id, takes: takes && box[2] > box[0], box });
    const mask = new Uint8Array(owner.length);
    for (let i = 0; i < owner.length; i++) if (a[i * 4 + 3] > 127) {
      owner[i] = owners.length;
      mask[i] = 1;
    }
    covers.set(layer.id, mask);
  }

  // the pieces, lowest first, so that the top one has the last word
  const pieces: Piece[] = [];
  for (const layer of order) {
    await yieldToMain();
    const covered = covers.get(layer.id)!;
    const level = burn.level.get(layer.id)!;
    const built = layer.kind === 'tape' ? undefined : engine.builder.latest(layer.id);
    const paper = built?.pieces.find((q) => !q.ink)?.paper;
    const kind = layer.kind === 'tape' ? null : paperOf(paper?.id ?? 'cardstock');
    // the cells whose middle the paper really covers (a rim round it would stay clean as a pale sliver)
    const cells: number[] = [];
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const [x, y] = at(i, j);
        if (x < 0 || y < 0 || x >= cardW || y >= cardH) continue;
        if (ground.onCard[j * w + i] && covered[Math.floor(y * fine) * ids.width + Math.floor(x * fine)]) cells.push(j * w + i);
      }
    if (!cells.length) continue;
    const moves = layer.kind === 'image' || layer.kind === 'shape' || layer.kind === 'text';
    let slot = 0;
    if (moves && pieces.length < MAX_PIECES) {
      let sx = 0, sy = 0;
      for (const c of cells) {
        sx += c % w;
        sy += (c / w) | 0;
      }
      const glue = resolveLook(p, layer).glue.type;
      const [cx, cy] = at(sx / cells.length - 0.5, sy / cells.length - 0.5);
      slot = pieces.length + 1;
      pieces.push({ id: layer.id, slot, level, cx, cy, soluble: SOLUBLE[glue] ?? 0.1, cells });
    }
    for (const c of cells) {
      ground.z[c] = 0.35 + 0.5 * level;
      meta[c * 4] = slot;
      meta[c * 4 + 1] = level;
      ground.dyeLeft[c] = 0;
      if (!kind || paper?.metallic || ('sticker' in layer && layer.sticker)) {
        // tape, foil and stickers: water runs over them and leaves nothing
        ground.cap[c] = 0;
        ground.rate[c] = 0;
        meta[c * 4 + 3] = 255;
        continue;
      }
      ground.cap[c] = kind.cap;
      ground.rate[c] = kind.rate;
      if (layer.kind === 'image') continue;
      const [x, y] = at(c % w, (c / w) | 0);
      const q = pixel(x, y);
      dye(ground, c, picture[q], picture[q + 1], picture[q + 2], kind.dye);
    }
  }

  const ig = ids.getContext('2d', { willReadFrequently: true })!;
  for (const layer of order) {
    const rings: [number, number][][] = [];
    if (layer.kind === 'tape') {
      const m = layerMatrix(layer, undefined);
      rings.push(tapeOutline(tapePose(layer), layer.lengthMm, layer.widthMm).map(([x, y]) => mat3Apply(m, x * k, y * k)));
    } else {
      const built = engine.builder.latest(layer.id);
      const m = layerMatrix(layer, built);
      for (const q of built?.pieces ?? []) if (!q.ink) for (const ring of q.rings) rings.push(ring.map(([x, y]) => mat3Apply(m, x, y)));
    }
    const slot = pieces.find((q) => q.id === layer.id)?.slot ?? 0;
    ig.fillStyle = ig.strokeStyle = `rgb(${slot * 10},${burn.level.get(layer.id)! * 40},0)`;
    ig.lineWidth = 0.7 * fine;
    ig.lineJoin = 'round';
    for (const ring of rings) {
      ig.beginPath();
      for (const [x, y] of ring) ig.lineTo((x / k) * fine, (y / k) * fine);
      ig.closePath();
      ig.fill();
      ig.stroke();
    }
  }
  const px = ig.getImageData(0, 0, ids.width, ids.height);
  for (let i = 3; i < px.data.length; i += 4) {
    if (px.data[i] < 128) px.data[i - 3] = px.data[i - 2] = 0;
    px.data[i] = 255;
  }
  ig.putImageData(px, 0, 0);

  // drawings: what the picture loses without that layer
  for (const layer of p.layers) {
    const what = marksOf(layer);
    if (!what) continue;
    const without = await shoot(p.layers.filter((x) => x.id !== layer.id));
    const gone = read(without, colW, colH);
    for (let c = 0; c < n; c++) {
      if (!ground.onCard[c]) continue;
      const [x, y] = at(c % w, (c / w) | 0);
      const q = pixel(x, y);
      if (Math.abs(gone[q] - picture[q]) + Math.abs(gone[q + 1] - picture[q + 1]) + Math.abs(gone[q + 2] - picture[q + 2]) < 45) continue;
      if (what === 'wax') {
        ground.wax[c] = 1;
        ground.cap[c] = 0;
        ground.dyeLeft[c] = 0;
        ground.z[c] += 0.12;
        meta[c * 4 + 2] = 255;
      } else {
        dye(ground, c, picture[q], picture[q + 1], picture[q + 2], 1.5);
        if (ground.dyeLeft[c] > 0) ground.felt[c] = 1;
      }
    }
    if (what === 'wax') {
      const a = read(without, ids.width, ids.height), b = read(levels[top], ids.width, ids.height);
      const px = ig.getImageData(0, 0, ids.width, ids.height);
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) >= 45) px.data[i + 2] = 255;
      ig.putImageData(px, 0, 0);
    }
    without.close();
  }
  return { project: p, ground, levels, under, meta, ids, pieces, owners, owner, ownerW, ownerH, fine, w, h };
}

/** What a colour can give off: its absorbance, when it is a colour at all. */
function dye(g: Ground, c: number, r: number, gr: number, b: number, strength: number): void {
  const sat = (Math.max(r, gr, b) - Math.min(r, gr, b)) / 255;
  if (sat < 0.18) return;
  const s = strength * Math.min(1, (sat - 0.18) * 2.2);
  g.dye[c * 3] = s * Math.min(2, -Math.log(Math.max(0.12, r / 245)));
  g.dye[c * 3 + 1] = s * Math.min(2, -Math.log(Math.max(0.12, gr / 245)));
  g.dye[c * 3 + 2] = s * Math.min(2, -Math.log(Math.max(0.12, b / 245)));
  g.dyeLeft[c] = 1;
}
