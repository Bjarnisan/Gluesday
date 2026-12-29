/**
 * What people do with the shape of the card and with pieces over its edge (CUT-190, CUT-192, CUT-193). Each function is one undo step.
 * The interface calls these and nothing else: the Style tab, the New card window, the piece's properties and the right-click menu.
 */
import { FLAT_FOOT } from '../../model/newMarks';
import type { Draft } from 'immer';
import { cardOutline } from '../../cut/cardOutline';
import { engine } from '../../engine/Engine';
import { bounds, pointInRing, signedArea, type Ring } from '../../geometry/polygon';
import { CARD_SHAPE_NAMES, CARD_SHAPE_VERSION, FOOTED, STAMP_HOLE_USUAL, canStickOut, ownShape, sticksOut, type CardShape, type CardShapeKind, type OverEdge } from '../../model/cardShapes';
import { groupIndex } from '../../model/groups';
import { getStyle } from '../../model/styles';
import type { ID, Layer, Project, Vec2 } from '../../model/types';

import { useStore } from '../../state/store';
import { useToolPrefs } from '../panels/toolPrefs';
import { notShown } from './words';

export type ShapeChoice = CardShapeKind | 'rect';

const st = () => useStore.getState();
/** What was done; or, where this view cannot show it yet, that. */
const said = (done: string): void => st().setUi({ status: notShown(st().project) ?? done });

/** Puts the shape on a card (a draft, or a card that is not in the store yet). A card trimmed by machine is cut out by hand from now on. */
export function putShape(p: Project | Draft<Project>, shape: CardShape | null): void {
  const b = p.background as Project['background'];
  if (!shape) {
    delete b.shape;
    // (and trimmed by machine again, where the style has it so)
    if (b.edge === 'scissors' && (getStyle(p.styleId).background.edge ?? 'clean') === 'clean') b.edge = 'clean';
    return;
  }
  b.shape = shape;
  if (b.edge === 'clean') b.edge = 'scissors';
}

export const shapeOf = (kind: Exclude<ShapeChoice, 'own'>): CardShape | null => (kind === 'rect' ? null : { v: CARD_SHAPE_VERSION, kind, ...(kind === 'stamp' ? { hole: STAMP_HOLE_USUAL } : {}), ...(FOOTED.includes(kind) ? { foot: FLAT_FOOT } : {}) });

/** The flat foot of a folded card with a round or pointed bottom, on or off. */
export function setFlatFoot(on: boolean): void {
  st().updateProject((d) => {
    const s = d.background.shape;
    if (!s) return;
    if (on) s.foot = 1;
    else delete s.foot;
  }, { label: 'Flat foot' });
}

/** The holes of the stamp edge, larger or smaller (one drag of the slider is one undo step). */
export function setStampHole(hole: number): void {
  st().updateProject((d) => {
    const s = d.background.shape;
    if (s?.kind === 'stamp') s.hole = hole;
  }, { label: 'Hole size', coalesce: 'stamp-hole' });
}

export function setCardShape(kind: Exclude<ShapeChoice, 'own'>): void {
  if ((st().project.background.shape?.kind ?? 'rect') === kind) return;
  st().updateProject((d) => putShape(d, shapeOf(kind)), { label: 'Card shape' });
  said(kind === 'rect' ? 'The card is a rectangle again.' : `The card is cut out: ${CARD_SHAPE_NAMES[kind].toLowerCase()}. Ctrl+Z takes it back.`);
}

/** (empty before the first picture is drawn) */
const outlinesOf = (id: ID): Vec2[][] => (engine.outlines?.(id) as Vec2[][] | undefined) ?? [];

/** The largest outline of a piece, card px; null when it has none (writing, tape, glue, or not cut yet). */
export function outlineOf(l: Layer): Ring | null {
  if (l.kind !== 'image' && l.kind !== 'shape') return null;
  const rings = outlinesOf(l.id).filter((r) => r.length > 2);
  return rings.reduce<Ring | null>((m, r) => (!m || Math.abs(signedArea(r)) > Math.abs(signedArea(m)) ? r : m), null);
}

/** The card takes the shape of a piece on it, as large as fits. */
export function shapeFromPiece(id: ID): boolean {
  const l = st().project.layers.find((x) => x.id === id), ring = l && outlineOf(l), shape = ring && ownShape(ring);
  if (!l || !shape) {
    st().setUi({ status: 'That piece has no outline to take.' });
    return false;
  }
  st().updateProject((d) => putShape(d, shape), { label: 'Card shape' });
  said(`The card has the shape of “${l.name}” now. Ctrl+Z takes it back.`);
  return true;
}

/** Brings the shapes into view: Style tab, "The card". */
export function showCardShape(): void {
  st().setUi({ rightTab: 'style' });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const grid = document.querySelector<HTMLElement>('.sp .cs-grid');
    grid?.scrollIntoView({ block: 'center' });
    grid?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }));
}

export const DRAW_HINT = 'Draw the outline of your card on it, in one go. Escape stops.';

/** The scissors in hand, and the next loop drawn on the card is its shape. */
export function drawCardShape(): void {
  const prefs = useToolPrefs.getState();
  const before = prefs.lassoCut === 'card' ? 'paper' : prefs.lassoCut;
  prefs.set({ lassoCut: 'card' });
  st().setUi({ tool: 'lasso', status: DRAW_HINT });
  // (another tool, or the loop is drawn: the scissors cut paper again)
  const off = useStore.subscribe((s) => {
    if (s.ui.tool === 'lasso') return;
    off();
    if (useToolPrefs.getState().lassoCut === 'card') useToolPrefs.getState().set({ lassoCut: before });
  });
}

/** The loop just drawn (card px). False: too small to be a card. */
export function shapeFromLoop(loop: readonly Vec2[]): boolean {
  const { widthPx: w, heightPx: h } = st().project.canvas;
  const b = bounds([loop as Ring]);
  const seen = (Math.min(w, b.maxX) - Math.max(0, b.minX)) * (Math.min(h, b.maxY) - Math.max(0, b.minY));
  const shape = b.maxX > 0 && b.maxY > 0 && b.minX < w && b.minY < h && seen > 0.08 * w * h ? ownShape(loop, { w, h }) : null;
  if (!shape) {
    st().setUi({ status: 'That is too small for a card. Draw a bigger loop.' });
    return false;
  }
  st().updateProject((d) => putShape(d, shape), { label: 'Card shape' });
  st().setUi({ tool: 'select' });
  said('The card is cut out along your line. Ctrl+Z takes it back.');
  return true;
}

/** Whole card: what sticks out over its edge is cut off, or stays. Pieces that were set by hand keep that. */
export function setOverEdge(v: OverEdge): void {
  st().updateProject(
    (d) => {
      d.background.overEdge = v; // ('cut' too: the person has chosen, and "Update card" leaves it)
      for (const l of d.layers) if (l.overEdge === v) delete l.overEdge;
    },
    { label: 'Pieces over the edge' },
  );
}

/** Single pieces. As the card has it = nothing of its own. */
export function setPieceOverEdge(ids: readonly ID[], v: OverEdge): void {
  const mine = new Set(ids);
  st().updateProject(
    (d) => {
      for (const l of d.layers)
        if (mine.has(l.id) && canStickOut(l)) {
          if ((d.background.overEdge ?? 'cut') === v) delete l.overEdge;
          else l.overEdge = v;
        }
    },
    { label: 'Pieces over the edge' },
  );
}

const crossing = new WeakMap<Layer, { bg: unknown; built: unknown; yes: boolean }>();
/** Does this piece reach over the card's edge? */
export function crossesEdge(p: Project, l: Layer): boolean {
  if (!canStickOut(l) || l.behind) return false;
  const built = engine.builder?.latest(l.id), had = crossing.get(l);
  if (had && had.bg === p.background && had.built === built) return had.yes;
  const { widthPx: W, heightPx: H, dpi } = p.canvas, slack = (0.5 * dpi) / 25.4;
  const card = p.background?.shape ? cardOutline(p) : null;
  let yes = false;
  for (const ring of outlinesOf(l.id)) {
    const step = Math.max(1, Math.floor(ring.length / 60));
    for (let i = 0; i < ring.length && !yes; i += step) {
      const [x, y] = ring[i];
      yes = x < -slack || y < -slack || x > W + slack || y > H + slack || (!!card && !pointInRing(x, y, card.rings[0]));
    }
  }
  crossing.set(l, { bg: p.background, built, yes });
  return yes;
}

/** A piece was just put down across the edge and is cut off there: how it could stick out instead. */
export function tellAtEdge(): void {
  const { project, selection } = st(), mine = new Set(selection);
  const over = project.layers.filter((l) => mine.has(l.id) && !sticksOut(project, l) && crossesEdge(project, l));
  if (over.length) st().setUi({ status: `Trimmed at the card’s edge. Right-click ${over.length === 1 ? 'the piece to let it' : 'the pieces to let them'} stick out.` });
}

export function anyCrosses(p: Project): boolean {
  const shown = groupIndex(p);
  return p.layers.some((l) => shown.visible(l) && (sticksOut(p, l) || crossesEdge(p, l)));
}
