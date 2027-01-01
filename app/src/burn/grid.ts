/**
 * The user's own card laid out on the fire's grid: what lies where, stacked how high, of which paper; and the card with
 * the fire's marks written on it. What the marks are is worked out in burn/result.ts. No DOM.
 */
import { decodeBurn, sampleBurn } from '../model/burn';
import { isBehind } from '../model/candle';
import { groupIndex } from '../model/groups';
import { openPage, OTHER_FACE, otherFaceAxis, pageContent, type PageId } from '../model/pages';
import { getPaperType } from '../model/papers';
import { pxPerMm } from '../model/units';
import { mat3Apply, mat3Invert, mat3Mul, mat3Translate, type Mat3 } from '../render/glkit';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { tapeThicknessMm } from '../render/edgeFibres';
import { burnsAsPaper, HANGS, TAPE_PAD_MM } from './tape';
import { pointInRing } from '../geometry/polygon';
import { signedDistance } from '../build/rasterize';
import { cardOutline } from '../cut/cardOutline';
import { sticksOut } from '../model/cardShapes';
import type { BuiltLayer } from '../build/types';
import type { Layer, PaperType, Project, TapeLayer } from '../model/types';
export { goneAt, scorchAt, type BurnResult } from './result';
import { staysBurnt } from '../craftbox/model';
import { marksSteps, type BurnResult, type MarksAsk, type MarksLayer } from './result';
import { effectiveDefault } from '../state/pieceDefaults';
import { hashSeed } from '../util/random';
import { LEVELS, MAT, Sim, incombustible, type SimParts } from './sim';
import { finish } from '../util/steps';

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
    const made = burnsAsPaper(layer) ? { mat: MAT.paper, rate: rateOf(MAT.paper, tapeThicknessMm(layer.tape)) } : { mat: MAT.tape, rate: 1 };
    scan(ring.map((p) => p[0]), ring.map((p) => p[1]), (x, y, i) => {
      if (pointInRing(x, y, ring)) out.set(i, { core: true, ...made });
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

export const buildGrid = (project: Project, shapes: Shapes): CardGrid => finish(gridSteps(project, shapes));

/** The grid in steps. `still`: nothing will burn on it with a flame, so how the paper burns from spot to spot is left out. */
export function* gridSteps(project: Project, shapes: Shapes, still = false): Generator<void, CardGrid> {
  const k = pxPerMm(project.canvas.dpi);
  const wMm = project.canvas.widthPx / k, hMm = project.canvas.heightPx / k;
  const cellMm = Math.max(0.5, Math.sqrt((wMm * hMm) / 90000));
  const cellPx = cellMm * k;
  const w = Math.ceil(wMm / cellMm), h = Math.ceil(hMm / cellMm);
  // (every card is a sheet of its own: the same spot does not burn to the same hole on two cards)
  const sim = new Sim(w, h, cellMm, null);
  yield;
  if (!still) yield* sim.uneven(hashSeed(project.id, 'fire') % 100003);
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
    for (let j = 0; j < h; j++) {
      if (j % 8 === 0) yield;
      for (let i = 0; i < w; i++) {
        const x = (i + 0.5) * cellPx, y = (j + 0.5) * cellPx;
        load(0, j * w + i, sampleBurn(old, old.scorch, x, y), sampleBurn(old, old.gone, x, y), sampleBurn(old, old.melt, x, y));
      }
    }

  const level = new Map<string, number>();
  const foot = new Map<string, number[]>();
  const top = new Uint8Array(w * h);
  const gi = groupIndex(project);
  let out: Set<number> | undefined;
  const joined = sim.f.map(() => new Uint8Array(w * h));
  for (const layer of project.layers) {
    if (!gi.visible(layer)) continue;
    yield;
    const cells = layer.kind === 'tape' || layer.kind === 'image' || layer.kind === 'text' || layer.kind === 'shape' || layer.kind === 'craft' ? footprint(layer, shapes, project, w, h, cellPx) : null;
    if (!cells?.size) continue;
    let under = 0;
    for (const [i, c] of cells) if (c.core && top[i] > under) under = top[i];
    const l = Math.min(LEVELS - 1, under + 1);
    level.set(layer.id, l);
    foot.set(layer.id, [...cells.keys()]);
    // (paper tape over the edge of the card burns with that edge: what is beyond it falls off, burn/tape.ts)
    const strip = layer.kind === 'tape' && burnsAsPaper(layer);
    if (sticksOut(project, layer) && !strip) for (const i of cells.keys()) (out ??= new Set()).add(l * w * h + i);
    yield;
    const burn = layer.burn ? decodeBurn(layer.burn) : null;
    const inv = burn ? mat3Invert(shapes.matrix(layer, undefined)) : null;
    const paper = layer.kind === 'image' || layer.kind === 'text' || layer.kind === 'shape';
    for (const [i, c] of cells) {
      if (paper && c.mat !== MAT.tissue && !incombustible(c.mat) && sim.mat[0][i] && !incombustible(sim.mat[0][i])) joined[l][i] = 1;
      let hangs = false;
      if (strip) {
        // (over a hole that is there already it hangs free)
        const card = !!sim.mat[0][i] && sim.f[0][i] > 0;
        if (card && !incombustible(sim.mat[0][i])) joined[l][i] = 1;
        hangs = !card && !top[i];
      }
      if (c.core) top[i] = Math.max(top[i], l);
      else if (sim.mat[l][i]) continue;
      sim.mat[l][i] = c.mat;
      sim.rate[l][i] = hangs ? c.rate * HANGS : c.rate;
      if (burn && inv) {
        const [x, y] = mat3Apply(inv, ((i % w) + 0.5) * cellPx, (Math.floor(i / w) + 0.5) * cellPx);
        load(l, i, sampleBurn(burn, burn.scorch, x, y), sampleBurn(burn, burn.gone, x, y), sampleBurn(burn, burn.melt, x, y));
      }
    }
  }
  yield;
  return { project, sim, cellMm, cellPx, level, foot, inMm, before: sim.f.map((f) => f.slice()), joined, skill: effectiveDefault(project, 'skill'), seed: hashSeed(project.id, 'meet') % 100003, out };
}

/** What the marks are worked out from (burn/result.ts), in plain numbers: the grid with `sim` as it was when the fire went out. The arrays are not copied. */
export function marksAsk(g: CardGrid, shapes: Shapes, sim: SimParts = g.sim): MarksAsk {
  const { project } = g, { widthPx, heightPx, dpi } = project.canvas, gi = groupIndex(project);
  const layers: MarksLayer[] = [];
  for (const layer of project.layers) {
    if (!gi.visible(layer) || layer.kind === 'glitter') continue;
    const foot = g.foot.get(layer.id), level = g.level.get(layer.id);
    const one: MarksLayer = { id: layer.id, kind: layer.kind === 'tape' || layer.kind === 'glue' || layer.kind === 'craft' ? layer.kind : 'paper', matrix: shapes.matrix(layer, undefined), ...(level !== undefined ? { level } : {}), ...(foot ? { cells: Int32Array.from(foot) } : {}) };
    if (layer.kind === 'tape' && burnsAsPaper(layer)) Object.assign(one, stripOf(project, layer, pxPerMm(dpi)));
    else if (layer.kind === 'tape') one.tape = { lengthMm: layer.lengthMm, widthMm: layer.widthMm, color: layer.color };
    else if (layer.kind === 'glue') Object.assign(one, { hot: layer.glue === 'hot-glue', strokes: layer.strokes.map((s) => ({ points: s.points, widthMm: s.widthMm })) });
    else {
      if (layer.kind === 'craft' && layer.craft === 'pins') one.pins = true;
      if (staysBurnt(layer)) one.stays = true;
      if (layer.burn) one.burn = layer.burn;
      if (isBehind(layer)) one.behind = true;
      one.box = boxOf(layer, shapes);
    }
    layers.push(one);
  }
  const page = project.opening && OTHER_FACE[openPage(project)], was = page && pageContent(project, page).burn;
  return {
    w: g.sim.w, h: g.sim.h, cellMm: g.cellMm, cellPx: g.cellPx, pxPerMm: pxPerMm(dpi), widthPx, heightPx,
    sim: { mat: sim.mat, c: sim.c, f: sim.f, had: sim.had, Tmax: sim.Tmax, melt: sim.melt },
    before: g.before, joined: g.joined, skill: g.skill, seed: g.seed,
    ...(g.inMm ? { inMm: g.inMm } : {}), ...(g.out ? { out: Int32Array.from(g.out) } : {}),
    ...(project.burn ? { burn: project.burn } : {}), marked: !!project.burnedAs, layers,
    ...(page ? { back: { page, axis: otherFaceAxis(project.opening!.fold, openPage(project)), ...(was ? { burn: was } : {}) } } : {}),
  };
}

/** A strip of paper tape: marks like those of a piece, in its own units. */
function stripOf(project: Project, l: TapeLayer, k: number): Pick<MarksLayer, 'kind' | 'box' | 'strip' | 'burn'> {
  const ring = tapeOutline(tapePose(l), l.lengthMm, l.widthMm).map(([x, y]): [number, number] => [x * k, y * k]), pad = TAPE_PAD_MM * k;
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), held = project.layers.some((q) => !!l.holds?.ids.includes(q.id) && sticksOut(project, q));
  return { kind: 'paper', box: [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad], strip: { ring, held }, ...(l.burn ? { burn: l.burn } : {}) };
}

/** The box round what is built of a layer, in its own units; null: nothing. */
function boxOf(layer: Layer, shapes: Shapes): [number, number, number, number] | null {
  const built = shapes.built(layer);
  if (!built || !shapes.matrix(layer, built)) return null;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const boxes = built.craft ? [{ x: built.craft.x0, y: built.craft.y0, width: built.craft.w, height: built.craft.h }] : built.pieces;
  for (const p of boxes) {
    x0 = Math.min(x0, p.x / built.buildScale);
    y0 = Math.min(y0, p.y / built.buildScale);
    x1 = Math.max(x1, (p.x + p.width) / built.buildScale);
    y1 = Math.max(y1, (p.y + p.height) / built.buildScale);
  }
  return x1 > x0 ? [x0, y0, x1, y1] : null;
}

/** What the fire on `g` changes on the card, worked out here and now. */
export const burnResult = (g: CardGrid, shapes: Shapes): BurnResult => finish(marksSteps(marksAsk(g, shapes))).result;

/** How much of the card itself is burnt right through, 0..1. */
export const cardGone = (sim: Sim): number => sim.cardGone();

/** Writes a result into a draft of the project (one undo step: the caller's updateProject). */
export function writeBurn(d: Project, r: BurnResult): void {
  writeOn(d, r);
  if (r.back && d.opening) {
    const content = pageContent(d, r.back.page);
    d.opening.parked[r.back.page] = { ...content, burn: r.back.burn };
  }
}

/** The same on any page of a card that opens. */
export function writeOnPage(d: Project, page: PageId, r: BurnResult): void {
  if (!d.opening || page === openPage(d)) return writeOn(d, r);
  if (!changesAnything(r)) return;
  const content = { ...pageContent(d, page) };
  writeOn(content, r);
  d.opening.parked[page] = content;
}

function writeOn(d: Pick<Project, 'layers' | 'burn'>, r: BurnResult): void {
  if (r.card) d.burn = r.card;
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
