/**
 * Print and writing that were on the paper when it was creased (Project.crackedAs, CUT-245). Where a sheet was bent sharply its ink, toner or coating lets go in a thin, uneven
 * line, and what shows there is the paper; with every hand it went through a little dirt stays in that line.
 *
 * And where a printed piece stands out and is touched, at its corners and round its holes, it is rubbed off as well (edgeWear.ts, Project.rubbedAs): a mark of its own, in the same step, so that where both meet the print goes once.
 *
 * No pattern of its own: it asks the creases themselves. A crumpled card knows where it cracked (crumple/bake.ts `torn`), a wrinkled sheet breaks
 * along the sharpest folds of its relief (sheet/foldLines.ts), a crease made by hand has its line of broken fibres (sheet/pinch.ts).
 *
 * The damage is done to the picture of a piece, of the card, and to the writing (settle.ts) before any view draws them, so Standard, 3D paper and photos show the same lines
 * and none of them has to know of it. Runs in the page when something has come to rest; what it made is kept with what it was made from.
 */
import { valueNoise2D } from '../geometry/noise';
import { pointInRings } from '../geometry/polygon';
import { hashSeed } from '../util/random';
import { creaseMap } from '../crumple/maps';
import { creaseView } from '../crumple/record';
import { framingOf, pictureRect } from '../model/cardFraming';
import { cardPaperOf } from '../model/look';
import { getPaperType } from '../model/papers';
import { cardSides } from '../model/paperSides';
import type { Pinch } from '../model/pinches';
import type { Poke } from '../model/pokes';
import type { Layer, PaperParams, PaperType, PrintModeId, Project, Transform } from '../model/types';
import type { RenderLayer } from '../render/contracts';
import { foldsReady } from '../render/foldsDraw';
import { mat3Invert, mat3Mul, mat3Scale, mat3Translate, type Mat3 } from '../render/glkit';
import { paperSpot } from '../render/paperGrainAngle';
import { hash01 } from '../render/util';
import { place } from '../render/creaseDraw';
import { cardPinches } from '../sheet/card';
import { CARD, crackedAt, GLOSSY, pressedCracks, sheetCracks, STEP_MM, TO_THE_CORE, type Flake } from '../sheet/coatCracks';
import { coatNet } from '../sheet/coatNet';
import { foldWear, type Box } from '../sheet/foldLines';
import { hasFolds } from '../sheet/folds';
import { pinchRidges, pinchShape } from '../sheet/pinch';
import { edgeWear, edgeWearOf, NO_PRINT, type WornHole } from './edgeWear';
import { pieceSides } from './pieceColour';
import type { BuiltPiece } from './types';

/** A dot of writing, mm. */
const INK_DOT = 0.08;
/** How badly what lies on a sheet broke at a spot, 0..1. */
export type Broken = (x: number, y: number) => number;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The speckle of a rubbed fold is so large, as a share of the length of the paper's fibres. */
const SPECKLE = 0.4;
/** How far a wrinkled sheet of w x h mm is rubbed along its folds (sheet/foldLines.ts), at mm from its top left: the share of its paper that one sees through the ink. Null: it is not wrinkled enough. */
export const wrinkleBreaks = (paper: PaperType['id'], pp: PaperParams, spot: readonly [number, number], w: number, h: number, box?: Box): Broken | null =>
  hasFolds(paper, pp) && foldsReady() ? foldWear(pp.wrinkle, spot, w, h, SPECKLE * getPaperType(paper).fiberScaleMm, box) : null;

/** Where a piece has paper in its picture (wrinkleBreaks' box). `k`: mm of one of its dots. */
export function paperIn({ rings, x, y, width, height }: Pick<BuiltPiece, 'rings' | 'x' | 'y' | 'width' | 'height'>, k: number): Box {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of rings) for (const [u, v] of r) { a = Math.min(a, u - x); b = Math.min(b, v - y); c = Math.max(c, u - x); d = Math.max(d, v - y); }
  return a < c && b < d ? [Math.max(0, a) * k, Math.max(0, b) * k, Math.min(width, c) * k, Math.min(height, d) * k] : [0, 0, width * k, height * k];
}

/** From this gloss on a paper has a coat that splits: photo paper, gift wrap, a magazine page, and card that was made glossy. Where that is rubbed is beside its cracks. */
const COATED = 0.4;
export const isCoated = (paper: PaperType, pp: PaperParams): boolean => (pp.gloss ?? paper.gloss) >= COATED && !NO_PRINT.has(paper.id);
/**
 * Where the coat of a glossy sheet of w x h mm has split into hairlines (sheet/coatCracks.ts), at mm from its top left and for a dot of so many mm: along the folds of its wrinkles and
 * the creases made in it by hand. `to`: from its own coordinates to mm. Null: nowhere.
 */
export function coatSplits(paper: PaperType, pp: PaperParams, spot: readonly [number, number], w: number, h: number, box: Box | undefined, pinches: readonly Pinch[] | undefined, to: (x: number, y: number) => readonly [number, number]): ((x: number, y: number, dotMm: number) => number) | null {
  if (!isCoated(paper, pp)) return null;
  const seed = Math.round(spot[0] * 977 + spot[1] * 3571), off: Flake[] = [], all: Box = box ?? [0, 0, w, h];
  const cracks = hasFolds(paper.id, pp) && foldsReady() ? sheetCracks(coatNet(pp.wrinkle, spot, w, h, all), seed, all, off) : [];
  return crackedAt([...cracks, ...pressedCracks(pinchRidges(pinches, to, STEP_MM), seed, GLOSSY, off)], w, h, off);
}

/** So thick is a printed sheet, mm, whose print comes off in a line and flakes where it is pressed into a fold; on thinner paper it is the line of broken fibres (sheet/pinch.ts). */
const THICK_MM = 0.2;
/** What breaks along the creases made by hand in such a sheet: in place of pinchBreaks, and for a dot of so many mm. Null: a thin one, or there are none. */
export function pressSplits(paper: PaperType, pp: PaperParams, spot: readonly [number, number], w: number, h: number, pinches: readonly Pinch[] | undefined, to: (x: number, y: number) => readonly [number, number]): ((x: number, y: number, dotMm: number) => number) | null {
  if (!pinches?.length || NO_PRINT.has(paper.id) || (pp.thicknessMm ?? paper.thicknessMm) < THICK_MM) return null;
  const flakes: Flake[] = [], cracks = pressedCracks(pinchRidges(pinches, to, STEP_MM), Math.round(spot[0] * 977 + spot[1] * 3571), CARD, flakes);
  return crackedAt(cracks, w, h, flakes);
}

/** The same of creases made by hand. `to`: from the sheet's own coordinates to mm. */
export function pinchBreaks(list: readonly Pinch[] | undefined, to: (x: number, y: number) => readonly [number, number]): Broken | null {
  const s = pinchShape(list, to);
  return s && nearLine(s);
}
/** A crease's broken fibres. Most spots are far from its ridge, and how far takes long to work out: that is asked once for every CELL_MM (the line is 1.2 mm to either side at the
 *  most, and `near` says yes up to 1.6). */
const CELL_MM = 0.4;
function nearLine(s: NonNullable<ReturnType<typeof pinchShape>>): Broken {
  const [x0, y0, x1, y1] = s.box, w = Math.ceil((x1 - x0) / CELL_MM) + 1, cells = new Int8Array(w * (Math.ceil((y1 - y0) / CELL_MM) + 1));
  return (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return 0;
    const i = Math.floor((x - x0) / CELL_MM), j = Math.floor((y - y0) / CELL_MM), k = j * w + i;
    if (!cells[k]) cells[k] = s.near(x0 + (i + 0.5) * CELL_MM, y0 + (j + 0.5) * CELL_MM) ? 1 : -1;
    return cells[k] > 0 ? clamp01(1.15 * s.line(x, y)) : 0;
  };
}

/** The cracks of a crumpled card under `l` (the card itself: null), at canvas px as it is now. Null: that layer came later, or the creases are still being read. */
export function crumpleBreaks(p: Project, l: Layer | null): Broken | null {
  const c = p.crease, was = l && c?.at[l.id];
  if (!c || (l && !was)) return null;
  const maps = c.sheets.flatMap((id) => creaseMap(id)?.torn ?? []);
  if (!maps.length) return null;
  const { fx, fy, up } = creaseView(c, p.opening?.open, p.opening?.fold), { widthPx: W, heightPx: H } = p.canvas;
  let m = mat3Mul(mat3Mul(mat3Translate(fx ? 1 : 0, fy ? 1 : 0), mat3Scale(fx ? -1 : 1, fy ? -1 : 1)), mat3Scale(1 / W, 1 / H));
  // (a piece that was moved took its creases along)
  if (was) m = mat3Mul(m, mat3Mul(place(was), mat3Invert(place((l as Layer).transform as Transform))));
  // (on the other side of the paper a fold is pressed together, not pulled apart)
  const much = (up < 0 ? 0.5 : 1) / 255;
  return (x, y) => {
    const u = m[0] * x + m[3] * y + m[6], v = m[1] * x + m[4] * y + m[7];
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return 0;
    let most = 0;
    for (const { width, height, data } of maps) {
      const a = Math.min(width - 1.001, Math.max(0, u * width - 0.5)), b = Math.min(height - 1.001, Math.max(0, v * height - 0.5)), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, o = j * width + i;
      most = Math.max(most, (data[o] * (1 - s) + data[o + 1] * s) * (1 - t) + (data[o + width] * (1 - s) + data[o + width + 1] * s) * t);
    }
    return most * much;
  };
}

/** What breaks writing on a piece in hard lines: the splits of a coat under it, or else the creases made by hand; at mm from the top left of its picture. `k`: mm of one of its dots. */
export function lineBreaks(project: Project, rl: RenderLayer, p: BuiltPiece, k: number): (Broken | null)[] {
  const scale = rl.built!.buildScale, { pinches } = rl.layer, to = (x: number, y: number): [number, number] => [(x * scale - p.x) * k, (y * scale - p.y) * k];
  if (project.crackedAs !== 2) return [pinchBreaks(pinches?.list, to)];
  const spot = paperSpot(rl.layer.id, p.key), pressed = isCoated(p.paper, p.look.paper) ? null : pressSplits(p.paper, p.look.paper, spot, p.width * k, p.height * k, pinches?.list, to);
  if (!isCoated(p.paper, p.look.paper)) return [pressed ? (x, y) => pressed(x, y, INK_DOT) : pinchBreaks(pinches?.list, to)];
  const split = coatSplits(p.paper, p.look.paper, paperSpot(rl.layer.id, p.key), p.width * k, p.height * k, paperIn(p, k), pinches?.list, to);
  return [split && ((x, y) => split(x, y, INK_DOT))];
}

/** What a sheet knows of its own creases, for whoever draws on it: cheap to ask, and '' where there are none. */
export const wearKey = (paper: string, pp: PaperParams, pinches: object | undefined, number: (o: object) => number): string =>
  `${hasFolds(paper, pp) && pp.wrinkle > 0.35 ? `w${pp.wrinkle}${foldsReady() ? '' : '…'}` : ''}${pinches ? `p${number(pinches)}` : ''}`;
/** ... and of the crumpled card. */
export const crumpleKey = (p: Project, l: Layer | null): string => (p.crease && (!l || p.crease.at[l.id]) ? `c${p.crease.sheets.map((id) => `${id}${creaseMap(id) ? '' : '…'}`).join()} ${p.crease.page ?? ''}${p.opening?.open ?? ''}${l ? Object.values(p.crease.at[l.id]).join() : ''}` : '');

/** All of it in one. */
export function together(all: readonly (Broken | null)[]): Broken | null {
  const some = all.filter((f): f is Broken => !!f);
  return !some.length ? null : some.length === 1 ? some[0] : (x, y) => some.reduce((n, f) => Math.max(n, f(x, y)), 0);
}

/** How a broken line looks on a paper: how much of the print goes, how even the bare line is, and how much dirt stays in it. The coat of a photo comes off clean, to a whiter sheet. */
interface Line { gone: number; uneven: number; dirt: number; white: boolean }
const lineOf = (paper: PaperType): Line =>
  paper.id === 'glossy-photo' || paper.id === 'matte-photo' ? { gone: 1, uneven: 0.04, dirt: 0.3, white: true }
  // (where the ink went into the fibres a trace of it stays)
  : { gone: 0.98 - 0.2 * paper.inkAbsorption, uneven: 0.12, dirt: 1, white: false };
/** Fingers leave so much in a line, at the usual handling of a card (Finish.handling 0.25) and at the most. */
const DIRT = 0.13, DIRT_MOST = 0.42, USUAL = 0.25;
const GRIME = [0.9, 1, 1.18] as const;
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const srgb = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** Less than this is nothing: of a crack, and of a rubbed fold, which runs out softly. */
const CRACKED = 0.02, FAINT = 0.003;
/** Up to this much a glossy print is paler without a crack in its coat. */
const RUBBED_ONLY = 0.25;

/** Breaks the print of a picture. `core`: the paper under it, linear. `mm`: of a pixel. `rubbed`: how much of the paper one sees through the ink there (wrinkleBreaks). `split`: how much of a
 * dot is bare between two edges of a coat (coatSplits): then the alpha says where the coat still is. `only`: nowhere else is anything (px, each once).
 *  `has`: is there paper at a dot; without it, where the picture is. (Of a piece that was cut past the line the rim is no part of the picture, but printed all the same: it has no opacity there.) */
export function breakPrint(data: Uint8ClampedArray, w: number, h: number, broken: (i: number, j: number) => number, core: readonly number[], line: Line, handling: number, mm: number, seed: number, rubbed?: ((i: number, j: number) => number) | null, split?: ((i: number, j: number) => number) | null, only?: readonly number[], has?: (k: number) => boolean): boolean {
  // (where the print is only rubbed the coat is still there, and shines)
  const coatLeft = (bare: number): number => 255 * (1 - clamp01((bare - RUBBED_ONLY) / (1 - RUBBED_ONLY)));
  const dirt = line.dirt * Math.min(DIRT_MOST, DIRT * (handling / USUAL));
  let any = false;
  const paper = core.map(srgb);
  for (let n = 0, all = only ? only.length : w * h; n < all; n++) {
    const k = only ? only[n] : n, o = 4 * k, i = k % w, j = (k - i) / w, bare = split?.(i, j) ?? 0;
    if (has ? !has(k) : !data[o + 3]) { if (split) data[o + 3] = coatLeft(bare); continue; }
    const b = broken(i, j), r = rubbed?.(i, j) ?? 0;
    if (r >= FAINT) {
      any = true;
      // (a share of what one sees, as it was measured: between the two colours as they are on the screen)
      for (let c = 0; c < 3; c++) data[o + c] += r * line.gone * Math.max(0, paper[c] - data[o + c]);
    }
    if (bare > 0) { any = true; for (let c = 0; c < 3; c++) data[o + c] += bare * line.gone * (paper[c] - data[o + c]); }
    if (split) data[o + 3] = coatLeft(Math.max(bare, b < CRACKED ? 0 : b));
    if (b < CRACKED) continue;
    any = true;
    const x = i * mm, y = j * mm, tone = 1 + line.uneven * valueNoise2D(x * 9, y * 9, seed), grime = dirt * (0.55 + 0.9 * (0.5 + 0.5 * valueNoise2D(x * 0.8, y * 0.8, seed ^ 0x51))), gone = b * line.gone;
    for (let c = 0; c < 3; c++) {
      const own = LIN[data[o + c]], bare = Math.min(1, core[c] * tone);
      data[o + c] = srgb((own + (Math.max(own, bare) - own) * gone) * (1 - Math.min(0.8, grime * GRIME[c]) * b));
    }
  }
  return any;
}

interface Worn { key: string; built: NonNullable<RenderLayer['built']> }
const worn = new WeakMap<object, Worn>(), numbers = new WeakMap<object, number>();
let last = 0;
const numberOf = (o: object): number => numbers.get(o) ?? (numbers.set(o, ++last), last);
/** (as the renderer's resolvePrintMode, without the renderer) */
const printOf = ({ look, paper }: BuiltPiece): PrintModeId => (look.paper.printMode && look.paper.printMode !== 'auto' ? look.paper.printMode : paper.defaultPrint) as PrintModeId;

/** How many sheets each push of a tool went through: holes with one number were made at once. */
const pushes = new WeakMap<object, Map<number, number>>();
/** The holes a piece had before it was glued down: no other sheet has them, and not the card. Made through all that lay there at once, a hole is as fresh as the card. */
function ownHoles(p: Project, l: Layer): Poke[] {
  const list = l.pokes?.list;
  if (!list?.length) return [];
  let many = pushes.get(p.layers);
  if (!many) { many = new Map(); for (const { pokes } of p.layers) for (const n of new Set(pokes?.list.map((q) => q.n))) many.set(n, (many.get(n) ?? 0) + 1); pushes.set(p.layers, many); }
  return list.filter((q) => (many.get(q.n) ?? 0) < 2 && !p.pokes?.list.some((c) => c.n === q.n));
}
/** ... and where they are in a piece: the ring of its outline round each. (One that broke out to the edge has none.) */
function holesIn(p: BuiltPiece, holes: readonly Poke[], scale: number, k: number): WornHole[] {
  return holes.flatMap((q) => {
    const x = q.x * scale, y = q.y * scale, ring = p.rings.slice(1).find((r) => pointInRings(x, y, [r]) && r.every(([u, v]) => Math.hypot(u - x, v - y) * k < 2 * q.d + 2));
    return ring ? [{ x: x - p.x, y: y - p.y, ring: ring.map(([u, v]): [number, number] => [(u - x) * k, (v - y) * k]), seed: q.n }] : [];
  });
}
/** The wear of the piece that is being worked on (edgeWear.ts): one sheet for all of them, wiped before the next. */
let sheetWear = new Float32Array(0), written: readonly number[] = [];
function cleanSheet(size: number): Float32Array {
  if (sheetWear.length < size) sheetWear = new Float32Array(size);
  else for (const d of written) sheetWear[d] = 0;
  written = [];
  return sheetWear;
}
/** The same piece with its print broken along its creases. `keep`: a hand is moving something: what was made before will do. */
export function wornPiece(project: Project, rl: RenderLayer, keep = false): RenderLayer {
  const { built, layer } = rl;
  if (!(project.crackedAs || project.rubbedAs) || !built || built.craft || !(layer.kind === 'image' || layer.kind === 'shape' || (layer.kind === 'text' && !layer.written))) return rl;
  const first = built.pieces.find((p) => !p.ink), { look } = first ?? {}, crease = project.crackedAs ? project.crease : undefined, had = worn.get(built);
  if (!look || look.paper.clearFilm || look.paper.vinyl !== undefined || NO_PRINT.has(look.paper.type)) return rl;
  const own = project.crackedAs ? wearKey(look.paper.type, look.paper, layer.pinches, numberOf) : '', all = crease ? crumpleKey(project, layer) : '';
  const edges = project.rubbedAs ? edgeWearOf(look, 'sticker' in layer && !!layer.sticker, project.finish.handling ?? 0) : 0, holes = edges ? ownHoles(project, layer) : [];
  if (!own && !all && !edges) return rl;
  const key = `${own}|${all}|${own || all ? project.finish.handling ?? 0 : ''}|${project.crackedAs}|${edges ? `e${edges} ${holes.map((q) => q.n).join()}` : ''}`;
  if (had?.key === key || (keep && had)) return { ...rl, built: had.built };
  const perMm = project.canvas.dpi / 25.4, m = rl.layerMatrix, k = Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])) / perMm, scale = built.buildScale;
  let any = false;
  const pieces = built.pieces.map((p) => {
    if (p.ink || !p.width) return p;
    const sides = pieceSides(layer, p, printOf(p));
    if (sides.own) return p; // (one colour all through: nothing lies on it that could come off)
    const w = p.width, h = p.height, line = lineOf(p.paper), texel = mat3Mul(m, mat3Translate(p.x, p.y)), seed = p.seed >>> 0;
    // (a coat splits, and is rubbed beside that: sheet/coatCracks.ts)
    const coat = project.crackedAs === 2 && isCoated(p.paper, p.look.paper), folds = coat || !project.crackedAs ? null : wrinkleBreaks(p.paper.id, p.look.paper, paperSpot(layer.id, p.key), w * k, h * k, paperIn(p, k)), to = (x: number, y: number): [number, number] => [(x * scale - p.x) * k, (y * scale - p.y) * k];
    const splits = coat ? coatSplits(p.paper, p.look.paper, paperSpot(layer.id, p.key), w * k, h * k, paperIn(p, k), layer.pinches?.list, to) : null;
    const pressed = coat || project.crackedAs !== 2 ? null : pressSplits(p.paper, p.look.paper, paperSpot(layer.id, p.key), w * k, h * k, layer.pinches?.list, to);
    const here: Broken | null = coat || pressed || !project.crackedAs ? null : pinchBreaks(layer.pinches?.list, to), fallen = crease ? crumpleBreaks(project, layer) : null;
    // (a fold pressed in card is open down to the core: the same white as at the cut edge and along the folds of a worn piece, build/rubbed.ts, with no dirt in it and no trace of the ink)
    const rubbed = (folds || pressed) && ((i: number, j: number): number => { const x = (i + 0.5) * k, y = (j + 0.5) * k; return Math.max(folds?.(x, y) ?? 0, ((pressed?.(x, y, k) ?? 0) * TO_THE_CORE) / line.gone); });
    const wear = edges ? edgeWear({ into: cleanSheet(w * h), w, h, mm: k, rings: p.rings.map((r) => r.map(([x, y]): [number, number] => [x - p.x, y - p.y])), fields: p.fields, pad: p.pad, holes: holesIn(p, holes, scale, k), much: edges, seed: hashSeed(p.seed, p.key), speckle: SPECKLE * p.paper.fiberScaleMm }) : null;
    if (wear) written = wear.dots;
    if (!folds && !pressed && !here && !fallen && !splits && !wear) return p;
    // (the stronger of the two: a fold that runs out at a corner does not rub it twice)
    const edge = wear && ((i: number, j: number): number => wear.at[Math.min(h - 1, Math.max(0, Math.round(j))) * w + Math.min(w - 1, Math.max(0, Math.round(i)))]), rubs = edge && rubbed ? (i: number, j: number): number => Math.max(edge(i, j), rubbed(i, j)) : (edge ?? rubbed), only = coat || folds || pressed || here || fallen ? undefined : wear?.dots;
    const core = line.white ? [0.95, 0.955, 0.96] : sides.core;
    const broken = (i: number, j: number): number => {
      const x = i + 0.5, y = j + 0.5;
      return Math.max(here ? here(x * k, y * k) : 0, fallen ? fallen(texel[0] * x + texel[3] * y + texel[6], texel[1] * x + texel[4] * y + texel[7]) : 0);
    };
    // (of a piece there may be more than one picture: without its painted light, and for 3D paper with that of a worn corner: types.ts)
    const on = (was: BuiltPiece['albedo']): BuiltPiece['albedo'] | null => {
      const d = new Uint8ClampedArray(was.data), kx = w / was.width, ky = h / was.height;
      return breakPrint(d, was.width, was.height, kx === 1 && ky === 1 ? broken : (i2, j2) => broken((i2 + 0.5) * kx - 0.5, (j2 + 0.5) * ky - 0.5), core, line, project.finish.handling ?? 0, k * kx, seed, rubs && ((i2, j2) => rubs((i2 + 0.5) * kx - 0.5, (j2 + 0.5) * ky - 0.5)), coat ? (i2, j2) => splits?.((i2 + 0.5) * kx * k, (j2 + 0.5) * ky * k, kx * k) ?? 0 : null, kx === 1 && ky === 1 ? only : undefined, edges && kx === 1 && ky === 1 ? (q) => p.fields[4 * q] > 0 : undefined) ? { ...was, data: d } : null;
    };
    const albedo = on(p.albedo);
    if (!albedo) return p;
    any = true;
    const plain = p.plain && on(p.plain), soft = p.soft && on(p.soft), { whole } = p, was = whole && (project.crackedAs === 2 || edges) && on(whole.albedo);
    // (3D paper and photos make newer holes themselves, in the piece as it was before: holes/whole.ts. With step 1 of crackedAs that one was not broken, and stays so)
    return { ...p, albedo, ...(plain ? { plain } : {}), ...(soft ? { soft } : {}), ...(coat ? { split: true as const } : {}), ...(was ? { whole: { ...whole!, albedo: was, ...(coat ? { split: true as const } : {}), version: `${whole!.version}|worn ${key}` } } : {}), version: `${p.version}|worn ${key}` };
  });
  const now = any ? { ...built, pieces, version: `${built.version}|worn ${key}` } : built;
  worn.set(built, { key, built: now });
  return any ? { ...rl, built: now } : rl;
}

/** What happened to what lies on the card itself, at canvas px: where it broke, and where it is rubbed along its wrinkles. */
function cardWear(p: Project): { broken: Broken | null; rubbed: Broken | null; split: ((x: number, y: number, dotMm: number) => number) | null } {
  const perMm = p.canvas.dpi / 25.4, pp = cardPaperOf(p), w = p.canvas.widthPx / perMm, h = p.canvas.heightPx / perMm, marks = cardPinches(p);
  const spot = [hash01(p.id, 'bx') * 300, hash01(p.id, 'by') * 300] as const, paper = getPaperType(pp.type), coat = p.crackedAs === 2 && isCoated(paper, pp), folds = coat ? null : wrinkleBreaks(pp.type, pp, spot, w, h), own = marks && nearLine(marks);
  const split = coat ? coatSplits(paper, pp, spot, w, h, undefined, marks ? p.pinches!.list : undefined, (x, y) => [x / perMm, y / perMm]) : null;
  return { broken: together([!coat && own ? (x, y) => own(x / perMm, y / perMm) : null, crumpleBreaks(p, null)]), rubbed: folds && ((x, y) => folds(x / perMm, y / perMm)), split: split && ((x, y, dotMm) => split(x / perMm, y / perMm, dotMm)) };
}
/** All in one, for what is written on it. */
export const cardBreaks = (p: Project): Broken | null => { const { broken, rubbed, split } = cardWear(p); return together([broken, rubbed, split && ((x, y) => split(x, y, INK_DOT))]); };
export const cardWearKey = (p: Project): string => [wearKey(p.background.paper.type, cardPaperOf(p), p.pinches, numberOf), crumpleKey(p, null)].filter(Boolean).join('|');

/** The card's picture has at least so many dots a mm where it breaks, and never more than so many in all. */
const CARD_PX_MM = 9, MOST_PX = 9e6;
const faces = new WeakMap<ImageBitmap, { key: string; bmp: ImageBitmap }>();
/** The card's printed picture with its print broken; the same picture where nothing is. */
export function wornFace(p: Project, picture: ImageBitmap): ImageBitmap {
  const paper = getPaperType(p.background.paper.type), creased = p.crackedAs && p.background.imageAssetId && !NO_PRINT.has(paper.id) ? cardWearKey(p) : '';
  if (!creased || typeof OffscreenCanvas !== 'function') return picture;
  const key = `${creased}|${p.finish.handling ?? 0}`, had = faces.get(picture);
  if (had?.key === key) return had.bmp;
  const { broken, rubbed, split } = cardWear(p);
  if (!broken && !rubbed && !split) return picture;
  // (a small photo is made larger: a crack is a tenth or two of a mm wide)
  const { widthPx: W, heightPx: H } = p.canvas, perMm = p.canvas.dpi / 25.4, was = pictureRect(picture.width, picture.height, W, H, framingOf(p.background));
  const up = Math.max(1, Math.min((CARD_PX_MM * was.w) / perMm / picture.width, Math.sqrt(MOST_PX / (picture.width * picture.height)))), w = Math.round(picture.width * up), h = Math.round(picture.height * up), c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return picture;
  g.imageSmoothingQuality = 'high';
  g.drawImage(picture, 0, 0, w, h);
  const pic = g.getImageData(0, 0, w, h), sx = was.w / w, sy = was.h / h, hex = cardSides(p.background).core, line = lineOf(paper);
  const core = line.white ? [0.95, 0.955, 0.96] : [1, 3, 5].map((i) => LIN[parseInt(hex.slice(i, i + 2), 16) || 0]);
  const at = (f: Broken | null) => (i: number, j: number): number => { const x = was.x + (i + 0.5) * sx, y = was.y + (j + 0.5) * sy; return !f || x < 0 || y < 0 || x > W || y > H ? 0 : f(x, y); };
  const clear = split && Uint8Array.from({ length: w * h }, (_, i) => pic.data[4 * i + 3]), done = breakPrint(pic.data, w, h, at(broken), core, line, p.finish.handling ?? 0, sx / perMm, 7, rubbed && at(rubbed), split && at((x, y) => split(x, y, sx / perMm)));
  // (the alpha of the card's own picture is what the paper shows through it, and says nothing of a coat)
  if (clear) for (let i = 0; i < clear.length; i++) pic.data[4 * i + 3] = clear[i];
  if (done) g.putImageData(pic, 0, 0);
  const bmp = done ? c.transferToImageBitmap() : picture;
  faces.set(picture, { key, bmp });
  return bmp;
}
