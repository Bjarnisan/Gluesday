/**
 * What a strip of tape holds. Tape holds every piece it really covers (cut outlines, not boxes; a tiny graze does not
 * count), from when it is laid until it is lifted, moved or deleted. The answer is worked out once, when the strip is laid
 * or moved (state/tapeRule.ts), and kept on the strip, so a piece that is later slid under it is not caught.
 *
 * Only the topmost paper under the tape is touched by it, and only what lies below the strip in the stack. Tape that also
 * reaches the bare card (or a sheet that covers the whole card) holds its pieces TO the card: they do not slide. Tape
 * that lies on pieces only ties them together: they move as one.
 *
 * Pure: no store, no engine (the outlines come through model/peelMarks pieceFootprint). Lengths in card mm.
 */
import { layerScaleXY } from '../engine/layerGeometry';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { groupIndex } from './groups';
import { mayReach, pieceFootprint } from './peelMarks';
import type { ID, Layer, Project, TapeHolds, TapeLayer, Vec2 } from './types';

const MM_PER_IN = 25.4;
/** The tape must reach this far in (mm) for a spot to count: a strip that only runs along an edge holds nothing. */
export const HOLD_DEPTH_MM = 1;
/** Counted area (mm²) that holds. A piece smaller than twice this is held when half of it is covered. */
export const HOLD_AREA_MM2 = 8;
const STEP_MM = 0.6;

type Ring = Vec2[];
interface Box { x0: number; y0: number; x1: number; y1: number }

const boxOf = (rings: readonly Ring[]): Box => {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < b.x0) b.x0 = x;
      if (y < b.y0) b.y0 = y;
      if (x > b.x1) b.x1 = x;
      if (y > b.y1) b.y1 = y;
    }
  return b;
};

/** Even-odd over all rings (holes stay holes). */
function inside(rings: readonly Ring[], x: number, y: number): boolean {
  let hit = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit;
  return hit;
}

/** The spot and four spots HOLD_DEPTH_MM around it. */
const deepIn = (rings: readonly Ring[], x: number, y: number): boolean =>
  inside(rings, x, y) && inside(rings, x - HOLD_DEPTH_MM, y) && inside(rings, x + HOLD_DEPTH_MM, y) && inside(rings, x, y - HOLD_DEPTH_MM) && inside(rings, x, y + HOLD_DEPTH_MM);

/** Points of a piece's own axes (mm from its centre) on the card. */
function place(points: readonly (readonly [number, number])[], x: number, y: number, rotation: number): Ring {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return points.map(([u, v]): Vec2 => [x + u * c - v * s, y + u * s + v * c]);
}

/** The strip as it lies (turned and pinched by the hand that laid it), card mm. */
export function tapeRingMm(l: TapeLayer, dpi: number): Ring {
  const t = l.transform, k = MM_PER_IN / Math.max(1, dpi);
  const [sx, sy] = layerScaleXY(t);
  const local = tapeOutline(tapePose(l), l.lengthMm, l.widthMm).map(([u, v]): [number, number] => [u * sx * (t.flipX ? -1 : 1), v * sy]);
  return place(local, t.x * k, t.y * k, t.rotation);
}

/** The cut outline of a piece on the card (its box while it has not been built), or null for anything but a cut piece. */
export function pieceRingsMm(l: Layer, dpi: number): Ring[] | null {
  const f = pieceFootprint(l, dpi);
  if (!f) return null;
  const hw = f.w / 2, hh = f.h / 2;
  const local = f.outline ?? [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as Ring];
  return local.map((r) => place(r, f.x, f.y, f.rotation));
}

/** A sheet as big as the card is the card to a strip of tape (painted or mounted background). */
const isBackdrop = (b: Box, w: number, h: number): boolean => b.x1 - b.x0 >= 0.8 * w && b.y1 - b.y0 >= 0.6 * h;

/** The outlines of a card's pieces, for several strips measured on it one after the other: working them out takes longer than the measuring. */
export type Outlines = Map<Layer, { rings: Ring[]; box: Box } | null>;

/** What `tape`, lying where it is now in `project`, holds. */
export function measureHolds(project: Project, tape: TapeLayer, outlines: Outlines = new Map()): TapeHolds {
  const { widthPx, heightPx, dpi } = project.canvas;
  const W = (widthPx * MM_PER_IN) / dpi, H = (heightPx * MM_PER_IN) / dpi;
  const ring = tapeRingMm(tape, dpi);
  const tb = boxOf([ring]);
  const gi = groupIndex(project);
  const found = project.layers.findIndex((l) => l.id === tape.id);
  const at = found < 0 ? project.layers.length : found;
  // the pieces under the strip that reach into its box, the topmost first
  const under: { id: ID; rings: Ring[]; box: Box; backdrop: boolean; area: number }[] = [];
  for (let i = at - 1; i >= 0; i--) {
    const l = project.layers[i];
    if ((l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape') || (l.kind === 'text' && l.written) || !gi.visible(l)) continue;
    let o = outlines.get(l);
    if (o === undefined) {
      if (!mayReach(l, dpi, tb)) continue;
      const rings = pieceRingsMm(l, dpi);
      outlines.set(l, (o = rings && { rings, box: boxOf(rings) }));
    }
    if (!o) continue;
    const { rings, box } = o;
    if (box.x1 < tb.x0 || box.x0 > tb.x1 || box.y1 < tb.y0 || box.y0 > tb.y1) continue;
    under.push({ id: l.id, rings, box, backdrop: isBackdrop(box, W, H), area: 0 });
  }
  let card = 0;
  const cardRing: Ring[] = [[[0, 0], [W, 0], [W, H], [0, H]]];
  for (let y = tb.y0 + STEP_MM / 2; y < tb.y1; y += STEP_MM)
    for (let x = tb.x0 + STEP_MM / 2; x < tb.x1; x += STEP_MM) {
      if (!deepIn([ring], x, y)) continue;
      const top = under.find((p) => x >= p.box.x0 && x <= p.box.x1 && y >= p.box.y0 && y <= p.box.y1 && inside(p.rings, x, y));
      if (!top) {
        if (deepIn(cardRing, x, y)) card += STEP_MM * STEP_MM;
      } else if (deepIn(top.rings, x, y)) top.area += STEP_MM * STEP_MM;
    }
  // a small piece (a dot, a star's tip of a thing) cannot offer HOLD_AREA_MM2 and is held when half of it is under the tape
  const enough = (p: (typeof under)[number]): boolean => {
    if (p.area >= HOLD_AREA_MM2) return true;
    const w = p.box.x1 - p.box.x0, h = p.box.y1 - p.box.y0;
    const offers = Math.max(0, w - 2 * HOLD_DEPTH_MM) * Math.max(0, h - 2 * HOLD_DEPTH_MM);
    return offers > 0 && offers < 2 * HOLD_AREA_MM2 && p.area >= offers / 2;
  };
  const held = under.filter(enough);
  return { v: 1, ids: held.filter((p) => !p.backdrop).map((p) => p.id).reverse(), card: card >= HOLD_AREA_MM2 || held.some((p) => p.backdrop) };
}

// (measured against the layers, the groups (what is hidden) and the canvas (its size and dpi), so a change of any is measured anew)
const measured = new WeakMap<readonly Layer[], { groups: Cards['groups']; canvas: Cards['canvas']; holds: Map<ID, TapeHolds> }>();

/**
 * What a strip holds: as written on it, or, for a strip that reached the card some other way (a quick card, a card file
 * made by hand), what it covers now.
 */
export function holdsOf(project: Cards & Partial<Project>, tape: TapeLayer): TapeHolds {
  if (tape.holds) return tape.holds;
  if (!project.canvas) return { v: 1, ids: [], card: false };
  let m = measured.get(project.layers);
  if (!m || m.groups !== project.groups || m.canvas !== project.canvas) measured.set(project.layers, (m = { groups: project.groups, canvas: project.canvas, holds: new Map() }));
  let h = m.holds.get(tape.id);
  if (!h) m.holds.set(tape.id, (h = measureHolds(project as Project, tape)));
  return h;
}

/** Pieces and the strips that hold them, joined: they can only move together. */
export interface Taped {
  tapes: TapeLayer[];
  pieces: Layer[];
  /** The strips that reach the card: while one of them stays, nothing here slides. */
  anchors: TapeLayer[];
}

type Cards = Pick<Project, 'layers' | 'groups'> & Partial<Pick<Project, 'canvas'>>;

const kept = new WeakMap<readonly Layer[], { groups: Cards['groups']; canvas: Cards['canvas']; sets: Taped[] }>();

/**
 * Every taped set of the card. A hidden strip holds nothing; ids of pieces that are gone are ignored. The answer is kept
 * for the card as it is (its layers, groups and canvas: all it is worked out from): every layer row and the status line
 * ask at every change of the view, and on a card of 150 layers working it out anew each time cost 10 ms a picture.
 */
export function tapedSets(project: Cards): Taped[] {
  const k = kept.get(project.layers);
  if (k && k.groups === project.groups && k.canvas === project.canvas) return k.sets;
  const sets = workOut(project);
  kept.set(project.layers, { groups: project.groups, canvas: project.canvas, sets });
  return sets;
}

function workOut(project: Cards): Taped[] {
  const strips = project.layers.filter((l): l is TapeLayer => l.kind === 'tape');
  if (!strips.length) return [];
  const gi = groupIndex(project as Project);
  const byId = new Map(project.layers.map((l) => [l.id, l] as const));
  let sets: { tapes: TapeLayer[]; ids: Set<ID> }[] = [];
  const onCard = new Set<ID>();
  for (const t of strips) {
    if (!gi.visible(t)) continue;
    const holds = holdsOf(project, t);
    if (holds.card) onCard.add(t.id);
    const ids = new Set(holds.ids.filter((id) => byId.has(id)));
    if (!ids.size) continue;
    const tapes = [t];
    sets = sets.filter((s) => {
      if (![...s.ids].some((id) => ids.has(id))) return true;
      s.ids.forEach((id) => ids.add(id));
      tapes.push(...s.tapes);
      return false;
    });
    sets.push({ tapes, ids });
  }
  return sets.map((s) => ({ tapes: s.tapes, anchors: s.tapes.filter((t) => onCard.has(t.id)), pieces: project.layers.filter((l) => s.ids.has(l.id)) }));
}

/** The taped set a piece belongs to. */
/** (asked for every row of the Layers list on every change of the card: one lookup, not a walk through every set) */
const setById = new WeakMap<Taped[], Map<ID, Taped>>();
export const tapedSetOf = (project: Cards, id: ID): Taped | undefined => {
  const sets = tapedSets(project);
  let m = setById.get(sets);
  if (!m) {
    m = new Map();
    for (const s of sets) for (const p of s.pieces) if (!m.has(p.id)) m.set(p.id, s);
    setById.set(sets, m);
  }
  return m.get(id);
};
