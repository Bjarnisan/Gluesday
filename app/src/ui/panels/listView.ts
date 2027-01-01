/**
 * What the Layers list shows, from ONE subscription to the card. The rows ask the store nothing themselves (each of them did: with 150
 * pieces a few hundred questions at every step of a drag); the list hands each row what belongs to it, and what has not changed is the
 * very same object as before, so a row is drawn anew only when something in it looks different.
 *
 * As long as nothing that the list shows has changed (a piece only moves) `listViewOf` gives the very same view back, and nothing of the
 * list is drawn at all. Every part is kept by what it is made from; the last card asked about is remembered.
 */
import { handSkill } from '../../model/tasks';
import { getPaperType } from '../../model/papers';
import { resolveLook } from '../../model/look';
import { TUG_BADGE_RISK, tugRisk } from '../../model/glueCure';
import type { ID, Layer, Project } from '../../model/types';
import { getClosedGroups, useGroupUi, visibleRows, type VisibleRow } from '../../state/groupUi';
import { useStore } from '../../state/store';
import { tapedMap, type TapedMap } from '../../state/tapedMap';
import { isStickable, pieceHold, type Hold, type TapedTo } from './holdState';
import { sameLayerExceptTransform } from './layerOps';

/** What a row says of its piece that the piece alone does not tell. */
export interface RowFacts {
  /** The slip under the name (Loose, Glued, Taped ...). */
  hold: Pick<Hold, 'kind' | 'short' | 'tip'>;
  /** In For keeps: it would probably tear through when lifted (DOC-098). */
  mayTear: boolean;
}

export interface ListView {
  /** The card's layers, bottom to top. The same list as long as only places change (so their places are not to be read from it). */
  layers: Layer[];
  rows: readonly VisibleRow[];
  facts: ReadonlyMap<ID, RowFacts>;
  groups: Project['groups'];
  dpi: number;
}

/** What was done to a piece: its picture in the row is made from the piece as it is built, which tells it itself (LayerThumb.tsx). */
const UNSEEN = { burn: undefined, spill: undefined, pokes: undefined, pinches: undefined };
/**
 * What a row shows of a layer: everything but its position (tape thumbs show their angle, stretched pieces their stretch) and how it is cut
 * and glued (the thumb shows the paper; what holds it is among the facts), nor what fire, paint or a needle did to it.
 */
export function sameForRow(a: Layer, b: Layer): boolean {
  if (a === b) return true;
  const look = a.look.paper === b.look.paper ? a.look : b.look;
  if (!sameLayerExceptTransform({ ...a, ...UNSEEN } as Layer, { ...b, look, ...UNSEEN } as Layer)) return false;
  return (a.kind !== 'tape' || a.transform.rotation === b.transform.rotation) && a.transform.aspect === b.transform.aspect;
}

/** How likely a glued piece tears through when lifted, in For keeps (0 otherwise). */
function tugOf(project: Project, l: Layer): number {
  if (project.editMode !== 'keeps' || (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape')) return 0;
  const look = resolveLook(project, l);
  const skill = handSkill(look, 'tidiness'); // (a ladder value; the tidiness level where the card gives one)
  return tugRisk(getPaperType(look.paper.type), look.glue.type, skill);
}

/** All of the card (its layers apart) that the facts are made from: these fields are what a look is resolved from (model/look.ts). */
const FROM = ['styleId', 'pieceDefaults', 'editMode', 'sheets', 'burnedAs', 'foldedAs', 'easedAs', 'printedAs', 'tracedAs', 'measuredAs'] as const;
type From = Pick<Project, (typeof FROM)[number]>;

let factsKept: { from: From; layers: readonly Layer[]; taped: TapedMap; map: ReadonlyMap<ID, RowFacts> } | null = null;

function factsOf(project: Project): ReadonlyMap<ID, RowFacts> {
  const was = factsKept, taped = tapedMap(project), { layers } = project;
  const same = !!was && FROM.every((k) => was.from[k] === project[k]);
  if (was && same && was.layers === layers && was.taped === taped) return was.map;
  const { styleId, pieceDefaults, editMode } = project;
  const heldBy = (map: TapedMap, l: Layer): TapedTo => (isStickable(l) ? (map.get(l.id) ?? null) : null);
  const before = same ? new Map(was.layers.map((l) => [l.id, l] as const)) : null;
  const map = new Map<ID, RowFacts>();
  let changed = !was || was.map.size !== layers.length;
  for (const l of layers) {
    const old = was?.map.get(l.id), b = before?.get(l.id), tape = heldBy(taped, l);
    let f = old;
    if (!old || !b || !sameLayerExceptTransform(b, l) || heldBy(was!.taped, b) !== tape) {
      const { kind, short, tip } = pieceHold({ styleId, pieceDefaults, editMode, tapedTo: tape }, l), mayTear = tugOf(project, l) > TUG_BADGE_RISK;
      if (!old || old.hold.kind !== kind || old.hold.short !== short || old.hold.tip !== tip || old.mayTear !== mayTear) f = { hold: { kind, short, tip }, mayTear };
    }
    if (f !== old) changed = true;
    map.set(l.id, f!);
  }
  const { sheets, burnedAs, foldedAs, easedAs, printedAs, tracedAs, measuredAs } = project;
  factsKept = { from: { styleId, pieceDefaults, editMode, sheets, burnedAs, foldedAs, easedAs, printedAs, tracedAs, measuredAs }, layers, taped, map: changed ? map : was!.map };
  return factsKept.map;
}

let view: ListView | null = null;

/** The list's view of a card. Do not mutate the result. */
export function listViewOf(project: Project): ListView {
  const v = view, now = project.layers;
  const layers = v && (v.layers === now || (v.layers.length === now.length && v.layers.every((l, i) => sameForRow(l, now[i])))) ? v.layers : now;
  const rows = visibleRows(project, getClosedGroups(project)), facts = factsOf(project), { groups } = project, { dpi } = project.canvas;
  if (v && v.layers === layers && v.rows === rows && v.facts === facts && v.groups === groups && v.dpi === dpi) return v;
  return (view = { layers, rows, facts, groups, dpi });
}

/** The list's view of the card on screen. */
export function useListView(): ListView {
  useGroupUi((s) => s.rev); // (a group opened or closed: that is not in the card)
  return useStore((s) => listViewOf(s.project));
}
