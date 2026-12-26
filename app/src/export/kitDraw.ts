/**
 * Draws the cut-out kit: the sheets of pieces (printed colours only, no shadows, a thin cutting line outside each), the
 * card's own face when it is not plain white, and a guide with a picture of the finished card that shows the numbers.
 */
import { layerMatrix, pointInRings, type Engine } from '../engine/Engine';
import { craftSkill, threadStrokes } from '../craftbox/model';
import { prickPlan } from '../craftbox/sewn';
import { seamLines, SEAM_INSET_MM } from '../craftbox/stitches';
import { resolveLook } from '../model/look';
import { onEngine } from './engineFor';
import { shoot } from './shot';
import { layerScaleXY } from '../engine/layerGeometry';
import { isBehind, isWindow } from '../model/candle';
import { cardOutline } from '../cut/cardOutline';
import { beyondCard, sticksOut } from '../model/cardShapes';
import { groupIndex } from '../model/groups';

import type { BuildGuide } from '../mech/build';
import { hasMechanism } from '../mech/tag';
import type { ID, Project } from '../model/types';
import { mat3Apply, mat3Invert } from '../render/glkit';
import { mmToPx, pxToMm } from '../model/units';
import type { BuiltPiece } from '../build/types';
import { cutSizeMm } from './choices';
import { SHEETS, SHEET_MARGIN_MM, type SheetId } from './fold';
import { setJpegDpi } from './imageMeta';
import { KIT_LABEL_MM, kitScale, packKit, placeNumbers } from './kit';
import { onPaper } from './outlineDraw';
import type { PdfSheet } from './pdf';

const DPI = 300;
const FONT = "'Patrick Hand', 'Segoe UI', sans-serif";
const px = (mm: number) => mmToPx(mm, DPI);

interface KitPiece {
  n: number;
  layer: ID;
  /** Where to fold it and where a pin or a string goes through (moving parts), build px. */
  marks?: { kind: 'fold' | 'pin' | 'string'; pts: [number, number][] }[];
  /** A sewn piece: the dotted way of the thread and the holes to prick, build px. */
  prick?: { lines: [number, number][][]; holes: [number, number][] };
  /** Needle-tool holes to prick in this piece, build px. */
  dots?: [number, number][];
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
  /** The card's own outline cuts something off it. */
  over: boolean;
}

/** The pieces of the card, bottom first: that is the order they are glued in. */
async function collect(engine: Engine, project: Project): Promise<{ pieces: KitPiece[]; extras: string[]; moving: BuildGuide | null }> {
  await engine.whenIdle();
  const seen = groupIndex(project);
  const dpi = project.canvas.dpi;
  const pieces: KitPiece[] = [];
  const extras = new Set<string>();
  const card = project.background.shape ? cardOutline(project) : null;
  for (const layer of project.layers) {
    if (!seen.visible(layer) && !layer.moves?.off) continue;
    // (the pins and the string of a moving part are asked for by name)
    if (layer.kind === 'craft' && layer.moves && !layer.moves.on) continue;
    if (layer.kind === 'tape') extras.add('sticky tape');
    else if (layer.kind === 'glitter') extras.add('glitter');
    else if (layer.kind === 'craft') {
      if (layer.craft === 'thread' || layer.sewn) extras.add('a needle and thread');
      if (layer.craft === 'pins') extras.add('a needle');
      else if (layer.craft !== 'thread') extras.add('the craft box things (buttons, yarn, cotton wool or eyes)');
    }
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
      const own = card && !sticksOut(project, layer) ? card : null;
      if (own && !lands(piece.rings, box, m, own.rings)) continue;
      let prick: KitPiece['prick'];
      const look = resolveLook(project, layer);
      if (look.glue.type === 'stitched') {
        extras.add('a needle and thread');
        const ppm = kx > 0 ? 1 / kx : 1; // build px per card mm
        const plan = prickPlan(seamLines(piece.rings.map((r) => r.map(([x, y]): [number, number] => [x / ppm, y / ppm])), SEAM_INSET_MM), look.glue.stitch ?? 'running', look.cut.skill, layer.seed, false, true);
        const back = ([x, y]: [number, number]): [number, number] => [x * ppm, y * ppm];
        prick = { lines: plan.lines.map((l) => l.map(back)), holes: plan.holes.map(back) };
      }
      const toBuild = mat3Invert(m), local = layerMatrix(layer, null);
      const dots = Object.values(layer.punctures ?? {}).flatMap((h) => h.flatMap((v, i): [number, number][] => {
        if (i % 3) return [];
        const at = mat3Apply(toBuild, ...mat3Apply(local, v, h[i + 1])) as [number, number];
        return pointInRings(piece.rings, ...at) ? [at] : [];
      }));
      if (dots.length) extras.add('a needle');
      pieces.push({ ...(dots.length ? { dots } : {}), ...(prick ? { prick } : {}), n: pieces.length + 1, layer: layer.id, name: isBehind(layer) ? `${layer.name} (behind the card)` : layer.name, piece, kx, ky, flipX: !!t.flipX, box, at: [pxToMm(cx, dpi), pxToMm(cy, dpi)], over: !!own && points.some(([x, y]) => !pointInRings(own.rings, ...(mat3Apply(m, x, y) as [number, number]))) });
    }
  }
  const moving = hasMechanism(project.layers) ? await movingParts(engine, project, pieces) : null;
  return { pieces, extras: [...extras, ...(moving?.needs ?? [])], moving };
}

/** Is any of this piece on a card with a shape? One that lies quite beside it is not on the finished card, so it is not in the kit. */
function lands(rings: BuiltPiece['rings'], box: KitPiece['box'], m: Parameters<typeof mat3Apply>[0], card: BuiltPiece['rings']): boolean {
  const on = (x: number, y: number): boolean => pointInRings(card, ...(mat3Apply(m, x, y) as [number, number]));
  if (rings.some((r) => r.some(([x, y]) => on(x, y)))) return true;
  // (a large sheet can lie over the whole card with its own edge outside it)
  const N = 16;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const x = box.x + (box.w * i) / N, y = box.y + (box.h * j) / N;
    if (pointInRings(rings, x, y) && on(x, y)) return true;
  }
  return false;
}

/** Folds, holes and steps for the parts that move. */
async function movingParts(engine: Engine, project: Project, pieces: KitPiece[]): Promise<BuildGuide | null> {
  const [{ buildGuide }, { geoOf }, { resolveMechanisms }, { apply, inv, layerToCard, mul }] = await Promise.all([import('../mech/build'), import('../mech/art'), import('../mech/resolve'), import('../mech/frames')]);
  const geo = geoOf(engine, project);
  const found = resolveMechanisms(project, geo);
  if (!found.mechs.length) return null;
  const guide = buildGuide(project, geo, found, (id) => {
    const ns = pieces.filter((k) => k.layer === id).map((k) => k.n);
    return ns.length > 2 ? `${ns[0]} to ${ns[ns.length - 1]}` : ns.join(' and ');
  });
  for (const mark of guide.marks) {
    const layer = project.layers.find((l) => l.id === mark.id)!;
    const built = engine.builder.latest(layer.id);
    const k = pieces.find((x) => x.layer === mark.id);
    if (!built || !k) continue;
    const m = layerMatrix(layer, built);
    const to = mul(inv([m[0], m[1], m[3], m[4], m[6], m[7]]), layerToCard(layer));
    (k.marks ??= []).push({ kind: mark.kind, pts: mark.pts.map((q) => apply(to, q)) });
  }
  return guide;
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
  const mm = 1 / Math.sqrt(Math.abs(sx * sy)); // (build px for one px of the sheet)
  for (const mark of k.marks ?? []) {
    ctx.beginPath();
    const [[x, y], end] = mark.pts;
    const r = px(1.6) * mm;
    if (mark.kind === 'fold') {
      ctx.moveTo(x, y);
      ctx.lineTo(...end);
      ctx.setLineDash([px(2) * mm, px(1.4) * mm]);
    } else if (mark.kind === 'pin') {
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
    } else ctx.arc(x, y, r * 0.5, 0, 2 * Math.PI);
    // dark on white: it shows on paper of any colour
    for (const [color, w] of [['#ffffff', 0.7], ['#222222', 0.25]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = px(w) * mm;
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  if (k.prick) drawPrick(ctx, k.prick, px(1) * mm);
  if (k.dots) drawDots(ctx, k.dots, px(1) * mm);
  ctx.restore();
}

/** A dotted line with a ring at every hole; `mm`: one printed millimetre in the units of the points. Dark on white, to show on any paper. */
function drawPrick(ctx: OffscreenCanvasRenderingContext2D, plan: NonNullable<KitPiece['prick']>, mm: number): void {
  ctx.lineCap = 'round';
  ctx.setLineDash([0.01 * mm, 1.1 * mm]);
  for (const [color, w] of [['#ffffff', 0.75], ['#222222', 0.4]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w * mm;
    ctx.beginPath();
    for (const l of plan.lines) l.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const [x, y] of plan.holes) {
    ctx.beginPath();
    ctx.arc(x, y, 0.55 * mm, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 0.28 * mm;
    ctx.strokeStyle = '#222222';
    ctx.stroke();
  }
}

/** A dot to prick at, ringed white to show on any paper. */
function drawDots(ctx: OffscreenCanvasRenderingContext2D, dots: readonly [number, number][], mm: number): void {
  for (const [r, color] of [[0.5, '#ffffff'], [0.3, '#222222']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [x, y] of dots) (ctx.moveTo(x + r * mm, y), ctx.arc(x, y, r * mm, 0, 2 * Math.PI));
    ctx.fill();
  }
}

/** The needle-tool holes of the card itself, card mm. */
function cardDots(project: Project): [number, number][] {
  const seen = groupIndex(project);
  const pxMm = project.canvas.dpi / 25.4;
  return project.layers.flatMap((l) => {
    if (l.kind !== 'craft' || l.craft !== 'pins' || !seen.visible(l)) return [];
    const m = layerMatrix(l, null);
    return (l.holes ?? []).flatMap((v, i, h): [number, number][] => {
      if (i % 3) return [];
      const [x, y] = mat3Apply(m, v, h[i + 1]);
      return [[x / pxMm, y / pxMm]];
    });
  });
}

/** The lines and words sewn into the card itself, in card mm. */
function cardPrick(project: Project): NonNullable<KitPiece['prick']>[] {
  const seen = groupIndex(project);
  const pxMm = project.canvas.dpi / 25.4;
  return project.layers.flatMap((l) => {
    if (l.kind !== 'craft' || l.craft !== 'thread' || !seen.visible(l)) return [];
    const m = layerMatrix(l, null);
    const lines = threadStrokes(l, pxMm).map((s) => s.map(([x, y]): [number, number] => [x / pxMm, y / pxMm]));
    const plan = prickPlan(lines, l.stitch ?? 'back', craftSkill(project, l), l.seed, !!l.word, false);
    const at = ([x, y]: [number, number]): [number, number] => {
      const [cx, cy] = mat3Apply(m, x * pxMm, y * pxMm);
      return [cx / pxMm, cy / pxMm];
    };
    return [{ lines: plan.lines.map((s) => s.map(at)), holes: plan.holes.map(at) }];
  });
}

/** The page about the parts that move: how each is put together. */
function movingPage(sheet: SheetId, guide: BuildGuide): OffscreenCanvas {
  const s = SHEETS[sheet];
  const [c, g] = page(sheet);
  label(g, 'The parts that move', px(s.shortMm / 2), px(SHEET_MARGIN_MM), 7);
  g.textAlign = 'left';
  const left = SHEET_MARGIN_MM + 8;
  const wide = px(s.shortMm - SHEET_MARGIN_MM - left - 4);
  let y = SHEET_MARGIN_MM + 14;
  const write = (text: string, x: number, mm: number): void => {
    g.font = `${px(mm)}px ${FONT}`;
    let row = '';
    for (const word of [...text.split(' '), '']) {
      const next = row ? `${row} ${word}` : word;
      if (word && g.measureText(next).width < wide) {
        row = next;
        continue;
      }
      g.fillText(row, px(x), px(y));
      y += mm * 1.35;
      row = word;
    }
  };
  write('Dashed line: fold. Cross: a hole for a pin. Small ring: a hole for the string. The numbers are the ones on the pieces.', left, 3.8);
  for (const b of guide.blocks) {
    y += 4;
    write(b.title, left, 5.2);
    b.steps.forEach((step, i) => {
      g.font = `${px(4)}px ${FONT}`;
      g.fillText(`${i + 1}.`, px(left), px(y));
      write(step, left + 7, 4);
      y += 0.8;
    });
  }
  return c;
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
  const { pieces, extras, moving } = await onEngine(project, (e) => collect(e, project));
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
  const threads = cardPrick(project);
  const pins = cardDots(project);
  // (a card with a shape is always printed: its outline is what one cuts along)
  const shape = project.background.shape;
  const printFace = !!shape || !isPlain(face) || threads.length > 0 || pins.length > 0;
  /** A picture that ends at the card's own outline, with the line round it: where to draw it for a card at (x, y), `mm` = sheet px for one mm of the card. */
  const outlined = (img: ImageBitmap, room: number, x: number, y: number, mm: number): [OffscreenCanvas, number, number, number, number] => {
    const ppm = img.width / (cw + 2 * room), pad = 1, { canvas } = onPaper(img, { pxPerMm: ppm, padMm: pad, runMm: 0, line: true });
    const off = (room + Math.round(pad * ppm) / ppm) * mm;
    return [canvas, x - off, y - off, (canvas.width / ppm) * mm, (canvas.height / ppm) * mm];
  };
  const [guide, g] = page(sheet);
  const picW = Math.min(s.shortMm - 2 * SHEET_MARGIN_MM, cw * scale, 150);
  const k = picW / cw;
  const picH = ch * k;
  const left = (s.shortMm - picW) / 2;
  const top = SHEET_MARGIN_MM + 14;
  label(g, 'How it goes together', px(s.shortMm / 2), px(SHEET_MARGIN_MM), 7);
  const room = beyondCard(project), beyond = room?.edge ? undefined : room; // (on paper a torn rectangle is its rectangle)
  if (beyond) g.drawImage(...outlined(finished, pxToMm(beyond.px, project.canvas.dpi), px(left), px(top), px(k)));
  else {
    g.drawImage(finished, px(left), px(top), px(picW), px(picH));
    g.strokeStyle = '#999999';
    g.lineWidth = 2;
    g.strokeRect(px(left), px(top), px(picW), px(picH));
  }
  // (what lies behind a cover or in a pocket is named on the page about the moving parts, not here)
  const shown = pieces.filter((p) => !moving?.inside.includes(p.layer));
  const dpi = project.canvas.dpi;
  placeNumbers(shown.map((p) => {
    const spot = moving?.spots.get(p.layer);
    return spot ? [pxToMm(spot[0], dpi) * k, pxToMm(spot[1], dpi) * k] : [p.at[0] * k, p.at[1] * k];
  }), picW, picH).forEach(([x, y], i) => badge(g, shown[i].n, px(left + x), px(top + y)));
  let line = top + picH + 6;
  const [sw, sh] = shape ? cutSizeMm({ ...project, layers: [] }) : [cw, ch];
  const size = `${Math.round(sw * scale)} × ${Math.round(sh * scale)} mm`;
  const all = ['scissors', 'a glue stick', ...extras];
  const words = [
    'Cut the pieces out along the thin lines. Glue them on in number order, 1 first.',
    ...(extras.includes('a needle and thread') ? ['Where there is a dotted line, prick the holes with the needle and sew through them instead of gluing.'] : []),
    ...(extras.includes('a needle') ? ['Where there are dots, prick a hole with the needle. Then stand a light behind the card and the picture shines.'] : []),
    ...(moving ? [`Not the parts that move: how they are put together is on the next sheet.${moving.inside.length ? ' It also names the pieces hidden behind them.' : ''}`] : []),
    printFace ? `The card itself: cut out the last sheet (${size}).` : `The card itself: white card stock, ${size}.`,
    ...(pieces.some((p) => p.over) ? ['What reaches over the edge of the card: cut it off along the card.'] : []),
    `You also need: ${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}.`,
    ...(scale < 0.995 ? [`Everything is ${Math.round(scale * 100)}% of its real size, so that it fits this paper.`] : []),
  ];
  const widest = px(s.shortMm - 2 * SHEET_MARGIN_MM);
  for (const w of words) {
    // (a long list goes on in a second line)
    let row = '';
    for (const word of w.split(' ')) {
      const next = row ? `${row} ${word}` : word;
      g.font = `${px(3.6)}px ${FONT}`;
      if (row && g.measureText(next).width > widest) {
        label(g, row, px(s.shortMm / 2), px(line));
        line += 5.5;
        row = word;
      } else row = next;
    }
    label(g, row, px(s.shortMm / 2), px(line));
    line += 5.5;
  }
  // the pieces by name, in two columns, as far as the sheet goes
  const names = [...pieces.reduce((m, p) => m.set(p.name, [...(m.get(p.name) ?? []), p.n]), new Map<string, number[]>())].map(([name, ns]) => `${ns.length > 2 ? `${ns[0]} to ${ns[ns.length - 1]}` : ns.join(', ')}  ${name}`);
  names.forEach((name, i) => {
    const y = line + 2 + Math.floor(i / 2) * 5;
    if (y < s.longMm - SHEET_MARGIN_MM - 4) label(g, name.slice(0, 40), px(s.shortMm * (i % 2 ? 0.72 : 0.28)), px(y), 3.2);
  });
  pages.push(guide);
  if (moving) pages.push(movingPage(sheet, moving));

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
    if (shape) ctx.drawImage(...outlined(face, 0, x, y, px(scale)));
    else {
      ctx.drawImage(face, x, y, px(cw * scale), px(ch * scale));
      ctx.strokeStyle = '#555555';
      ctx.lineWidth = px(0.25);
      ctx.strokeRect(x, y, px(cw * scale), px(ch * scale));
    }
    drawDots(ctx, pins.map(([u, v]): [number, number] => [x + px(u * scale), y + px(v * scale)]), px(1));
    for (const plan of threads) {
      const to = ([u, v]: [number, number]): [number, number] => [x + px(u * scale), y + px(v * scale)];
      drawPrick(ctx, { lines: plan.lines.map((l) => l.map(to)), holes: plan.holes.map(to) }, px(1));
    }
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
