/**
 * The pop-up card for a photo: which paper it is made of, and where each piece goes. What stands, how far from the fold and on which strips
 * is the solver's word (collect.ts, solver.ts), as in the window and on the sheets to build it from. Loaded with the photo of such a card.
 *
 * The card itself is a folded card (raytrace/shape/standing.ts): the back wall is its upper inside page, the floor its lower one. What stands
 * on it is made flat, each piece on its own, and put in its place by raytrace/shape/popup.ts.
 */
import { fixings } from '../mech/tag';
import { createShapeLayer } from '../model/factory';
import { groupIndex } from '../model/groups';
import { OPENING_VERSION, pageContent, type PageContent } from '../model/pages';
import { getPaperType } from '../model/papers';
import type { Layer, Project, RGB } from '../model/types';
import { cardParts, faces, movedLayers, solveCard, stripColors, unitArt } from './collect';
import { STRUT_TAB, stripKey, TAB, type Solution } from './solver';
import type { Unit } from './units';

/** The way a strip of paper goes from fold to fold: up or down the wall, forward to the viewer or back to the wall. */
export type Way = 'up' | 'front' | 'down' | 'back';

/** What stands on the card or holds it. Lengths in mm; `a`: from the fold, along the floor; `x`: from the card's left side. */
export type Riser =
  | { kind: 'piece'; ids: string[]; a: number; x: number; /** Middle of its foot on the flat card (y down). */ foot: [number, number]; w: number; h: number }
  /** A strip that lies in its own scene from left to right with its middle at `mid`. It starts so high over the floor and goes the ways given;
   *  the run with the number `gives` is as long as it has to be for the last one to end on what it is glued to, so far from the fold (`a`) or on the floor. */
  | { kind: 'strip'; ids: string[]; x: number; mid: [number, number]; long: number; from: { a: number; up: number }; ways: Way[]; runs: number[]; gives?: number; to?: { a: number } | 'floor' };

export interface PopupCard {
  /** The card with its fold, its wall and its floor. */
  card: Project;
  /** Cards to build the risers from: one for each piece, one with all the strips; `risers[i]` is cut from `of[i]`. */
  projects: Project[];
  of: number[];
  risers: Riser[];
}

/** The front of a standing piece lies so far before its place, mm. */
const ON_PIECE = 0.5;
const hex = (c: readonly number[]): RGB => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}` as RGB;

export async function popupCard(project: Project): Promise<PopupCard> {
  const parts = await cardParts(project), { units, solution } = solveCard(parts, project.popup?.stand ?? {});
  const standing = units.filter((u) => solution.layers.some((l) => l.piece.id === u.id)), moved = movedLayers(units, solution);
  const { wall, floor } = await faces(parts, new Set(standing.flatMap((u) => u.members)), moved);
  try {
    return assemble(project, parts.view, units, solution, moved, stripColors(wall, solution, new Map(standing.map((u) => [u.id, unitArt(parts, u)]))));
  } finally {
    // (they lie in the graphics card's memory until then)
    for (const b of [wall, floor]) if ('close' in b) b.close();
  }
}

/** `view`: the page the pop-up is made of, as a single card. */
export function assemble(project: Project, view: Project, units: readonly Unit[], s: Solution, moved: ReadonlyMap<string, number>, colors: ReadonlyMap<string, readonly number[]>): PopupCard {
  const ppm = view.canvas.dpi / 25.4, seen = groupIndex(view), layers = view.layers.filter((l) => seen.visible(l));
  const up = new Set(units.filter((u) => s.layers.some((l) => l.piece.id === u.id)).flatMap((u) => u.members)), pins = fixings(layers, up);
  const bare = { ...view };
  delete bare.groups;
  delete bare.peels;
  delete bare.burn;
  delete bare.pokes;
  delete bare.spill;
  delete bare.popup;

  const { color, imageAssetId, imageZoom, imageOffset } = view.background, plain = { color, imageAssetId: null };
  const front: PageContent = project.opening ? pageContent(project, 'front') : { face: plain, layers: [] }, back: PageContent = project.opening ? pageContent(project, 'back') : { face: plain, layers: [] };
  const floor: Layer[] = layers.filter((l) => moved.has(l.id)).map((l) => ({ ...l, transform: { ...l.transform, y: l.transform.y + moved.get(l.id)! * ppm } }));
  const card: Project = {
    ...bare, id: project.id, background: { ...view.background, color, imageAssetId, imageZoom, imageOffset },
    layers: layers.filter((l) => !up.has(l.id) && !pins.has(l.id) && !moved.has(l.id)),
    opening: { v: OPENING_VERSION, fold: 'top', open: 'inside-left', parked: { front, back, 'inside-right': { face: plain, layers: floor } } },
  };

  const projects: Project[] = [], of: number[] = [], risers: Riser[] = [], strips: Layer[] = [];
  // (what is cut from the card's own paper)
  const own = imageAssetId ? view.background.paper.tint ?? getPaperType(view.background.paper.type).baseColor : color;
  const mid: [number, number] = [view.canvas.widthPx / 2 / ppm, view.canvas.heightPx / 2 / ppm];
  const strip = (id: string, long: number, wide: number, c: readonly number[] | undefined, r: Pick<Extract<Riser, { kind: 'strip' }>, 'x' | 'from' | 'ways' | 'runs' | 'gives' | 'to'>): void => {
    // (coloured right through: where it is folded one sees its other side)
    const l = createShapeLayer(view, 'rect', c ? hex(c) : own);
    l.id = `popup ${id}`;
    l.seed = [...id].reduce((h, q) => (Math.imul(h, 31) + q.charCodeAt(0)) >>> 0, 7);
    l.width = long * ppm;
    l.height = wide * ppm;
    l.transform = { ...l.transform, x: mid[0] * ppm, y: mid[1] * ppm, rotation: 0 };
    l.look = { ...l.look, paper: { type: 'construction', tint: null } };
    strips.push(l);
    of.push(-1);
    risers.push({ kind: 'strip', ids: [l.id], mid, long, ...r });
  };
  for (const l of s.layers) {
    const u = units.find((q) => q.id === l.piece.id)!, fixed = pins.size ? fixings(layers, u.members) : pins, own = layers.filter((q) => u.members.includes(q.id) || fixed.has(q.id));
    of.push(projects.push({ ...bare, layers: own }) - 1);
    risers.push({ kind: 'piece', ids: own.map((q) => q.id), a: l.a, x: l.piece.cx, foot: [(u.box.x0 + u.box.x1) / 2, u.box.y1], w: u.box.x1 - u.box.x0, h: u.box.y1 - u.box.y0 });
    const c = colors.get(stripKey(u.id, 0));
    // the foot: folded back under the piece and glued to the floor
    l.tabs.forEach(([a, b], i) => strip(`${u.id} tab ${i}`, TAB + 4, b - a, c, { x: l.piece.cx + (a + b) / 2, from: { a: l.a, up: 4 }, ways: ['down', 'back'], runs: [4, TAB], gives: 0, to: 'floor' }));
    if (l.post) strip(`${u.id} post`, l.post.v1, l.post.x1 - l.post.x0, undefined, { x: l.piece.cx + (l.post.x0 + l.post.x1) / 2, from: { a: l.a, up: l.post.v1 }, ways: ['down'], runs: [l.post.v1] });
    l.struts.forEach((q, i) => strip(`${u.id} strip ${i}`, l.a - q.pBack + 2 * STRUT_TAB, q.x1 - q.x0, colors.get(stripKey(u.id, i)), {
      x: (q.x0 + q.x1) / 2, from: { a: q.pBack + (q.back ? ON_PIECE : 0), up: q.b - STRUT_TAB }, ways: ['up', 'front', 'down'], runs: [STRUT_TAB, l.a - q.pBack, STRUT_TAB], gives: 1, to: { a: l.a },
    }));
  }
  if (strips.length) {
    const at = projects.push({ ...bare, layers: strips }) - 1;
    of.forEach((v, i) => v < 0 && (of[i] = at));
  }
  return { card, projects, of, risers };
}
