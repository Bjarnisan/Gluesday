/**
 * The user's own card laid out on the fire's grid: what lies where, stacked how high, of which paper; and after the
 * fire, what that means for the card and each layer (model/burn.ts maps, shrunk tape, spread glue). No DOM.
 */
import { BURN_MET } from '../model/newMarks';
import { decodeBurn, emptyGrid, encodeBurn, mirrorBurn, sampleBurn, type BurnMap } from '../model/burn';
import { groupIndex } from '../model/groups';
import { openPage, OTHER_FACE, otherFaceAxis, pageContent, type PageId } from '../model/pages';
import { getPaperType } from '../model/papers';
import { pxPerMm } from '../model/units';
import { mat3Apply, mat3Invert, mat3Mul, mat3Translate, type Mat3 } from '../render/glkit';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { pointInRing } from '../geometry/polygon';
import { signedDistance } from '../build/rasterize';
import { cardOutline } from '../cut/cardOutline';
import { sticksOut } from '../model/cardShapes';
import type { BuiltLayer } from '../build/types';
import type { Layer, PaperType, Project } from '../model/types';
import { dropCrumbs, ragAt, ragShift, widened } from './rag';
import { blackStrip, holeFar, joinedGone, joinedScorch, lipMm } from './meet';
import { effectiveDefault } from '../state/pieceDefaults';
import { hashSeed } from '../util/random';
import { HOLE_F, LEVELS, MAT, Sim, incombustible } from './sim';

/** What the engine knows about a layer's shape (engine/Engine.ts builder.latest and layerMatrix). */
export interface Shapes {
  built(layer: Layer): BuiltLayer | undefined;
  matrix(layer: Layer, built: BuiltLayer | undefined): Mat3;
}

export interface CardGrid {
  project: Project;
  sim: Sim;
  /** One cell in mm and in canvas px. */
  cellMm: number;
  cellPx: number;
  /** Stacking level (1..3) of each visible layer; the card is 0. */
  level: Map<string, number>;
  /** The cells each paper or tape layer covers. */
  foot: Map<string, number[]>;
  /** A card with a shape: how far (mm) each cell lies inside its outline, below 0 beside it. */
  inMm?: Float32Array;
  /** The fuel of every level as it was before the fire: what burnt earlier keeps the edge it has. */
  before: Float32Array[];
  /** Per level: the cells where paper lies glued on a card that burns, the two as one thicker sheet (burn/meet.ts). */
  joined: Uint8Array[];
  /** The maker's skill and the card's own seed: how evenly the two edges meet. */
  skill: number;
  seed: number;
  /** Cells (level x cells + cell) of the pieces that stick out over the card's edge. */
  out?: Set<number>;
}

/** How deep inside the card's outline every cell lies. Null = a rectangle: all of the grid is card. */
function outlineOn(project: Project, w: number, h: number, cellPx: number, cellMm: number): Float32Array | null {
  const o = project.background.shape ? cardOutline(project) : null;
  if (!o) return null;
  const d = signedDistance(o.rings.map((r) => r.map(([x, y]) => [x / cellPx, y / cellPx] as [number, number])), w, h, 0, 0, 60);
  return d.map((v) => v * cellMm);
}

export function materialOf(p: PaperType): number {
  if (p.metallic) return MAT.foil;
  if (p.id === 'tissue' || p.id === 'vellum' || p.id === 'crepe') return MAT.tissue;
  if (p.thicknessMm >= 0.25) return MAT.card;
  return p.dyedThrough ? MAT.construction : MAT.paper;
}

/** How fast a sheet of this thickness burns beside the usual one of its kind. */
export function rateOf(mat: number, thicknessMm: number): number {
  const usual = mat === MAT.card ? 0.3 : mat === MAT.construction ? 0.22 : mat === MAT.tissue ? 0.04 : 0.1;
  return Math.min(1.5, Math.max(0.4, Math.sqrt(usual / Math.max(0.02, thicknessMm))));
}

/** The cells of one layer: `core` on the paper, `rim` within a millimetre of it. */
function footprint(layer: Layer, shapes: Shapes, project: Project, w: number, h: number, cellPx: number) {
  const out = new Map<number, { core: boolean; mat: number; rate: number }>();
  const k = pxPerMm(project.canvas.dpi);
  const scan = (xs: number[], ys: number[], at: (x: number, y: number, i: number) => void): void => {
    const i0 = Math.max(0, Math.floor(Math.min(...xs) / cellPx) - 2), i1 = Math.min(w - 1, Math.ceil(Math.max(...xs) / cellPx) + 2);
    const j0 = Math.max(0, Math.floor(Math.min(...ys) / cellPx) - 2), j1 = Math.min(h - 1, Math.ceil(Math.max(...ys) / cellPx) + 2);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) at((i + 0.5) * cellPx, (j + 0.5) * cellPx, j * w + i);
  };
  if (layer.kind === 'tape') {
    const m = shapes.matrix(layer, undefined);
    const ring = tapeOutline(tapePose(layer), layer.lengthMm, layer.widthMm).map(([x, y]) => mat3Apply(m, x * k, y * k));
    scan(ring.map((p) => p[0]), ring.map((p) => p[1]), (x, y, i) => {
      if (pointInRing(x, y, ring)) out.set(i, { core: true, mat: MAT.tape, rate: 1 });
    });
    return out;
  }
  const built = shapes.built(layer);
  if (!built) return out;
  const lm = shapes.matrix(layer, built);
  // (pin holes are not a thing lying on the card: nothing there to burn, to shield the paper or to take a spill)
  // (nor is a handle: it stands clear of what burns)
  if (layer.kind === 'craft' && (layer.craft === 'pins' || layer.handle)) return out;
  if (layer.kind === 'craft') {
    // cotton wool goes up at once, wool and pom-poms smoulder, buttons and eyes only melt and blacken
    const sp = built.craft;
    if (!sp) return out;
    const mat = layer.craft === 'cotton' ? MAT.tissue : layer.craft === 'yarn' || layer.craft === 'pompom' ? MAT.construction : MAT.plastic;
    const inv = mat3Invert(mat3Mul(lm, mat3Translate(sp.x0, sp.y0)));
    const c = [[0, 0], [sp.w, 0], [0, sp.h], [sp.w, sp.h]].map(([x, y]) => mat3Apply(lm, sp.x0 + x, sp.y0 + y));
    scan(c.map((q) => q[0]), c.map((q) => q[1]), (x, y, i) => {
      const [u, v] = mat3Apply(inv, x, y);
      const a = Math.floor(u), b = Math.floor(v);
      if (a >= 0 && b >= 0 && a < sp.w && b < sp.h && sp.alb[4 * (b * sp.w + a) + 3] > 127) out.set(i, { core: true, mat, rate: 1 });
    });
    return out;
  }
  for (const p of built.pieces) {
    if (p.ink) continue;
    const m = mat3Mul(lm, mat3Translate(p.x, p.y));
    const inv = mat3Invert(m);
    const mat = materialOf(p.paper), rate = rateOf(mat, p.look.paper.thicknessMm ?? p.paper.thicknessMm);
    const c = [mat3Apply(m, 0, 0), mat3Apply(m, p.width, 0), mat3Apply(m, 0, p.height), mat3Apply(m, p.width, p.height)];
    scan(c.map((q) => q[0]), c.map((q) => q[1]), (x, y, i) => {
      const [u, v] = mat3Apply(inv, x, y);
      const a = Math.floor(u), b = Math.floor(v);
      if (a < 0 || b < 0 || a >= p.width || b >= p.height) return;
      const sd = p.fields[4 * (b * p.width + a)];
      if (sd < -0.9 * k) return;
      const had = out.get(i);
      if (!had?.core) out.set(i, { core: sd > 0, mat, rate });
    });
  }
  return out;
}

export function buildGrid(project: Project, shapes: Shapes): CardGrid {
  const k = pxPerMm(project.canvas.dpi);
  const wMm = project.canvas.widthPx / k, hMm = project.canvas.heightPx / k;
  const cellMm = Math.max(0.5, Math.sqrt((wMm * hMm) / 90000));
  const cellPx = cellMm * k;
  const w = Math.ceil(wMm / cellMm), h = Math.ceil(hMm / cellMm);
  // (every card is a sheet of its own: the same spot does not burn to the same hole on two cards)
  const sim = new Sim(w, h, cellMm, hashSeed(project.id, 'fire') % 100003);
  const cardPaper = getPaperType(project.background.paper.type);
  const cardMat = materialOf(cardPaper);
  sim.mat[0].fill(cardMat);
  const inMm = outlineOn(project, w, h, cellPx, cellMm) ?? undefined;
  // (a cell that is cut through is paper: the fire goes to the very edge)
  if (inMm) for (let i = 0; i < inMm.length; i++) if (inMm[i] < -0.7 * cellMm) sim.mat[0][i] = 0;
  sim.rate[0].fill(rateOf(cardMat, project.background.paper.thicknessMm ?? cardPaper.thicknessMm));
  const old = project.burn ? decodeBurn(project.burn) : null;
  const load = (l: number, i: number, scorch: number, gone: number, melt: number): void => {
    if (gone > 0.5) sim.f[l][i] = 0;
    if (incombustible(sim.mat[l][i])) sim.Tmax[i] = Math.max(sim.Tmax[i], scorch / 1.3 + (sim.mat[l][i] === MAT.foil ? 0.12 : 0.18));
    else {
      sim.c[l][i] = Math.max(sim.c[l][i], Math.min(1, scorch / 0.85));
      sim.had[l][i] = Math.max(sim.had[l][i], scorch);
    }
    sim.melt[i] = Math.max(sim.melt[i], melt);
  };
  if (old)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = (i + 0.5) * cellPx, y = (j + 0.5) * cellPx;
        load(0, j * w + i, sampleBurn(old, old.scorch, x, y), sampleBurn(old, old.gone, x, y), sampleBurn(old, old.melt, x, y));
      }

  const level = new Map<string, number>();
  const foot = new Map<string, number[]>();
  const top = new Uint8Array(w * h);
  const gi = groupIndex(project);
  let out: Set<number> | undefined;
  const joined = sim.f.map(() => new Uint8Array(w * h));
  for (const layer of project.layers) {
    if (!gi.visible(layer)) continue;
    const cells = layer.kind === 'tape' || layer.kind === 'image' || layer.kind === 'text' || layer.kind === 'shape' || layer.kind === 'craft' ? footprint(layer, shapes, project, w, h, cellPx) : null;
    if (!cells?.size) continue;
    let under = 0;
    for (const [i, c] of cells) if (c.core && top[i] > under) under = top[i];
    const l = Math.min(LEVELS - 1, under + 1);
    level.set(layer.id, l);
    foot.set(layer.id, [...cells.keys()]);
    if (sticksOut(project, layer)) for (const i of cells.keys()) (out ??= new Set()).add(l * w * h + i);
    const burn = layer.burn ? decodeBurn(layer.burn) : null;
    const inv = burn ? mat3Invert(shapes.matrix(layer, undefined)) : null;
    const paper = layer.kind === 'image' || layer.kind === 'text' || layer.kind === 'shape';
    for (const [i, c] of cells) {
      if (paper && c.mat !== MAT.tissue && !incombustible(c.mat) && sim.mat[0][i] && !incombustible(sim.mat[0][i])) joined[l][i] = 1;
      if (c.core) top[i] = Math.max(top[i], l);
      else if (sim.mat[l][i]) continue;
      sim.mat[l][i] = c.mat;
      sim.rate[l][i] = c.rate;
      if (burn && inv) {
        const [x, y] = mat3Apply(inv, ((i % w) + 0.5) * cellPx, (Math.floor(i / w) + 0.5) * cellPx);
        load(l, i, sampleBurn(burn, burn.scorch, x, y), sampleBurn(burn, burn.gone, x, y), sampleBurn(burn, burn.melt, x, y));
      }
    }
  }
  return { project, sim, cellMm, cellPx, level, foot, inMm, before: sim.f.map((f) => f.slice()), joined, skill: effectiveDefault(project, 'skill'), seed: hashSeed(project.id, 'meet') % 100003, out };
}

/**
 * How brown a spot of a level is. The card stays cleaner under what was glued on it, as long as that lies there: where it charred or burnt away the
 * fire was at the card itself, and no white shows in the hole (the glue kept the card from charring, so its brown comes from the heat).
 */
export function scorchAt(g: CardGrid, l: number, i: number): number {
  const { sim } = g, s = sim.scorch(l, i);
  if (l > 0) return s;
  let under = false, open = 0;
  for (let k = 1; k < LEVELS; k++) {
    if (!sim.mat[k][i] || incombustible(sim.mat[k][i])) continue;
    under = true;
    open = Math.max(open, sim.f[k][i] < HOLE_F ? 1 : Math.min(1, sim.c[k][i] / 0.35));
  }
  if (!under) return s;
  // (yellow brown at the least: a tooth of the hole above reaches a little beyond what was hottest)
  return s * 0.6 * (1 - open) + Math.max(s, 0.38, Math.min(0.7, (sim.Tmax[i] - 0.16) * 0.9)) * open;
}

export const goneAt = (sim: Sim, l: number, i: number): number => (sim.mat[l][i] ? Math.min(1, Math.max(0, (1 - sim.f[l][i]) * 1.5 - 0.25)) : 0);

/** How much of the card itself is burnt right through, 0..1. */
export const cardGone = (sim: Sim): number => sim.cardGone();

/** A map is this much finer than the fire's own cells: its edge has teeth that those are too coarse for. */
const FINER = 2;
/** Crumbs of hole beside the real ones, and of paper hanging in a hole, are not kept when smaller than this, mm2. */
const CRUMB_MM2 = 3;

/** What `read` says where the fire did nothing. */
const UNTOUCHED = [0, 0, 0] as const;

/**
 * A map made from `read` over a box of `w` x `h` cells, never less than what was there; null = nothing new. `toMm2`: how many cells a square mm has
 * (0: crumbs are kept).
 */
function mapOf(
  old: BurnMap | undefined,
  x0: number, y0: number, cell: number, w: number, h: number,
  read: (x: number, y: number) => readonly [number, number, number],
  toMm2 = 0,
): BurnMap | null {
  const g = emptyGrid(x0, y0, cell, w, h);
  const was = old ? decodeBurn(old) : null;
  // (burnt before on the same cells: no need to read between them)
  const same = !!was && was.w === w && was.h === h && was.cell === cell && was.x0 === x0 && was.y0 === y0;
  const to = [g.scorch, g.gone, g.melt], from = was && [was.scorch, was.gone, was.melt];
  let fresh = false;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell;
      const k = j * w + i;
      const now = read(x, y);
      if (now === UNTOUCHED && !was) continue;
      for (let c = 0; c < 3; c++) {
        const before = !from ? 0 : same ? from[c][k] : Math.round(sampleBurn(was!, from[c], x, y) * 255);
        const v = Math.round(now[c] * 255);
        if (v > before + 14) fresh = true;
        // (coarse steps: smaller files, and no visible banding in brown paper)
        to[c][k] = Math.max(before, v < 10 ? 0 : v > 246 ? 255 : v & ~3);
      }
    }
  if (fresh && toMm2) dropCrumbs(g.gone, w, h, CRUMB_MM2 * toMm2);
  return fresh ? encodeBurn(g) : null;
}

export interface LayerChange {
  id: string;
  burn?: BurnMap;
  remove?: boolean;
  /** Tape: the shrunk strip. */
  tape?: { lengthMm: number; widthMm: number; color: string };
  /** Hot glue and other smears: run and spread, and gone where the paper under them is. */
  strokes?: { points: [number, number][]; widthMm: number }[];
}

export interface BurnResult {
  card?: BurnMap;
  layers: LayerChange[];
  /** The other face of the same sheet (a card that opens). */
  back?: { page: PageId; burn: BurnMap };
}


function darker(hex: string, t: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v * (1 - t * [0.45, 0.65, 0.78][i])));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** What the fire on `g` changes on the card. */
export function burnResult(g: CardGrid, shapes: Shapes): BurnResult {
  const { project, sim, cellPx } = g;
  const { w, h } = sim;
  const k = pxPerMm(project.canvas.dpi);
  const cellAt = (x: number, y: number): number => {
    const i = Math.floor(x / cellPx), j = Math.floor(y / cellPx);
    return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i;
  };
  const topAt = (i: number): number => {
    for (let l = LEVELS - 1; l > 0; l--) if (i >= 0 && sim.mat[l][i]) return l;
    return 0;
  };
  // (beside a card with a shape: what its nearest paper is, for the same reason as below)
  const paper = (i: number, j: number): number => {
    if (!g.inMm || sim.mat[0][j * w + i]) return j * w + i;
    let best = j * w + i, near = 9;
    for (let v = Math.max(0, j - 2); v <= Math.min(h - 1, j + 2); v++)
      for (let u = Math.max(0, i - 2); u <= Math.min(w - 1, i + 2); u++) {
        const d = (u - i) ** 2 + (v - j) ** 2;
        if (d < near && sim.mat[0][v * w + u]) (near = d), (best = v * w + u);
      }
    return best;
  };
  const out: BurnResult = { layers: [] };
  /** Cells of each level that the fire was at just now, or within 2 mm of: there the new edge is drawn. An older hole keeps its own. */
  const reach = Math.ceil(2 / g.cellMm);
  const near = sim.f.map((f, l) => {
    const a = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (f[i] === g.before[l][i]) continue;
      const x = i % w, y = (i - x) / w;
      for (let v = Math.max(0, y - reach); v <= Math.min(h - 1, y + reach); v++) a.fill(1, v * w + Math.max(0, x - reach), v * w + Math.min(w - 1, x + reach) + 1);
    }
    return a;
  });
  /** Where there is anything to see: cells that are brown, molten or burnt just now, and what is read from a few cells away (between cells, `paper`). */
  const marked = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    let any = 255 * sim.melt[i] >= 9;
    for (let l = 0; l < LEVELS && !any; l++) any = !!near[l][i] || (!!sim.mat[l][i] && 255 * scorchAt(g, l, i) >= 9);
    if (any) marked[i] = 1;
  }
  const busy = widened(marked, w, h, 4);
  const rag = [0, 0, 0, 0];
  /**
   * What the fire did at a spot (canvas px), between its cells: brown and molten as it left it, and the hole with its ragged edge. A cell is read at
   * the level `level` says (-1: nothing there), on the cell `cell` says.
   */
  const seen = (x: number, y: number, own: number, level: (i: number) => number, cell: (i: number) => number = (i) => i): readonly [number, number, number] => {
    const here = Math.min(h - 1, Math.max(0, Math.floor(y / cellPx))) * w + Math.min(w - 1, Math.max(0, Math.floor(x / cellPx)));
    if (!busy[here]) return UNTOUCHED;
    const at = (px: number, py: number, read: (l: number, i: number) => number): number => {
      const fx = Math.min(w - 1, Math.max(0, px / cellPx - 0.5)), fy = Math.min(h - 1, Math.max(0, py / cellPx - 0.5)), ix = Math.min(w - 2, Math.floor(fx)), iy = Math.min(h - 2, Math.floor(fy)), tx = fx - ix, ty = fy - iy;
      const of = (i: number): number => { const c = cell(i), l = level(c); return l < 0 || !sim.mat[l][c] ? 0 : read(l, c); }, i = iy * w + ix;
      return (of(i) * (1 - tx) + of(i + 1) * tx) * (1 - ty) + (of(i + w) * (1 - tx) + of(i + w + 1) * tx) * ty;
    };
    const scorch = at(x, y, (l, i) => scorchAt(g, l, i)), melt = at(x, y, (_, i) => sim.melt[i]);
    const c = cell(here), l = level(c);
    if (l < 0 || !near[l][c]) return [scorch, 0, melt];
    const [sx, sy] = ragShift(own);
    ragAt(x / k + sx, y / k + sy, rag);
    return [scorch, at(x + rag[0] * k, y + rag[1] * k, (v, i) => (near[v][i] ? goneAt(sim, v, i) : 0)), melt];
  };
  const toMm2 = ((FINER * k) / cellPx) ** 2;
  // one cell wider than the card all round: a map is read as unburnt beyond its own edge, which would leave a thread of
  // paper along the card's edge where the fire took it all
  const card = mapOf(project.burn, -cellPx, -cellPx, cellPx / FINER, FINER * (w + 2), FINER * (h + 2), (x, y) => seen(x, y, 0, () => 0, (i) => paper(i % w, Math.floor(i / w))), toMm2);
  if (card) out.card = card;

  const gi = groupIndex(project);
  // glued paper has its holes from the card under it (burn/meet.ts)
  /** Is this spot under paper glued on a burning card? (Read between the cells and well inside the paper: beside a letter there is no strip.) */
  const covered = (x: number, y: number): boolean => {
    const fx = Math.min(w - 1, Math.max(0, x / cellPx - 0.5)), fy = Math.min(h - 1, Math.max(0, y / cellPx - 0.5)), i = Math.min(w - 2, Math.floor(fx)), j = Math.min(h - 2, Math.floor(fy)), tx = fx - i, ty = fy - j;
    const paper = (c: number): boolean => g.joined.some((m) => m[c]);
    const at = (c: number): number => ([c, c - 2, c + 2, c - 2 * w, c + 2 * w].every((q) => q >= 0 && q < w * h && paper(q)) ? 1 : 0), c = j * w + i;
    return (at(c) * (1 - tx) + at(c + 1) * tx) * (1 - ty) + (at(c + w) * (1 - tx) + at(c + w + 1) * tx) * ty > 0.6;
  };
  /** How brown the card itself is at a spot, read between the cells. */
  const cardBrown = (x: number, y: number): number => {
    const fx = Math.min(w - 1, Math.max(0, x / cellPx - 0.5)), fy = Math.min(h - 1, Math.max(0, y / cellPx - 0.5)), i = Math.min(w - 2, Math.floor(fx)), j = Math.min(h - 2, Math.floor(fy)), tx = fx - i, ty = fy - j, c = j * w + i;
    return (sim.scorch(0, c) * (1 - tx) + sim.scorch(0, c + 1) * tx) * (1 - ty) + (sim.scorch(0, c + w) * (1 - tx) + sim.scorch(0, c + w + 1) * tx) * ty;
  };
  const holes = out.card ?? project.burn, far = (holes ? holeFar(holes, 1 / k) : null) ?? (() => 99);
  const lipAt = (x: number, y: number): number => lipMm(x / k, y / k, g.skill, g.seed);
  if (out.card && holes) out.card = blackStrip(out.card, covered, far, 1 / k, g.skill, g.seed);

  for (const layer of project.layers) {
    if (!gi.visible(layer) || layer.kind === 'glitter') continue;
    const l = g.level.get(layer.id);
    const cells = g.foot.get(layer.id);
    if (cells && l !== undefined) {
      // (where it is glued on the card it is gone only where the card is)
      const lost = (i: number): boolean => (g.joined[l][i] ? g.before[l][i] <= 0 || far(((i % w) + 0.5) * cellPx, (Math.floor(i / w) + 0.5) * cellPx) <= lipAt(((i % w) + 0.5) * cellPx, (Math.floor(i / w) + 0.5) * cellPx) : sim.f[l][i] <= 0);
      const gone = cells.filter(lost).length / cells.length;
      if (gone > 0.92) {
        out.layers.push({ id: layer.id, remove: true });
        continue;
      }
    }
    // a pin or a button holds on to paper: with none left under it, it drops off (it never hangs over a hole)
    if (layer.kind === 'craft' && cells && l !== undefined && incombustible(sim.mat[l][cells[0]])) {
      // (looked for round about it: its own head shields the dot of paper right under it)
      let cx = 0, cy = 0, r = 0;
      for (const c of cells) (cx += c % w), (cy += Math.floor(c / w));
      (cx /= cells.length), (cy /= cells.length);
      for (const c of cells) r = Math.max(r, Math.hypot((c % w) - cx, Math.floor(c / w) - cy));
      let held = 0, was = 0;
      for (let a = 0; a < 16; a++) {
        const x = Math.round(cx + Math.cos((a * Math.PI) / 8) * (r + 3)), y = Math.round(cy + Math.sin((a * Math.PI) / 8) * (r + 3));
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const paper = (k: number): boolean => k !== l && !!sim.mat[k][y * w + x] && !incombustible(sim.mat[k][y * w + x]);
        if (sim.mat.some((_, k) => paper(k))) was++;
        if (sim.mat.some((_, k) => paper(k) && sim.f[k][y * w + x] >= HOLE_F)) held++;
      }
      if (was && held < 0.35 * was) {
        out.layers.push({ id: layer.id, remove: true });
        continue;
      }
    }
    if (layer.kind === 'tape') {
      if (!cells) continue;
      let heat = 0;
      for (const i of cells) heat += Math.min(1, Math.max(0, (sim.Tmax[i] - 0.2) * 2));
      heat /= cells.length;
      if (heat > 0.04) {
        out.layers.push({ id: layer.id, tape: { lengthMm: layer.lengthMm * (1 - 0.45 * heat), widthMm: layer.widthMm * (1 - 0.15 * heat), color: darker(layer.color, Math.min(0.8, heat * 0.9)) } });
      }
      continue;
    }
    const m = shapes.matrix(layer, undefined);
    if (layer.kind === 'glue') {
      let changed = false;
      const strokes: { points: [number, number][]; widthMm: number }[] = [];
      for (const s of layer.strokes) {
        let melt = 0;
        const at = s.points.map((p) => cellAt(...mat3Apply(m, p[0], p[1])));
        for (const i of at) if (i >= 0) melt = Math.max(melt, sim.melt[i]);
        // half the bead: where the paper is gone that far round, the glue went with it
        const r = s.widthMm * 0.45 * k;
        const lost = ([x, y]: readonly number[]): boolean => {
          // hot glue is tough: it stays, browned and bubbled
          if (layer.glue === 'hot-glue') return false;
          const [cx, cy] = mat3Apply(m, x, y);
          return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dy]) => {
            const i = cellAt(cx + dx, cy + dy);
            return i >= 0 && sim.f[0][i] <= 0 && topAt(i) === 0;
          });
        };
        let run: [number, number][] = [];
        const flush = (): void => {
          if (!run.length) return;
          // it sags: the bead runs out a little flatter and wider, down the card
          strokes.push({ points: run.map((p) => [p[0], p[1] + melt * 0.8 * k]), widthMm: s.widthMm * (1 + 0.25 * melt) });
          run = [];
        };
        s.points.forEach((p) => {
          if (lost(p)) {
            changed = true;
            flush();
          } else run.push([p[0], p[1]]);
        });
        flush();
        if (melt > 0.15) changed = true;
      }
      if (changed) out.layers.push(strokes.length ? { id: layer.id, strokes } : { id: layer.id, remove: true });
      continue;
    }
    // paper, handwriting, craft box: a map in the layer's own coordinates
    const built = shapes.built(layer);
    if (!built) continue;
    const full = shapes.matrix(layer, built);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const boxes = built.craft ? [{ x: built.craft.x0, y: built.craft.y0, width: built.craft.w, height: built.craft.h }] : built.pieces;
    for (const p of boxes) {
      x0 = Math.min(x0, p.x / built.buildScale);
      y0 = Math.min(y0, p.y / built.buildScale);
      x1 = Math.max(x1, (p.x + p.width) / built.buildScale);
      y1 = Math.max(y1, (p.y + p.height) / built.buildScale);
    }
    if (!(x1 > x0) || !full) continue;
    // canvas px per local unit
    const s = Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])) || 1;
    const cell = cellPx / s / FINER;
    let joins = false;
    const read = (x: number, y: number): readonly [number, number, number] => {
      const [cx, cy] = mat3Apply(m, x, y);
      if (cellAt(cx, cy) < 0) return UNTOUCHED;
      // beyond the paper's own outline lies what was smeared out round it (glue): that goes where what it lies on goes
      // (holes pricked in the card go where the card goes)
      const v = seen(cx, cy, l ?? 0, (i) => {
        let k = layer.kind === 'craft' && layer.craft === 'pins' ? 0 : (l ?? topAt(i));
        while (k > 0 && !sim.mat[k][i]) k--;
        return k;
      });
      const c = cellAt(cx, cy);
      if (v === UNTOUCHED || l === undefined || !g.joined[l][c]) return v;
      joins = true;
      const d = far(cx, cy), lip = lipAt(cx, cy);
      return [joinedScorch(cardBrown(cx, cy), v[0], d - lip), joinedGone(d, lip), v[2]];
    };
    const burn = mapOf(layer.burn, x0, y0, cell, Math.min(2000, Math.ceil((x1 - x0) / cell)), Math.min(2000, Math.ceil((y1 - y0) / cell)), read, toMm2);
    if (burn) out.layers.push({ id: layer.id, burn: joins || layer.burn?.met || project.burnedAs ? { ...burn, met: BURN_MET } : burn });
  }

  // (the same mark on the card's own: its holes get ash and cracks, build/burnPiece.ts)
  if (project.burnedAs && out.card) out.card = { ...out.card, met: BURN_MET };

  if (project.opening && out.card) {
    // (the other face of the same leaf: the back of a top fold and the inside bottom left for right, model/pages.ts)
    const page = OTHER_FACE[openPage(project)], axis = otherFaceAxis(project.opening.fold, openPage(project));
    const mirrored = mirrorBurn(out.card, axis === 'x' ? project.canvas.widthPx : project.canvas.heightPx, axis);
    const was = pageContent(project, page).burn;
    const a = decodeBurn(mirrored);
    out.back = {
      page,
      burn: was
        ? (mapOf(was, a.x0, a.y0, a.cell, a.w, a.h, (x, y) => [sampleBurn(a, a.scorch, x, y), sampleBurn(a, a.gone, x, y), sampleBurn(a, a.melt, x, y)]) ?? was)
        : mirrored,
    };
  }
  return out;
}

/** Writes a result into a draft of the project (one undo step: the caller's updateProject). */
export function writeBurn(d: Project, r: BurnResult): void {
  if (r.card) d.burn = r.card;
  if (r.back && d.opening) {
    const content = pageContent(d, r.back.page);
    d.opening.parked[r.back.page] = { ...content, burn: r.back.burn };
  }
  const by = new Map(r.layers.map((c) => [c.id, c]));
  d.layers = d.layers.filter((l) => !by.get(l.id)?.remove);
  for (const l of d.layers) {
    const c = by.get(l.id);
    if (!c) continue;
    if (c.burn) l.burn = c.burn;
    if (c.tape && l.kind === 'tape') Object.assign(l, c.tape);
    if (c.strokes && l.kind === 'glue') l.strokes = c.strokes;
  }
}

export const changesAnything = (r: BurnResult): boolean => !!r.card || r.layers.length > 0;
