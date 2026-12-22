/**
 * Draws the cut-out kit: the sheets of pieces (printed colours only, no shadows, a thin cutting line outside each), the
 * card's own face when it is not plain white, and a guide with a picture of the finished card that shows the numbers.
 */
import { layerMatrix, type Engine } from '../engine/Engine';
import { onEngine } from './engineFor';
import { shoot } from './shot';
import { layerScaleXY } from '../engine/layerGeometry';
import { isBehind, isWindow } from '../model/candle';
import { groupIndex } from '../model/groups';
import type { Project } from '../model/types';
import { mat3Apply } from '../render/glkit';
import { mmToPx, pxToMm } from '../model/units';
import type { BuiltPiece } from '../build/types';
import { SHEETS, SHEET_MARGIN_MM, type SheetId } from './fold';
import { setJpegDpi } from './imageMeta';
import { KIT_LABEL_MM, kitScale, packKit } from './kit';
import type { PdfSheet } from './pdf';

const DPI = 300;
const FONT = "'Patrick Hand', 'Segoe UI', sans-serif";
const px = (mm: number) => mmToPx(mm, DPI);

interface KitPiece {
  n: number;
  name: string;
  piece: BuiltPiece;
  /** Build px to card mm. */
  kx: number;
  ky: number;
  flipX: boolean;
  /** Bounding box of the cut outline, build px. */
  box: { x: number; y: number; w: number; h: number };
  /** Middle of the piece on the card, mm. */
  at: [number, number];
}

/** The pieces of the card, bottom first: that is the order they are glued in. */
async function collect(engine: Engine, project: Project): Promise<{ pieces: KitPiece[]; extras: string[] }> {
  await engine.whenIdle();
  const seen = groupIndex(project);
  const dpi = project.canvas.dpi;
  const pieces: KitPiece[] = [];
  const extras = new Set<string>();
  for (const layer of project.layers) {
    if (!seen.visible(layer)) continue;
    if (layer.kind === 'tape') extras.add('sticky tape');
    else if (layer.kind === 'glitter') extras.add('glitter');
    else if (layer.kind === 'craft') extras.add('the craft box things (buttons, yarn, cotton wool or eyes)');
    else if (layer.kind === 'text' && layer.written) extras.add('a pen, for the handwriting');
    if (layer.kind !== 'image' && layer.kind !== 'text' && layer.kind !== 'shape') continue;
    if (isWindow(layer)) {
      extras.add(layer.window.tissue ? 'a knife for the windows and tissue paper to glue behind them' : 'a knife for the windows');
      continue;
    }
    const built = engine.builder.latest(layer.id);
    if (!built) throw new Error('A piece is still being cut. Try again in a moment.');
    const m = layerMatrix(layer, built);
    const t = layer.transform;
    const [sx, sy] = layerScaleXY(t, built.buildScale);
    const kx = pxToMm(Math.abs(sx), dpi);
    const ky = pxToMm(Math.abs(sy), dpi);
    for (const piece of built.pieces) {
      const points = piece.rings.flat();
      if (!points.length) continue;
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      const [cx, cy] = mat3Apply(m, box.x + box.w / 2, box.y + box.h / 2);
      pieces.push({ n: pieces.length + 1, name: isBehind(layer) ? `${layer.name} (behind the card)` : layer.name, piece, kx, ky, flipX: !!t.flipX, box, at: [pxToMm(cx, dpi), pxToMm(cy, dpi)] });
    }
  }
  return { pieces, extras: [...extras] };
}

const surface = (p: BuiltPiece): OffscreenCanvas => {
  const c = new OffscreenCanvas(p.albedo.width, p.albedo.height);
  const data = new ImageData(new Uint8ClampedArray(p.albedo.data), p.albedo.width, p.albedo.height);
  // alpha marks the subject, not the paper: the whole cut piece is printed
  for (let i = 3; i < data.data.length; i += 4) data.data[i] = 255;
  c.getContext('2d')!.putImageData(data, 0, 0);
  return c;
};

/** One piece, centred on (cx, cy) px of the sheet. */
function drawPiece(ctx: OffscreenCanvasRenderingContext2D, k: KitPiece, cx: number, cy: number, scale: number, turned: boolean): void {
  const sx = px(k.kx) * scale * (k.flipX ? -1 : 1);
  const sy = px(k.ky) * scale;
  const outline = () => {
    ctx.beginPath();
    for (const ring of k.piece.rings) {
      ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    }
  };
  ctx.save();
  ctx.translate(cx, cy);
  if (turned) ctx.rotate(Math.PI / 2);
  ctx.scale(sx, sy);
  ctx.translate(-(k.box.x + k.box.w / 2), -(k.box.y + k.box.h / 2));
  outline();
  // twice the width, then the piece on top: only the half outside it is left
  ctx.lineWidth = (2 * px(0.25)) / Math.sqrt(Math.abs(sx * sy));
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#555555';
  ctx.stroke();
  ctx.clip('evenodd');
  ctx.drawImage(surface(k.piece), k.piece.x, k.piece.y, k.piece.width, k.piece.height);
  ctx.restore();
}

function page(sheet: SheetId): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const s = SHEETS[sheet];
  const c = new OffscreenCanvas(Math.round(px(s.shortMm)), Math.round(px(s.longMm)));
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  return [c, ctx];
}

function label(ctx: OffscreenCanvasRenderingContext2D, text: string, x: number, y: number, mm = 3.6): void {
  ctx.fillStyle = '#222222';
  ctx.font = `${px(mm)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(text, x, y);
}

/** A number in a white circle, readable on any colour. */
function badge(ctx: OffscreenCanvasRenderingContext2D, n: number, x: number, y: number): void {
  const r = px(2.8);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = px(0.3);
  ctx.strokeStyle = '#222222';
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.font = `bold ${px(3.2)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), x, y + px(0.2));
}

/** Plain white card stock needs no printing: the face is printed only when it has a colour or a picture. */
function isPlain(face: ImageBitmap): boolean {
  const c = new OffscreenCanvas(32, 32);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(face, 0, 0, 32, 32);
  const d = ctx.getImageData(1, 1, 30, 30).data;
  for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) < 214 || Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 14) return false;
  return true;
}

export interface Kit {
  pages: OffscreenCanvas[];
  pieces: number;
  /** 1 = true size. */
  scale: number;
}

/**
 * The kit of `project` (the plain copy made for printing), for paper `sheet`. `cardMm` is the card's size;
 * `renderScale` the scale at which the finished card is photographed for the guide.
 */
export async function makeKit(project: Project, cardMm: [number, number], sheet: SheetId): Promise<Kit> {
  await document.fonts?.load(`24px ${FONT}`).catch(() => undefined);
  const { pieces, extras } = await onEngine(project, (e) => collect(e, project));
  const [cw, ch] = cardMm;
  const sizes = pieces.map((k) => ({ n: k.n, w: k.box.w * k.kx, h: k.box.h * k.ky }));
  const scale = kitScale([...sizes, { w: cw, h: ch }], sheet);
  const laid = packKit(
    sizes.map((s) => ({ n: s.n, w: s.w * scale, h: s.h * scale })),
    sheet,
  );
  const pages: OffscreenCanvas[] = [];
  const s = SHEETS[sheet];

  // ---- the guide: the finished card with the numbers, then what else is needed
  const shot = async (p: Project) => createImageBitmap(await shoot(p, Math.min(1, 1600 / Math.max(p.canvas.widthPx, p.canvas.heightPx)), true));
  const finished = await shot(project);
  const face = await shot({ ...project, layers: project.layers.filter(isWindow) });
  const printFace = !isPlain(face);
  const [guide, g] = page(sheet);
  const picW = Math.min(s.shortMm - 2 * SHEET_MARGIN_MM, cw * scale, 150);
  const k = picW / cw;
  const picH = ch * k;
  const left = (s.shortMm - picW) / 2;
  const top = SHEET_MARGIN_MM + 14;
  label(g, 'How it goes together', px(s.shortMm / 2), px(SHEET_MARGIN_MM), 7);
  g.drawImage(finished, px(left), px(top), px(picW), px(picH));
  g.strokeStyle = '#999999';
  g.lineWidth = 2;
  g.strokeRect(px(left), px(top), px(picW), px(picH));
  const taken: [number, number][] = [];
  for (const p of pieces) {
    let x = Math.min(picW - 3, Math.max(3, p.at[0] * k));
    let y = Math.min(picH - 3, Math.max(3, p.at[1] * k));
    // numbers that would lie on each other move aside
    for (let tries = 0; tries < 24 && taken.some(([a, b]) => Math.hypot(a - x, b - y) < 5.8); tries++) {
      x += 6 * Math.cos(tries * 2.4);
      y += 6 * Math.sin(tries * 2.4);
    }
    taken.push([x, y]);
    badge(g, p.n, px(left + x), px(top + y));
  }
  let line = top + picH + 6;
  const size = `${Math.round(cw * scale)} × ${Math.round(ch * scale)} mm`;
  const words = [
    'Cut the pieces out along the thin lines. Glue them on in number order, 1 first.',
    printFace ? `The card itself: cut out the last sheet (${size}).` : `The card itself: white card stock, ${size}.`,
    `You also need: scissors, a glue stick${extras.length ? `, ${extras.join(' and ')}` : ''}.`,
    ...(scale < 0.995 ? [`Everything is ${Math.round(scale * 100)}% of its real size, so that it fits this paper.`] : []),
  ];
  for (const w of words) {
    label(g, w, px(s.shortMm / 2), px(line));
    line += 5.5;
  }
  // the pieces by name, in two columns, as far as the sheet goes
  const names = [...pieces.reduce((m, p) => m.set(p.name, [...(m.get(p.name) ?? []), p.n]), new Map<string, number[]>())].map(([name, ns]) => `${ns.length > 2 ? `${ns[0]} to ${ns[ns.length - 1]}` : ns.join(', ')}  ${name}`);
  names.forEach((name, i) => {
    const y = line + 2 + Math.floor(i / 2) * 5;
    if (y < s.longMm - SHEET_MARGIN_MM - 4) label(g, name.slice(0, 40), px(s.shortMm * (i % 2 ? 0.72 : 0.28)), px(y), 3.2);
  });
  pages.push(guide);

  // ---- the pieces
  for (let n = 0; n < laid.sheets; n++) {
    const [c, ctx] = page(sheet);
    for (const at of laid.placed.filter((p) => p.sheet === n)) {
      drawPiece(ctx, pieces[at.n - 1], px(at.x + at.w / 2), px(at.y + at.h / 2), scale, at.turned);
      label(ctx, String(at.n), px(at.x + at.w / 2), px(at.y + at.h + 0.8), KIT_LABEL_MM - 1.4);
    }
    pages.push(c);
  }

  if (printFace) {
    const [c, ctx] = page(sheet);
    const x = px((s.shortMm - cw * scale) / 2);
    const y = px((s.longMm - ch * scale) / 2);
    ctx.drawImage(face, x, y, px(cw * scale), px(ch * scale));
    ctx.strokeStyle = '#555555';
    ctx.lineWidth = px(0.25);
    ctx.strokeRect(x, y, px(cw * scale), px(ch * scale));
    pages.push(c);
  }
  finished.close();
  face.close();
  return { pages, pieces: pieces.length, scale };
}

export async function kitSheets(kit: Kit, sheet: SheetId, quality: number): Promise<PdfSheet[]> {
  const s = SHEETS[sheet];
  const sheets: PdfSheet[] = [];
  for (const c of kit.pages) {
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality });
    const jpeg = setJpegDpi(new Uint8Array(await blob.arrayBuffer()), DPI);
    sheets.push({ widthMm: s.shortMm, heightMm: s.longMm, pictures: [{ jpeg, widthPx: c.width, heightPx: c.height, box: { x: 0, y: 0, w: s.shortMm, h: s.longMm } }] });
  }
  return sheets;
}
