/**
 * "An advent calendar": one press. The card is drawn by the program's own renderer: as it is, by candlelight, with the numbers on,
 * and a second sheet of what waits behind the doors. The page only ever gets those pictures and measures.
 */
import { createOffscreenEngine } from '../engine/offscreen';
import type { Engine } from '../engine/Engine';
import { layerMatrix } from '../engine/Engine';
import { createCraftLayer } from '../craftbox/model';
import { createImageLayer, createShapeLayer, createTextLayer } from '../model/factory';
import { captureFor, withCapture } from '../model/capture';
import { DEFAULT_STICKER } from '../model/sticker';
import { resolveLook } from '../model/look';
import { TISSUES } from '../model/candle';
import type { ImageLayer, Layer, Project, ShapeKind, Vec2 } from '../model/types';
import { mat3Apply } from '../render/glkit';
import { newRecipe } from '../snowflake/ops';
import { surpriseSnips } from '../snowflake/surprise';
import { unfold } from '../snowflake/geometry';
import { layoutDoors, rng, type Box, type DoorPlan } from './layout';
import { ADVENT_FILE, buildAdventPage, type PageData, type PageDoor } from './page';
import { JOKES, MERRY, PEEK, PEEKED, REFUSALS, drawSlip, loadHand, ordinal } from './slips';

export interface AdventOptions {
  /** Fixed for a repeatable calendar (films, tests). */
  seed?: number;
  /** The December it is for; default: this year's, or next year's after the 25th. */
  year?: number;
  onStage?(words: string): void;
}

export interface Advent {
  blob: Blob;
  file: string;
  /** For looking at while working. */
  doors: DoorPlan[];
  parts: Record<string, number>;
}

/** Picture px per canvas px. */
const FRONT = 0.72;
const CELL = 0.9;

async function address(c: OffscreenCanvas, type: 'image/jpeg' | 'image/webp', quality: number): Promise<string> {
  const blob = await c.convertToBlob({ type, quality });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type === 'image/webp' || blob.type === 'image/jpeg' ? blob.type : 'image/png'};base64,${btoa(s)}`;
}

/** The card with no table, camera or frame around it. */
const clean = (p: Project): Project => ({ ...p, finish: withCapture({ ...p.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 } })) });

async function draw(e: Engine, p: Project, scale: number): Promise<OffscreenCanvas> {
  e.setProject(p);
  await e.whenIdle();
  const bmp = await createImageBitmap(await e.exportPng(scale, 'final', p));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  return c;
}

/** Cut outlines of a layer, canvas px. */
function rings(e: Engine, l: Layer): Vec2[][] {
  if (l.kind === 'craft') return e.outlines(l.id) as Vec2[][];
  const built = e.builder.latest(l.id);
  if (!built) return [];
  const m = layerMatrix(l, built);
  return built.pieces.flatMap((pc) => pc.rings.map((ring) => ring.map(([x, y]) => mat3Apply(m, x, y) as Vec2)));
}

function bbox(rs: readonly Vec2[][]): Box | null {
  let b: Box | null = null;
  for (const r of rs) for (const [x, y] of r) b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y];
  return b;
}

/** The part of a sheet's picture inside `box` (canvas px), sheet drawn at `scale`. */
function crop(sheet: OffscreenCanvas, box: Box, scale: number): OffscreenCanvas {
  const c = new OffscreenCanvas(Math.max(1, Math.round((box[2] - box[0]) * scale)), Math.max(1, Math.round((box[3] - box[1]) * scale)));
  c.getContext('2d')!.drawImage(sheet, box[0] * scale, box[1] * scale, (box[2] - box[0]) * scale, (box[3] - box[1]) * scale, 0, 0, c.width, c.height);
  return c;
}

/** Cut along the outlines of layers out of a sheet's picture. */
function cutOut(e: Engine, sheet: OffscreenCanvas, layers: readonly Layer[], scale: number, grow = 0): { canvas: OffscreenCanvas; box: Box } {
  const all = layers.flatMap((l) => rings(e, l));
  const b = bbox(all)!;
  const box: Box = [b[0] - 2 - grow, b[1] - 2 - grow, b[2] + 2 + grow, b[3] + 2 + grow];
  const c = new OffscreenCanvas(Math.round((box[2] - box[0]) * scale), Math.round((box[3] - box[1]) * scale));
  const g = c.getContext('2d')!;
  g.setTransform(scale, 0, 0, scale, -box[0] * scale, -box[1] * scale);
  g.beginPath();
  for (const r of all) {
    r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }
  g.fillStyle = '#000';
  g.strokeStyle = '#000';
  g.lineJoin = 'round';
  g.lineWidth = grow * 2 + 1;
  g.fill('nonzero');
  g.stroke();
  g.globalCompositeOperation = 'source-in';
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(sheet, -box[0] * scale, -box[1] * scale);
  return { canvas: c, box };
}

/** Faces and words: what no door line should cross. mm. */
function keepClear(e: Engine, p: Project, k: number): Box[] {
  const out: Box[] = [];
  for (const l of p.layers) {
    if (!l.visible || (l.kind !== 'text' && l.kind !== 'image')) continue;
    const b = bbox(rings(e, l));
    if (!b) continue;
    const [x0, y0, x1, y1] = b.map((v) => v / k);
    // lettering: all of it. A picture: where a face usually is, the upper middle
    if (l.kind === 'text') out.push([x0 - 1, y0 - 1, x1 + 1, y1 + 1]);
    else out.push([x0 + (x1 - x0) * 0.2, y0 + (y1 - y0) * 0.02, x1 - (x1 - x0) * 0.2, y0 + (y1 - y0) * 0.45]);
  }
  return out;
}

const NUMBER_PAPERS: [string, string][] = [['#b8312f', '#fbf3df'], ['#f6ecd4', '#1f5b3c'], ['#1f5b3c', '#fbf3df'], ['#f2c14e', '#5a1d1b']];

function numberLayers(p: Project, doors: DoorPlan[], k: number, seed: number): { disc: Layer; text: Layer }[] {
  return doors.map((d, i) => {
    const r = rng(seed + i * 77);
    const big = d.day === 24;
    const side = Math.min(d.box[2] - d.box[0], d.box[3] - d.box[1]);
    const dia = big ? side * 0.6 : side * 0.6;
    const [paper, ink] = big ? NUMBER_PAPERS[3] : NUMBER_PAPERS[i % 3];
    const disc = createShapeLayer(p, 'circle', paper);
    disc.width = disc.height = Math.round(dia * k);
    disc.transform = { ...disc.transform, x: d.at[0] * k, y: d.at[1] * k, rotation: r() * 6, scale: 1 };
    const text = createTextLayer(p, String(d.label), { balance: false });
    text.sizeMm = dia * 0.46;
    text.letterSpacing = 0.02;
    text.colorMode = 'single';
    text.palette = [ink];
    text.letterColors = [];
    text.backing = 'none';
    text.jitter = undefined;
    text.transform = { ...text.transform, x: d.at[0] * k, y: d.at[1] * k, rotation: d.tilt, scale: 1 };
    return { disc, text };
  });
}

type Kind = 'flake' | 'ornament' | 'sticker' | 'piece' | 'photo' | 'joke' | 'candle';
/** Behind which door there is what; by day (1..23). */
const PLAN: Kind[] = ['flake', 'joke', 'sticker', 'candle', 'piece', 'ornament', 'joke', 'photo', 'flake', 'candle', 'sticker', 'joke', 'ornament', 'piece', 'candle', 'flake', 'joke', 'photo', 'sticker', 'candle', 'ornament', 'joke', 'flake'];
const PAPERS = ['#27496d', '#8e2f2a', '#2f5d46', '#e8d9b5', '#3b3358'];

function rect(p: Project, color: string, cx: number, cy: number, w: number, h: number): Layer {
  const l = createShapeLayer(p, 'rect', color);
  l.width = Math.round(w);
  l.height = Math.round(h);
  l.transform = { ...l.transform, x: cx, y: cy, rotation: 0 };
  l.look = { cut: { skill: 1 } };
  return l;
}

function shaped(p: Project, shape: ShapeKind, color: string, cx: number, cy: number, w: number, h: number, turn = 0): Layer & { kind: 'shape' } {
  const l = createShapeLayer(p, shape, color);
  l.width = Math.round(w);
  l.height = Math.round(h);
  l.transform = { ...l.transform, x: cx, y: cy, rotation: turn };
  return l;
}

/** A small print of part of one of the card's pictures. `zoom`: share of the picture's crop that is used. */
function print(p: Project, from: ImageLayer, cx: number, cy: number, w: number, h: number, at: [number, number], zoom: number, turn: number, cutOutline: boolean): Layer {
  const c = from.crop;
  const cw = c.w * zoom;
  const ch = Math.min(c.h, cw * (h / w));
  const l = createImageLayer(p, { sourceAssetId: from.sourceAssetId, maskAssetId: cutOutline ? from.maskAssetId : null, crop: { x: c.x + (c.w - cw) * at[0], y: c.y + (c.h - ch) * at[1], w: cw, h: ch } });
  l.sourceScale = Math.min(w / cw, h / ch);
  l.transform = { ...l.transform, x: cx, y: cy, rotation: turn };
  return l;
}

/** What waits behind the doors, as two sheets (by day and by candlelight) plus the doors that get a written scrap. */
function inside(p: Project, doors: DoorPlan[], k: number, seed: number): { day: Project; lit: Project; jokes: Map<number, string> } {
  const day: Layer[] = [];
  const lit: Layer[] = [];
  const jokes = new Map<number, string>();
  const photos = p.layers.filter((l): l is ImageLayer => l.kind === 'image' && l.visible);
  let joke = 0;
  let n = 0;
  for (const d of doors) {
    const r = rng(seed + d.day * 131);
    const [x0, y0, x1, y1] = d.box.map((v) => v * k);
    const [cx, cy, w, h] = [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0];
    const s = Math.min(w, h);
    let kind: Kind = d.day === 24 ? 'candle' : PLAN[d.day - 1];
    if ((kind === 'photo' || kind === 'piece') && !photos.length) kind = 'ornament';
    const under = (color: string, into: Layer[] = day) => into.push(rect(p, color, cx, cy, w + 3 * k, h + 3 * k));
    n++;
    if (kind === 'candle') {
      under(d.day === 24 ? '#1e2f52' : PAPERS[n % 3], lit);
      const hole = d.day === 24 ? shaped(p, 'rect', '#000000', cx, cy + h * 0.02, w * 0.8, h * 0.84) : shaped(p, n % 2 ? 'circle' : 'heart', '#000000', cx, cy, s * 0.76, s * 0.76);
      hole.window = { v: 1, tissue: d.day === 24 ? TISSUES[0] : TISSUES[(d.day % 3) * 2] };
      lit.push(hole);
      // something that stands behind the tissue paper
      const behind = d.day === 24 ? [shaped(p, 'tree', '#14361f', cx, cy + h * 0.1, w * 0.56, h * 0.62), shaped(p, 'star', '#14361f', cx, cy - h * 0.29, s * 0.2, s * 0.2)] : [shaped(p, n % 3 === 0 ? 'heart' : n % 3 === 1 ? 'tree' : 'star', '#3a1a10', cx, cy + s * 0.05, s * 0.36, s * 0.4)];
      for (const b of behind) {
        b.behind = true;
        lit.push(b);
      }
      continue;
    }
    const paper = kind === 'joke' || kind === 'photo' ? '#e8d9b5' : PAPERS[(d.day * 3) % PAPERS.length];
    under(paper);
    const light = paper === '#e8d9b5';
    if (kind === 'joke') jokes.set(d.day, JOKES[joke++ % JOKES.length]);
    else if (kind === 'flake') {
      const recipe = { ...newRecipe(p), seed: (seed + d.day * 991) >>> 0, sizeMm: (s / k) * 0.9, skill: 0.85, id: `advent_${d.day}` };
      recipe.snips = surpriseSnips(recipe.seed, recipe.sizeMm, 0.85);
      const parts = unfold(recipe).parts;
      if (parts.length) {
        const part = parts[0];
        const f = shaped(p, 'snowflake', light ? '#4a79b0' : '#f8f6ef', cx, cy, Math.max(4, (part.x1 - part.x0) * k), Math.max(4, (part.y1 - part.y0) * k), (r() - 0.5) * 0.5);
        f.snow = { ...recipe, part: 0, at: [(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2] };
        day.push(f);
      } else day.push(shaped(p, 'star', '#f8f6ef', cx, cy, s * 0.7, s * 0.7));
    } else if (kind === 'ornament') {
      const color = d.day % 2 ? '#d9a93a' : '#c8403a';
      day.push(shaped(p, 'rect', '#cfc7b4', cx, cy - s * 0.25, s * 0.16, s * 0.14));
      day.push(shaped(p, 'circle', color, cx, cy + s * 0.08, s * 0.62, s * 0.62));
      day.push(shaped(p, 'star', '#fbf3df', cx + s * 0.02, cy + s * 0.08, s * 0.3, s * 0.3, r() - 0.5));
    } else if (kind === 'sticker') {
      const f = shaped(p, d.day % 2 ? 'heart' : 'star', d.day % 2 ? '#d8454b' : '#f2c14e', cx, cy, s * 0.66, s * 0.66, (r() - 0.5) * 0.6);
      f.sticker = { ...DEFAULT_STICKER };
      day.push(f);
    } else {
      // a piece from the card, cut a second time; or one of the pictures as a little print
      const from = photos[d.day % photos.length];
      if (kind === 'piece') day.push(print(p, from, cx, cy, w * 0.86, h * 0.86, [0.5, 0.1], 0.62, (r() - 0.5) * 0.2, true));
      else {
        const turn = (r() - 0.5) * 0.22;
        day.push(shaped(p, 'rect', '#fbfaf4', cx, cy, w * 0.84, h * 0.82, turn));
        day.push(print(p, from, cx, cy - h * 0.03, w * 0.72, h * 0.62, [0.5, 0.08], 0.8, turn, false));
      }
    }
  }
  const base = clean(p);
  const background = { ...base.background, imageAssetId: null, color: '#d9c49a', paper: { ...base.background.paper, type: 'kraft' as const, tint: null } };
  return { day: { ...base, background, layers: day, candle: undefined }, lit: { ...base, background, layers: lit, candle: { v: 1, on: true, light: 0.62 } }, jokes };
}

export async function makeAdvent(project: Project, o: AdventOptions = {}): Promise<Advent> {
  const page = await import('virtual:advent-page');
  await loadHand();
  const now = new Date();
  const year = o.year ?? now.getFullYear() + (now.getMonth() === 11 && now.getDate() > 25 ? 1 : 0);
  const seed = o.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
  const off = createOffscreenEngine();
  try {
    await off.follow();
    const e = off.engine;
    const p = clean({ ...project, candle: undefined });
    const k = p.canvas.dpi / 25.4;
    const [wmm, hmm] = [p.canvas.widthPx / k, p.canvas.heightPx / k];
    o.onStage?.('Ruling the doors…');
    const front = await draw(e, p, FRONT);
    const look = p.layers[0] ? resolveLook(p, p.layers[0]).cut.skill : 0.5;
    const skill = project.pieceDefaults?.skill ?? look ?? 0.5;
    const doors = layoutDoors(wmm, hmm, keepClear(e, p, k), skill, seed);

    o.onStage?.('Lighting the candle…');
    const evening = await draw(e, { ...p, candle: { v: 1, on: true, light: 0.55 } }, FRONT);

    o.onStage?.('Cutting out the numbers…');
    const nums = numberLayers(p, doors, k, seed);
    const numbered: Project = { ...p, layers: [...p.layers, ...nums.flatMap((n) => [n.disc, n.text])] };
    const sheet = await draw(e, numbered, FRONT);
    const numbers = nums.map((n) => cutOut(e, sheet, [n.disc, n.text], FRONT, 2));

    o.onStage?.('Hiding the surprises…');
    const ins = inside(p, doors, k, seed);
    const daySheet = await draw(e, ins.day, CELL);
    const litSheet = await draw(e, ins.lit, CELL);

    // the wooden table's stand-in: a sheet of brown paper; and a pair of eyes from the craft box, and one flake of snow
    const table = await draw(e, { ...p, layers: [], canvas: { ...p.canvas, widthPx: 2200, heightPx: 1500 }, background: { ...p.background, imageAssetId: null, color: '#6f4f33', edge: 'clean', paper: { ...p.background.paper, type: 'kraft', tint: null, wrinkle: 0.25 } } }, 0.6);
    const eyes = createCraftLayer('eyes', 450, 300, { sizeMm: 11, seed: 100 });
    eyes.look = { cut: { skill: 1 } };
    const small: Project = { ...p, canvas: { ...p.canvas, widthPx: 900, heightPx: 600 }, background: { ...p.background, imageAssetId: null, color: '#14100e' }, layers: [eyes] };
    const eyesSheet = await draw(e, small, 1);
    const eyesPic = cutOut(e, eyesSheet, [eyes], 1);
    const flakeRecipe = { ...newRecipe(p), seed: 5151, sizeMm: 60, skill: 0.9, id: 'advent_snow' };
    flakeRecipe.snips = surpriseSnips(5151, 60, 0.9);
    const fp = unfold(flakeRecipe).parts[0];
    const flake = shaped(p, 'snowflake', '#fbfaf6', 450, 300, (fp.x1 - fp.x0) * k, (fp.y1 - fp.y0) * k);
    flake.snow = { ...flakeRecipe, part: 0, at: [(fp.x0 + fp.x1) / 2, (fp.y0 + fp.y1) / 2] };
    flake.transform = { ...flake.transform, x: 450, y: 450 };
    const flakeProject: Project = { ...small, canvas: { ...p.canvas, widthPx: 900, heightPx: 900 }, layers: [flake] };
    const flakeSheet = await draw(e, flakeProject, 0.5);
    const flakePic = cutOut(e, flakeSheet, [flake], 0.5);

    o.onStage?.('Packing it up…');
    const pics: string[] = [];
    const parts: Record<string, number> = {};
    const add = async (what: string, c: OffscreenCanvas, type: 'image/jpeg' | 'image/webp', q: number): Promise<number> => {
      const s = await address(c, type, q);
      parts[what] = (parts[what] ?? 0) + s.length;
      pics.push(s);
      return pics.length - 1;
    };
    const slip = async (text: string, w: number, h: number, s: number, paper?: string, ink?: string): Promise<number> => {
      const c = new OffscreenCanvas(w + 24, h + 24);
      drawSlip(c.getContext('2d')!, text, c.width / 2, c.height / 2, w, h, s, { paper, ink });
      return add('scraps', c, 'image/webp', 0.86);
    };

    const pageDoors: PageDoor[] = [];
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      const boxPx = d.box.map((v) => v * k) as Box;
      const kind = d.day === 24 || PLAN[d.day - 1] === 'candle' ? 'candle' : ins.jokes.has(d.day) ? 'joke' : 'thing';
      const cell = crop(kind === 'candle' ? litSheet : daySheet, boxPx, CELL);
      const joke = ins.jokes.get(d.day);
      if (joke) {
        const g = cell.getContext('2d')!;
        drawSlip(g, joke, cell.width / 2, cell.height / 2, cell.width * 0.9, cell.height * 0.84, seed + d.day, {});
      }
      pageDoors.push({
        day: d.day,
        label: d.label,
        hinge: d.hinge,
        poly: d.poly,
        num: { pic: await add('numbers', numbers[i].canvas, 'image/webp', 0.9), box: numbers[i].box.map((v) => Math.round((v / k) * 100) / 100) as Box },
        cell: { pic: await add('cells', cell, 'image/webp', 0.86), box: d.box },
        kind,
      });
    }
    const data: PageData = {
      v: 1,
      w: wmm,
      h: hmm,
      skill,
      year,
      id: seed.toString(36),
      doors: pageDoors,
      front: await add('card', front, 'image/jpeg', 0.86),
      evening: await add('card by candlelight', evening, 'image/jpeg', 0.82),
      table: await add('table', table, 'image/jpeg', 0.7),
      eyes: await add('eyes', eyesPic.canvas, 'image/webp', 0.9),
      flake: await add('snow', flakePic.canvas, 'image/webp', 0.9),
      until: [],
      refusals: [],
      peek: 0,
      peeked: 0,
      merry: 0,
      pics,
    };
    for (let day = 1; day <= 24; day++) data.until.push(await slip(`Not until the ${ordinal(day)}!`, 360, 110, day));
    for (let i = 0; i < REFUSALS.length; i++) data.refusals.push(await slip(REFUSALS[i], 360, 110, 40 + i));
    data.peek = await slip(PEEK, 380, 150, 61, '#f6e58d');
    data.peeked = await slip(PEEKED, 260, 80, 62, '#e9dcb4', '#9c2720');
    data.merry = await slip(MERRY, 560, 140, 63, '#f7f0dd', '#9c2720');

    // for a reader that runs no scripts: the card with its numbers
    const stillC = new OffscreenCanvas(Math.round(sheet.width * 0.7), Math.round(sheet.height * 0.7));
    stillC.getContext('2d')!.drawImage(sheet, 0, 0, stillC.width, stillC.height);
    const still = await address(stillC, 'image/jpeg', 0.8);
    parts['picture without scripts'] = still.length;
    const html = buildAdventPage(data, still, page);
    parts['script and style'] = page.script.length + page.style.length;
    return { blob: new Blob([html], { type: 'text/html' }), file: ADVENT_FILE, doors, parts };
  } finally {
    off.dispose();
  }
}
