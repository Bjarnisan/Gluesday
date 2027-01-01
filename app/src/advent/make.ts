/**
 * "An advent calendar": the card is drawn by the program's own renderer: as it is, by candlelight, with the numbers on, and a
 * second sheet of what waits behind the doors. The page only ever gets those pictures and measures.
 *
 * Always drawn by the Standard renderer, on an engine of its own: 3D paper and Ray traced change nothing here (a ray traced
 * calendar would take far too long).
 */
import { unmarked } from '../model/pages';
import { getAssetBitmap, getMaskData } from '../assets/assetStore';
import { shownPart, type CutOut } from './shown';
import { createCraftLayer } from '../craftbox/model';
import { createOffscreenEngine } from '../engine/offscreen';
import { engine, layerMatrix, type Engine } from '../engine/Engine';
import { adventOf, doorDay, isChristmas, targetDay, todayDay, type AdventSettings, type Behind, type Day } from '../model/advent';
import { captureFor, withCapture } from '../model/capture';
import { TISSUES } from '../model/candle';
import { createImageLayer, createShapeLayer, createTextLayer } from '../model/factory';
import { resolveLook } from '../model/look';
import { DEFAULT_STICKER } from '../model/sticker';
import { asRectangle } from '../model/cardShapes';
import { cardSides } from '../model/paperSides';
import type { ImageLayer, Layer, Project, ShapeKind, Vec2 } from '../model/types';
import { mat3Apply } from '../render/glkit';
import { unfold } from '../snowflake/geometry';
import { newRecipe } from '../snowflake/ops';
import { surpriseSnips } from '../snowflake/surprise';
import { autoFill, type Auto } from './content';
import { rng, type Box, type DoorPlan } from './layout';
import { packHands } from '../hands/packed';
import { packedPictures } from '../hands/received';
import { buildAdventPage, pageName, type PageData, type PageDoor } from './page';
import { canGoBehind, picturesOf } from './pieces';
import { keepClear, outlineBox, planDoors, skillOf } from './plan';
import { PEEK, PEEKED, REFUSALS, drawSlip, loadHand } from './slips';
import { slipLayers } from './written';
import { PAPER } from '../model/paperColours';
import { hashSeed } from '../util/random';

export interface AdventOptions {
  /** The day it is made (tests, films); default: now. */
  today?: Day;
  onStage?(words: string): void;
}

export interface Advent {
  blob: Blob;
  file: string;
  doors: DoorPlan[];
  /** Characters of the page taken by each kind of thing. */
  parts: Record<string, number>;
}

/** Picture px per canvas px; the card is drawn about this many px wide or tall. */
const FRONT_LONG = 1500;
const CELL = 0.9;
/** Long side of a lifted-out photo. */
const BIG = 900;

async function address(c: OffscreenCanvas, type: 'image/jpeg' | 'image/webp', quality: number): Promise<string> {
  const blob = await c.convertToBlob({ type, quality });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type === 'image/webp' || blob.type === 'image/jpeg' ? blob.type : 'image/png'};base64,${btoa(s)}`;
}

/** The card with no table, camera or frame around it. */
/** Other paper than the card's own: nothing that has happened to the card (burnt, poked, crumpled, stained, peeled) is on it. */
const unhurt = (p: Project): Project => ({ ...unmarked(p), crease: undefined });
const clean = (p: Project): Project => ({ ...asRectangle(p), finish: withCapture({ ...p.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 } })) });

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

/** The part of a sheet's picture inside `box` (canvas px), sheet drawn at `scale`. */
function crop(sheet: OffscreenCanvas, box: Box, scale: number): OffscreenCanvas {
  const c = new OffscreenCanvas(Math.max(1, Math.round((box[2] - box[0]) * scale)), Math.max(1, Math.round((box[3] - box[1]) * scale)));
  c.getContext('2d')!.drawImage(sheet, box[0] * scale, box[1] * scale, (box[2] - box[0]) * scale, (box[3] - box[1]) * scale, 0, 0, c.width, c.height);
  return c;
}

/** Cut along the outlines of layers out of a sheet's picture. */
function cutOut(e: Engine, sheet: OffscreenCanvas, layers: readonly Layer[], scale: number, grow = 0): { canvas: OffscreenCanvas; box: Box } {
  const all = layers.flatMap((l) => rings(e, l));
  let b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of all) for (const [x, y] of r) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
  const box: Box = [b[0] - 2 - grow, b[1] - 2 - grow, b[2] + 2 + grow, b[3] + 2 + grow];
  const c = new OffscreenCanvas(Math.max(1, Math.round((box[2] - box[0]) * scale)), Math.max(1, Math.round((box[3] - box[1]) * scale)));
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

const NUMBER_PAPERS: [string, string][] = [['#b8312f', '#fbf3df'], ['#f6ecd4', '#1f5b3c'], ['#1f5b3c', '#fbf3df'], ['#f2c14e', '#5a1d1b']];

export function numberLayers(p: Project, doors: DoorPlan[], k: number, seed: number): { disc: Layer; text: Layer }[] {
  return doors.map((d, i) => {
    const r = rng(seed + d.day * 77);
    const big = d.day === doors.length;
    const side = Math.min(d.box[2] - d.box[0], d.box[3] - d.box[1]);
    const dia = side * 0.6;
    const [paper, ink] = big ? NUMBER_PAPERS[3] : NUMBER_PAPERS[i % 3];
    const disc = createShapeLayer(p, 'circle', paper);
    disc.id = `advent_disc_${d.day}`;
    disc.seed = (seed + d.day * 13) >>> 0;
    disc.width = disc.height = Math.round(dia * k);
    disc.transform = { ...disc.transform, x: d.at[0] * k, y: d.at[1] * k, rotation: r() * 6, scale: 1 };
    const text = createTextLayer(p, String(d.label), { balance: false });
    text.id = `advent_number_${d.day}`;
    text.seed = (seed + d.day * 29) >>> 0;
    text.sizeMm = dia * 0.46;
    text.letterSpacing = 0.02;
    text.colorMode = 'single';
    text.palette = [ink];
    text.letterColors = [];
    text.backing = 'none';
    text.jitter = undefined;
    delete text.wrap;
    text.transform = { ...text.transform, x: d.at[0] * k, y: d.at[1] * k, rotation: d.tilt, scale: 1 };
    return { disc, text };
  });
}

const PAPERS = ['#27496d', '#8e2f2a', '#2f5d46', '#e8d9b5', '#3b3358'];
const CREAM = '#e8d9b5';

function shaped(p: Project, shape: ShapeKind, color: string, cx: number, cy: number, w: number, h: number, turn = 0): Layer & { kind: 'shape' } {
  const l = createShapeLayer(p, shape, color);
  l.width = Math.max(4, Math.round(w));
  l.height = Math.max(4, Math.round(h));
  l.transform = { ...l.transform, x: cx, y: cy, rotation: turn };
  return l;
}

/** The sheet of colour a door's inside is glued on. */
function under(p: Project, color: string, cx: number, cy: number, w: number, h: number): Layer {
  const l = shaped(p, 'rect', color, cx, cy, w, h);
  l.look = { cut: { skill: 1 } };
  return l;
}

/** A print of part of a picture, `w` x `h` canvas px. `at`, `zoom`: which part of the crop. */
function print(p: Project, from: Pick<ImageLayer, 'sourceAssetId' | 'maskAssetId' | 'crop'>, cx: number, cy: number, w: number, h: number, at: [number, number], zoom: number, turn: number, cutOutline: boolean): Layer {
  const c = from.crop;
  let cw = c.w * zoom;
  let ch = cw * (h / w);
  if (ch > c.h) [cw, ch] = [c.h * (w / h), c.h];
  const l = createImageLayer(p, { sourceAssetId: from.sourceAssetId, maskAssetId: cutOutline ? from.maskAssetId : null, crop: { x: c.x + (c.w - cw) * at[0], y: c.y + (c.h - ch) * at[1], w: cw, h: ch } });
  l.sourceScale = Math.min(w / cw, h / ch);
  l.transform = { ...l.transform, x: cx, y: cy, rotation: turn };
  if (cutOutline && from.maskAssetId && 'look' in from) sameCut(p, l, from as ImageLayer);
  return l;
}

/** The cut-out piece itself, whole, fitted into `w` x `h` canvas px. */
function whole(p: Project, from: ImageLayer, cx: number, cy: number, w: number, h: number, turn: number): Layer {
  const l = createImageLayer(p, { sourceAssetId: from.sourceAssetId, maskAssetId: from.maskAssetId, crop: from.crop });
  l.sourceScale = Math.min(w / from.crop.w, h / from.crop.h);
  l.transform = { ...l.transform, x: cx, y: cy, rotation: turn };
  sameCut(p, l, from);
  return l;
}

/**
 * A second cut of a piece shows no more of its photo than the piece on the card does: it is cut exactly along the same
 * outline, and the margin left around the subject is no wider on the photo than the card's (a small print would
 * otherwise take in more of the photo with the same millimetres of margin).
 */
function sameCut(p: Project, l: ImageLayer, from: ImageLayer): void {
  const onCard = from.sourceScale * Math.min(from.transform.scale, from.cutScale ?? from.transform.scale) * Math.min(1, from.transform.aspect ?? 1);
  const margin = Math.max(0, resolveLook(p, from).cut.marginMm) * Math.min(1, l.sourceScale / Math.max(1e-6, onCard));
  l.look = { ...l.look, cut: { ...from.look.cut, skill: 1, roughness: 0, marginMm: margin } };
}

const inset = (r: ImageLayer['crop'], by: number): ImageLayer['crop'] => ({ x: r.x + r.w * by, y: r.y + r.h * by, w: r.w * (1 - 2 * by), h: r.h * (1 - 2 * by) });

/** What a door holds in the end: the owner's choice while it still exists, else the program's. */
function choiceFor(p: Project, b: Behind | undefined): Behind | undefined {
  if (b?.kind === 'photo' && !p.assets[b.assetId]?.width) return undefined;
  if (b?.kind === 'piece' && !p.layers.some((l) => l.id === b.layerId && canGoBehind(p, l))) return undefined;
  return b;
}

export interface Inside {
  day: Project;
  lit: Project;
  doors: { kind: PageDoor['kind']; words?: string; photo?: string }[];
}

/** The cut-outs of the card's picture pieces: a little print behind a door stays inside them. */
export async function cutOutsOf(p: Project): Promise<Map<string, CutOut>> {
  const cuts = new Map<string, CutOut>();
  for (const l of picturesOf(p)) if (l.maskAssetId && !cuts.has(l.maskAssetId)) await getMaskData(l.maskAssetId).then((m) => void cuts.set(l.maskAssetId!, m), () => undefined);
  return cuts;
}

/** What waits behind the doors, as two sheets (by day and by candlelight). `card`: the engine that has the card's own pieces. */
export function inside(card: Engine, p: Project, doors: DoorPlan[], k: number, s: AdventSettings, feast: boolean, cuts: ReadonlyMap<string, CutOut>): Inside {
  const day: Layer[] = [];
  const lit: Layer[] = [];
  const photos = picturesOf(p);
  const auto = autoFill({ seed: s.seed, doors: doors.length, feast, pictures: photos.length > 0, shuffled: (n) => (s.behind[n]?.kind === 'auto' ? (s.behind[n] as { shuffle: number }).shuffle : 0) });
  const out: Inside['doors'] = [], first: [number, number][] = [];
  for (const d of doors) {
    const r = rng(s.seed + d.day * 131);
    first.push([day.length, lit.length]);
    const [x0, y0, x1, y1] = d.box.map((v) => v * k);
    const [cx, cy, w, h] = [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0];
    const side = Math.min(w, h);
    const last = d.day === doors.length;
    const sheet = (color: string, into: Layer[] = day) => into.push(under(p, color, cx, cy, w + 3 * k, h + 3 * k));
    const mine = choiceFor(p, s.behind[d.day]);
    if (mine?.kind === 'words') {
      sheet(CREAM);
      out.push({ kind: 'words', words: mine.text });
      continue;
    }
    if (mine?.kind === 'photo') {
      const meta = p.assets[mine.assetId];
      const turn = (r() - 0.5) * 0.14;
      sheet(PAPERS[(d.day * 3) % 3]);
      day.push(shaped(p, 'rect', '#fbfaf4', cx, cy, w * 0.9, h * 0.9, turn));
      day.push(print(p, { sourceAssetId: mine.assetId, maskAssetId: null, crop: { x: 0, y: 0, w: meta.width!, h: meta.height! } }, cx, cy - h * 0.025, w * 0.8, h * 0.74, [0.5, 0.3], 1, turn, false));
      out.push({ kind: 'photo', photo: mine.assetId });
      continue;
    }
    if (mine?.kind === 'piece') {
      const from = p.layers.find((l) => l.id === mine.layerId)!;
      sheet(CREAM);
      const b = outlineBox(card, p, from.id);
      if (b) {
        const fit = Math.min((w * 0.84) / (b[2] - b[0]), (h * 0.84) / (b[3] - b[1]));
        const t = from.transform;
        const copy = structuredClone(from) as Layer;
        copy.id = `advent_piece_${d.day}`;
        // the middle of the piece goes to the middle of the door
        copy.transform = { ...t, scale: t.scale * fit, x: cx + (t.x - (b[0] + b[2]) / 2) * fit, y: cy + (t.y - (b[1] + b[3]) / 2) * fit };
        delete copy.moves;
        day.push(copy);
      }
      out.push({ kind: 'thing' });
      continue;
    }
    const a: Auto = auto[d.day - 1];
    if (a.kind === 'candle') {
      sheet(last ? '#1e2f52' : PAPERS[d.day % 3], lit);
      const hole = last ? shaped(p, 'rect', '#000000', cx, cy + h * 0.02, w * 0.8, h * 0.84) : shaped(p, a.variant % 2 ? 'circle' : 'heart', '#000000', cx, cy, side * 0.76, side * 0.76);
      hole.window = { v: 1, tissue: last ? TISSUES[0] : TISSUES[(a.variant % 3) * 2] };
      lit.push(hole);
      // something that stands behind the tissue paper
      const shapes: ShapeKind[] = ['heart', feast ? 'tree' : 'star', 'star', feast ? 'bell' : 'heart'];
      const behind = last
        ? feast
          ? [shaped(p, 'tree', '#14361f', cx, cy + h * 0.1, w * 0.56, h * 0.62), shaped(p, 'star', '#14361f', cx, cy - h * 0.29, side * 0.2, side * 0.2)]
          : [shaped(p, 'heart', '#4a1220', cx, cy + h * 0.02, w * 0.5, h * 0.46), shaped(p, 'star', '#4a1220', cx, cy - h * 0.3, side * 0.2, side * 0.2)]
        : [shaped(p, shapes[a.variant % 4], '#3a1a10', cx, cy + side * 0.05, side * 0.36, side * 0.4)];
      for (const b of behind) {
        b.behind = true;
        lit.push(b);
      }
      out.push({ kind: 'candle' });
      continue;
    }
    const paper = a.kind === 'joke' || a.kind === 'photo' ? CREAM : PAPERS[a.variant % PAPERS.length];
    sheet(paper);
    const light = paper === CREAM;
    if (a.kind === 'joke') {
      out.push({ kind: 'joke', words: a.joke });
      continue;
    }
    out.push({ kind: 'thing' });
    if (a.kind === 'flake') {
      const recipe = { ...newRecipe(p), seed: (s.seed + a.variant) >>> 0, sizeMm: (side / k) * 0.9, skill: 0.85, id: `advent_${d.day}` };
      recipe.snips = surpriseSnips(recipe.seed, recipe.sizeMm, 0.85);
      const part = unfold(recipe).parts[0];
      if (part) {
        const f = shaped(p, 'snowflake', light ? '#4a79b0' : '#f8f6ef', cx, cy, (part.x1 - part.x0) * k, (part.y1 - part.y0) * k, (r() - 0.5) * 0.5);
        f.snow = { ...recipe, part: 0, at: [(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2] };
        day.push(f);
      } else day.push(shaped(p, 'star', '#f8f6ef', cx, cy, side * 0.7, side * 0.7));
    } else if (a.kind === 'ornament') {
      const color = a.variant % 2 ? '#d9a93a' : '#c8403a';
      day.push(shaped(p, 'rect', '#cfc7b4', cx, cy - side * 0.25, side * 0.16, side * 0.14));
      day.push(shaped(p, 'circle', color, cx, cy + side * 0.08, side * 0.62, side * 0.62));
      day.push(shaped(p, 'star', '#fbf3df', cx + side * 0.02, cy + side * 0.08, side * 0.3, side * 0.3, r() - 0.5));
    } else if (a.kind === 'sticker') {
      const shapes: ShapeKind[] = feast ? ['heart', 'star', 'bell', 'stocking'] : ['heart', 'star'];
      const colors = [PAPER.brightRed, '#f2c14e', '#4a9b6e', '#4f7fc4'];
      const f = shaped(p, shapes[a.variant % shapes.length], colors[(a.variant >> 2) % colors.length], cx, cy, side * 0.66, side * 0.66, (r() - 0.5) * 0.6);
      f.sticker = { ...DEFAULT_STICKER };
      day.push(f);
    } else {
      // a piece from the card, cut a second time; or one of the pictures as a little print
      const from = photos[a.variant % photos.length];
      if (a.kind === 'piece') day.push(print(p, from, cx, cy, w * 0.86, h * 0.86, [0.5, 0.1], 0.62, (r() - 0.5) * 0.2, true));
      else {
        const turn = (r() - 0.5) * 0.22;
        day.push(shaped(p, 'rect', '#fbfaf4', cx, cy, w * 0.84, h * 0.82, turn));
        const [pw, ph] = [w * 0.72, h * 0.62];
        const cut = from.maskAssetId ? cuts.get(from.maskAssetId) : undefined;
        if (!from.maskAssetId) day.push(print(p, from, cx, cy - h * 0.03, pw, ph, [0.5, 0.08], 0.8, turn, false));
        else {
          // a piece cut out of a photo: never more of the photo than is seen on the card (advent/shown.ts)
          const seen = cut ? shownPart(cut, from.crop, pw / ph) : null;
          if (seen?.rect) {
            // a print that lies wholly inside the cut-out, cut straight and without a margin, so nothing beside it shows
            const l = print(p, { ...from, crop: inset(seen.rect, 0.04) }, cx, cy - h * 0.03, pw, ph, [0.5, 0.5], 1, turn, false);
            l.look = { cut: { skill: 1, marginMm: 0 } };
            day.push(l);
          } else day.push(whole(p, { ...from, crop: seen?.box ?? from.crop }, cx, cy - h * 0.03, pw, ph, turn));
        }
      }
    }
  }
  // the same card, the same picture: how a piece is cut and lies goes by its id and seed, so they come from the card and the door, never from chance
  for (const [side, layers] of [day, lit].entries()) doors.forEach((d, i) => {
    for (let n = first[i][side], end = first[i + 1]?.[side] ?? layers.length, k = 0; n < end; n++, k++) {
      const id = `advent_in_${p.id}_${d.day}_${side ? 'lit' : 'day'}_${k}`;
      Object.assign(layers[n], { id, seed: hashSeed(id, s.seed) });
    }
  });
  const base = clean(p);
  const bare: Project = { ...unhurt(base), groups: undefined, opening: undefined };
  const background = { ...base.background, imageAssetId: null, color: '#d9c49a', paper: { ...base.background.paper, type: 'kraft' as const, tint: null } };
  return { day: { ...bare, background, layers: day, candle: undefined }, lit: { ...bare, background, layers: lit, candle: { v: 1, on: true, light: 0.62 } }, doors: out };
}

/** "17th", or "28 November" when that is not in the month of the day itself. */
export function dayWords(d: Day, target: Day): string {
  const n = d[2];
  if (d[1] === target[1] && d[0] === target[0]) return `the ${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
  return `${n} ${new Date(Date.UTC(d[0], d[1] - 1, n)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}`;
}

export async function makeAdvent(project: Project, o: AdventOptions = {}): Promise<Advent> {
  const page = await import('virtual:advent-page');
  await loadHand();
  await engine.whenIdle();
  const s = adventOf(project);
  const target = targetDay(s, o.today ?? todayDay());
  const feast = isChristmas(target);
  const off = createOffscreenEngine();
  try {
    const e = off.engine;
    // the card as it is printed: front face, whole, no candle
    const p = clean({ ...project, candle: undefined });
    const k = p.canvas.dpi / 25.4;
    const [wmm, hmm] = [p.canvas.widthPx / k, p.canvas.heightPx / k];
    const FRONT = Math.min(0.9, FRONT_LONG / Math.max(p.canvas.widthPx, p.canvas.heightPx));
    o.onStage?.('Ruling the doors…');
    const front = await draw(e, p, FRONT);
    const doors = planDoors(p, s, await keepClear(p, e));
    const n = doors.length;

    o.onStage?.('Lighting the candle…');
    const evening = await draw(e, { ...p, candle: { v: 1, on: true, light: 0.55 } }, FRONT);

    o.onStage?.('Hiding the surprises…');
    // (before the numbers: a piece of the card is measured while the engine still has the card's pieces)
    await draw(e, p, 0.1);
    const ins = inside(e, p, doors, k, s, feast, await cutOutsOf(p));
    // (a calendar made now has the words behind its doors written with the card's own pens, on the sheet itself, as in a photo of it)
    const words = s.written ? doors.flatMap((d, i) => {
      const says = ins.doors[i].words, [x0, y0, x1, y1] = d.box.map((v) => v * k);
      return says === undefined ? [] : slipLayers(p, s, says, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 0.86, (y1 - y0) * 0.82, s.seed + d.day);
    }) : [];
    const daySheet = await draw(e, { ...ins.day, layers: [...ins.day.layers, ...words] }, CELL);
    const litSheet = await draw(e, ins.lit, CELL);

    o.onStage?.('Cutting out the numbers…');
    const nums = numberLayers(p, doors, k, s.seed);
    const numbered: Project = { ...p, layers: [...p.layers, ...nums.flatMap((x) => [x.disc, x.text])] };
    const sheet = await draw(e, numbered, FRONT);
    const numbers = nums.map((x) => cutOut(e, sheet, [x.disc, x.text], FRONT, 2));

    // brown paper for the table, the back of the card's own paper, eyes from the craft box, and what falls on the day
    const table = await draw(e, { ...unhurt(p), groups: undefined, layers: [], canvas: { ...p.canvas, widthPx: 2200, heightPx: 1500 }, background: { ...p.background, imageAssetId: null, color: '#6f4f33', edge: 'clean', paper: { ...p.background.paper, type: 'kraft', tint: null, wrinkle: 0.25 } } }, 0.6);
    const back = await draw(e, { ...unhurt(p), groups: undefined, layers: [], canvas: { ...p.canvas, widthPx: 700, heightPx: 700 }, background: { ...p.background, imageAssetId: null, color: cardSides(p.background).back, edge: 'clean' } }, 0.6);
    const small: Project = { ...p, groups: undefined, canvas: { ...p.canvas, widthPx: 900, heightPx: 600 }, background: { ...p.background, imageAssetId: null, color: '#14100e' }, layers: [] };
    const eyes = createCraftLayer('eyes', 450, 300, { sizeMm: 11, seed: 100 });
    eyes.look = { cut: { skill: 1 } };
    const eyesPic = cutOut(e, await draw(e, { ...small, layers: [eyes] }, 1), [eyes], 1);
    const falling: OffscreenCanvas[] = [];
    for (let i = 0; i < 5; i++) {
      let bit: Layer;
      if (feast) {
        const recipe = { ...newRecipe(p), seed: 5151 + i * 977, sizeMm: 55, skill: 0.9, id: `advent_snow_${i}` };
        recipe.snips = surpriseSnips(recipe.seed, 55, 0.9);
        const part = unfold(recipe).parts[0];
        const flake = shaped(p, 'snowflake', '#fbfaf6', 450, 450, (part.x1 - part.x0) * k, (part.y1 - part.y0) * k);
        flake.snow = { ...recipe, part: 0, at: [(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2] };
        bit = flake;
      } else bit = shaped(p, (['star', 'heart', 'circle', 'rect', 'circle'] as const)[i], ['#f2c14e', PAPER.brightRed, '#4a9b6e', '#4f7fc4', '#e98bb0'][i], 450, 450, 300, i === 3 ? 180 : 300);
      const at = await draw(e, { ...small, canvas: { ...p.canvas, widthPx: 900, heightPx: 900 }, layers: [bit] }, 0.3);
      falling.push(cutOut(e, at, [bit], 0.3).canvas);
    }

    o.onStage?.('Packing it up…');
    const pics: string[] = [];
    const parts: Record<string, number> = {};
    const add = async (what: string, c: OffscreenCanvas, type: 'image/jpeg' | 'image/webp', q: number): Promise<number> => {
      const a = await address(c, type, q);
      parts[what] = (parts[what] ?? 0) + a.length;
      pics.push(a);
      return pics.length - 1;
    };
    const slip = async (text: string, w: number, h: number, seed: number, paper?: string, ink?: string, what = 'scraps'): Promise<number> => {
      const c = new OffscreenCanvas(w + 20, h + 20);
      drawSlip(c.getContext('2d')!, text, c.width / 2, c.height / 2, w, h, seed, { paper, ink });
      return add(what, c, 'image/webp', 0.82);
    };

    const pageDoors: PageDoor[] = [];
    for (let i = 0; i < n; i++) {
      const d = doors[i];
      const boxPx = d.box.map((v) => v * k) as Box;
      const what = ins.doors[i];
      const cell = crop(what.kind === 'candle' ? litSheet : daySheet, boxPx, CELL);
      let big: number | undefined;
      if (what.words !== undefined) {
        if (s.written) {
          const note = slipLayers(p, s, what.words, 350, 250, 640, 440, s.seed + d.day);
          big = await add('words', cutOut(e, await draw(e, { ...small, canvas: { ...p.canvas, widthPx: 700, heightPx: 500 }, layers: note }, 1), [note[0]], 1).canvas, 'image/webp', 0.82);
        } else {
          drawSlip(cell.getContext('2d')!, what.words, cell.width / 2, cell.height / 2, cell.width * 0.9, cell.height * 0.86, s.seed + d.day, {});
          big = await slip(what.words, 640, 440, s.seed + d.day, undefined, undefined, 'words');
        }
      } else if (what.photo) {
        // the whole photo, drawn afresh: nothing of the file it came from (place, date, camera) goes along
        const bmp = await getAssetBitmap(what.photo);
        const f = Math.min(1, BIG / Math.max(bmp.width, bmp.height));
        const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * f)), Math.max(1, Math.round(bmp.height * f)));
        const g = c.getContext('2d')!;
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, c.width, c.height);
        g.imageSmoothingQuality = 'high';
        g.drawImage(bmp, 0, 0, c.width, c.height);
        big = await add('photos', c, 'image/jpeg', 0.84);
      }
      const say = what.words ?? (what.photo ? 'A photo.' : what.kind === 'candle' ? 'A window with candlelight.' : 'A small surprise.');
      pageDoors.push({
        day: d.day,
        label: d.label,
        hinge: d.hinge,
        poly: d.poly,
        num: { pic: await add('numbers', numbers[i].canvas, 'image/webp', 0.9), box: numbers[i].box.map((v) => Math.round((v / k) * 100) / 100) as Box },
        cell: { pic: await add(what.photo ? 'photos' : 'cells', cell, 'image/webp', 0.86), box: d.box },
        kind: what.kind,
        ...(big === undefined ? {} : { big }),
        say: btoa(String.fromCharCode(...new TextEncoder().encode(say))),
      });
    }
    const data: PageData = {
      v: 1,
      w: wmm,
      h: hmm,
      skill: skillOf(project),
      date: target,
      feast,
      id: crypto.getRandomValues(new Uint32Array(1))[0].toString(36),
      doors: pageDoors,
      front: await add('card', front, 'image/jpeg', 0.86),
      evening: await add('card by candlelight', evening, 'image/jpeg', 0.82),
      table: await add('table', table, 'image/jpeg', 0.7),
      back: await add('paper back', back, 'image/jpeg', 0.8),
      eyes: await add('eyes', eyesPic.canvas, 'image/webp', 0.9),
      falling: [],
      until: [],
      refusals: [],
      peek: 0,
      peeked: 0,
      greeting: 0,
      pics,
    };
    for (const c of falling) data.falling.push(await add('falling', c, 'image/webp', 0.85));
    for (let i = 1; i <= n; i++) data.until.push(await slip(`Not until ${dayWords(doorDay(target, n, i), target)}!`, 270, 82, i));
    for (let i = 0; i < REFUSALS.length; i++) data.refusals.push(await slip(REFUSALS[i], 270, 82, 40 + i));
    data.peek = await slip(PEEK, 300, 118, 61, '#f6e58d');
    data.peeked = await slip(PEEKED, 200, 62, 62, '#e9dcb4', '#9c2720');
    data.greeting = await slip(feast ? 'Merry Christmas!' : 'Today is the day!', 480, 118, 63, '#f7f0dd', '#9c2720');

    // for a reader that runs no scripts: the card with its numbers
    const stillC = new OffscreenCanvas(Math.round(sheet.width * 0.6), Math.round(sheet.height * 0.6));
    stillC.getContext('2d')!.drawImage(sheet, 0, 0, stillC.width, stillC.height);
    const still = await address(stillC, 'image/jpeg', 0.75);
    data.hands = await packHands(project, 'point');
    if (data.hands) parts.hands = packedPictures(data.hands).reduce((n, s) => n + s.length, 0);
    parts['picture without scripts'] = still.length;
    const html = buildAdventPage(data, still, page);
    parts['script and style'] = page.script.length + page.style.length;
    return { blob: new Blob([html], { type: 'text/html' }), file: pageName(feast), doors, parts };
  } finally {
    off.dispose();
  }
}
