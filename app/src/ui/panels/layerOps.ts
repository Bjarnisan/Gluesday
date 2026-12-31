/**
 * Layer operations used by the layer list, the properties panel, keyboard shortcuts and the
 * viewport. Everything goes through the store (undoable). OWNER: panels/viewport agent.
 */
import { placeByHand } from '../../state/placeByHand';
import type { Draft } from 'immer';
import { continueLastStep, useStore } from '../../state/store';
import { exactCopy, imperfectCopy } from '../../state/recutRules';
import { pairsOn } from '../../glitter/spots/record';
import { deletePicked, duplicatePicked, lockedStayedMessage, moveRelative, restackWithinParent } from '../../state/groupOps';
import { groupIndex } from '../../model/groups';
import { transformPlan } from '../viewport/groupCanvas';
import type { CutParams, GlueParams, ID, Layer, LookOverrides, PaperParams, PieceLook, Project } from '../../model/types';
import { newId, randomSeed } from '../../util/random';
import { mmToPx } from '../../model/units';
import { createTextLayer, fitLetteringSize } from '../../model/factory';
import { newWrap } from '../../model/textWrap';
import { getStyle } from '../../model/styles';
import { resolveLook } from '../../model/look';
import { withDefaults } from '../../fonts/common';
import { getFont } from '../../fonts/registry';
import { quickHandFollows } from '../../quick/hand';
import { requestTextFocus, useToolPrefs } from './toolPrefs';
import { PAPER } from '../../model/paperColours';

type Section = keyof LookOverrides;
type SectionParams = { cut: CutParams; paper: PaperParams; glue: GlueParams };

const st = () => useStore.getState();

export function layerById(p: Project, id: ID): Layer | undefined {
  return p.layers.find((l) => l.id === id);
}

/** Selected layers in bottom -> top order. */
export function selectedInOrder(): Layer[] {
  const { project, selection } = st();
  return project.layers.filter((l) => selection.includes(l.id));
}

/** The angle each copy's chain started from (CUT-106): a copy of a copy is anchored to the first original, so it never drifts. */
const chainRoot = new Map<ID, number>();

export type CopyMode = 'imperfect' | 'exact';

/** What the Duplicate commands say of themselves (CUT-110). */
export const DUPLICATE_HINT = 'the copy is cut again by hand, so it is not an exact twin';

/** The status line after a copy (CUT-110): says why copies differ. */
export function copyStatus(n: number, exact: boolean): string {
  const pieces = n === 1 ? '1 piece' : `${n} pieces`;
  return exact ? `Copied exactly: ${pieces}, identical to the original` : `Copied by hand: ${pieces}, ${n === 1 ? 'cut again, so not an exact twin' : 'each cut again, so not exact twins'}`;
}

/**
 * A copy of a layer, offset a little. 'imperfect' (the default: Duplicate, Paste, Alt-drag; CUT-104) keeps the design, paper and
 * sheet, but has its own cut seed, a crooked placement by the Placing skill without drift, and a cut scale of its own
 * (state/recutRules imperfectCopy). 'exact' (CUT-109) changes only the id and the offset (exactCopy).
 */
export function cloneLayer(p: Project, l: Layer, offsetMm = 4, mode: CopyMode = 'imperfect'): Layer {
  // (for glue layers the transform is an origin offset, so this moves the strokes too)
  // (a glitter layer keeps the identity transform: its deposit is in absolute card mm; the copy shares the immutable deposit)
  const d = l.kind === 'glitter' ? 0 : mmToPx(offsetMm, p.canvas.dpi);
  const id = newId('l_');
  if (mode === 'exact') {
    const c = exactCopy(l, id, d);
    c.name = /copy( \d+)?$/.test(l.name) ? l.name : `${l.name} copy`;
    return c;
  }
  // (the ladder value of the piece's cutting skill is passed on as the Placing skill; recutRules wants the 0..1 ladder)
  const { skill: ladder } = l.kind === 'glitter' ? { skill: 0.5 } : effectiveLook(p, l).cut;
  const skill = ladder ?? 0.5;
  const anchor = chainRoot.get(l.id) ?? l.transform.rotation;
  const { layer: c } = imperfectCopy(l, { id, copySeed: randomSeed(), offsetPx: d, skill, anchorRotation: anchor });
  // glitter and glue strokes live in card / origin space: a crooked turn would swing them, so they keep the source's turn
  if (c.kind === 'glitter') c.transform = { ...l.transform };
  else if (c.kind === 'glue') c.transform = { ...c.transform, rotation: l.transform.rotation };
  if (c.kind === 'glitter' || c.kind === 'glue') delete c.cutScale;
  else chainRoot.set(c.id, anchor);
  return c;
}

/**
 * Duplicates the selected layers (each copy directly above its original) and selects the copies. Group-aware (state/groupOps):
 * a picked group is copied as a new group, a loose copy of a member joins the member's group. A card without groups gives the
 * same pieces, order, ids and undo step ('Duplicate') as ever. `exact` makes pixel-identical twins (CUT-109: undo step 'Exact copy').
 */
export function duplicateSelection(offsetMm = 4, exact = false): ID[] {
  const { project, selection } = st();
  if (!selection.length) return [];
  // (the cloner clones from the committed, frozen originals: structuredClone can't copy immer drafts)
  const copies = new Map<ID, ID>();
  const clones = duplicatePicked((l) => {
    const c = cloneLayer(project, l, offsetMm, exact ? 'exact' : 'imperfect');
    copies.set(l.id, c.id);
    return c;
  }).clones;
  if (exact && clones.length) continueLastStep('Exact copy', `exact-copy:${clones.join(',')}`);
  if (clones.length) st().setUi({ status: copyStatus(clones.length, exact) });
  // a photo's made glitter comes with its copy
  const pairs = clones.length ? pairsOn(project.layers.filter((l) => copies.has(l.id)), project) : null;
  if (pairs?.size) void import('../../glitter/spots/make').then((m) => m.bringSpots(copies, pairs));
  return clones;
}

/** Duplicate with the exact-copy rule (Ctrl+Shift+D, Shift-click on the Layers panel Duplicate button). */
export const exactDuplicateSelection = (offsetMm = 4): ID[] => duplicateSelection(offsetMm, true);

/**
 * Deletes the selection in one undo step. Group-aware (state/groupOps): a picked group goes with its unlocked pieces, locked
 * pieces stay. A card without groups: the same undo step ('Delete') and the same status lines as ever.
 */
export function deleteSelection(): void {
  deletePicked();
}

/**
 * Moves the selected layers one step up (+1) or down (-1) in the stack, or to the top/bottom. Group-aware: a member moves among
 * the pieces of its own group (state/groupOps `restackWithinParent`), so the group stays in one piece; a card without groups
 * restacks exactly as ever. A move that changes nothing makes no undo step.
 */
export function restackSelection(dir: 1 | -1 | 'top' | 'bottom'): void {
  restackWithinParent(st().selection, dir);
}

/**
 * Moves layer `id` so it sits directly above (`above` = true) or below the node `targetId` (a piece, or a group row: then it
 * lands outside the group). Group-aware: next to a member it joins that member's group (state/groupOps `moveRelative`); a card
 * without groups reorders exactly as ever (one 'Reorder' step, nothing when it is already there).
 */
export function moveLayerRelative(id: ID, targetId: ID, above: boolean): void {
  moveRelative([id], targetId, above ? 'above' : 'below');
}

/** (moved to model/factory.ts so every createTextLayer caller gets a fitting size) */
export { fitLetteringSize };

/** Relative luminance 0..1 of '#rrggbb'. */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/**
 * Colour for a new paper shape / freehand piece: the user's pick from the tool flyout, else the
 * next colour of the style palette (skipping near-whites and the card's own colour).
 */
export function nextPaperColor(): string {
  const pick = useToolPrefs.getState().shapeColor;
  if (pick) return pick;
  const p = st().project;
  const pal = paperColorCycle(p.styleId, p.background.color);
  const n = p.layers.filter((l) => l.kind === 'shape').length;
  return pal[n % Math.max(1, pal.length)] ?? PAPER.red;
}

/** The colours "mix it up" cycles through for new paper pieces: the style palette without near-whites and the card colour. */
export function paperColorCycle(styleId: string, cardColor: string): string[] {
  const card = cardColor.toLowerCase();
  const all = getStyle(styleId).palette;
  const pal = all.filter((c) => luminance(c) < 0.78 && c.toLowerCase() !== card);
  return pal.length ? pal : all;
}

/**
 * Adds new cut-out lettering (sized to fit the card) centred at `at` (canvas px; default: upper
 * third of the card), selects it and asks the text properties to focus their text box.
 */
export function addLettering(at?: [number, number], text?: string): ID {
  const s = st();
  // (sized to fit the card by the factory; without text: two balanced lines of the default title)
  const l = createTextLayer(s.project, text);
  l.transform = { ...l.transform, x: at ? at[0] : s.project.canvas.widthPx / 2, y: at ? at[1] : s.project.canvas.heightPx * 0.3 };
  // (first the hand's slip, then the wrap: newWrap remembers the place, and a slip after it would count as a move)
  placeByHand(l, s.project);
  // (long text typed here breaks into more lines at this letter size; only lettering added from here on does)
  l.wrap = newWrap(s.project, l);
  s.addLayer(l);
  s.setUi({ rightTab: 'layers', tool: 'select', status: 'Type your text in the panel on the right' });
  requestTextFocus();
  return l.id;
}

import { moveCost } from '../../state/moveCost';
import { AGAIN_MS, arrowMoved, arrowPress, tellMoveCost } from '../viewport/moveWords';

let nudgeSeq = 0;
let lastNudgeT = 0;
/**
 * Moves the selected (unlocked) layers by dx/dy canvas px. Rapid nudges merge into one undo step. A piece in a locked group
 * counts as locked; on a card with groups the locked ones that stayed are reported ("2 locked pieces stayed").
 */
export function nudgeSelection(dx: number, dy: number, repeat = false): void {
  const { project, selection } = st();
  const gi = groupIndex(project);
  const stayed = selection.filter((id) => {
    const l = layerById(project, id);
    return l !== undefined && gi.locked(l);
  });
  // (a glitter layer is never nudged: its deposit is in absolute card mm)
  const ids = selection.filter((id) => !stayed.includes(id) && layerById(project, id)?.kind !== 'glitter');
  if (!gi.empty && stayed.length) {
    // the same words as a drag: a locked group does not move at all (“Snowman” is locked — unlock it to move it), else how many stayed
    const plan = transformPlan(project, selection);
    st().setUi({ status: plan.refusal ?? plan.message ?? lockedStayedMessage(stayed.length) });
  }
  if (!ids.length) return;
  // a stuck piece: the first press only says what it will cost, a second one moves it (DOC-095, -098)
  const stuck = moveCost(project, ids);
  const way = arrowPress(project, ids, repeat);
  if (!way) return;
  const now = performance.now();
  if (now - lastNudgeT > (way === 'run' ? AGAIN_MS : 1000)) nudgeSeq++;
  lastNudgeT = now;
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.includes(l.id)) continue;
        l.transform.x += dx;
        l.transform.y += dy;
      }
    },
    { label: 'Nudge', coalesce: `nudge:${nudgeSeq}:${ids.join(',')}` },
  );
  if (way === 'run') {
    arrowMoved();
    tellMoveCost(project.peels, stuck?.cost ?? null);
  }
}

/**
 * The look the builder really uses for a layer: style -> style per kind -> the project's piece defaults -> (lettering: the
 * font's look defaults, see fonts/registry `look`, never over a field the project default sets) -> the layer's own overrides. The panels show this, so
 * e.g. ransom lettering shows "Scissors" even when the style cuts with a knife.
 */
export function effectiveLook(project: Pick<Project, 'styleId' | 'pieceDefaults'>, layer: Layer): PieceLook {
  const look = resolveLook(project, layer);
  return layer.kind === 'text' ? withDefaults(look, getFont(layer.fontId).look, layer.look, project.pieceDefaults) : look;
}

/**
 * Decides what picking a font does to one look override (cut tool or paper type) of lettering:
 * the font's suggestion is written only where it differs from what the style (+ the font's own
 * look defaults) already gives; an override the previous font had suggested is replaced or
 * dropped; an override the user picked by hand is kept. Returns the new override value
 * (undefined = no override, i.e. follow the style).
 */
export function fontOverride<T>(current: T | undefined, prevSuggestion: T | undefined, nextSuggestion: T | undefined, natural: T): T | undefined {
  if (current !== undefined && current !== prevSuggestion) return current; // picked by hand: keep
  if (nextSuggestion === undefined || nextSuggestion === natural) return undefined;
  return nextSuggestion;
}

/** Writes look overrides for every given layer. `patch` keys with value undefined clear that override. */
export function setLook<S extends Section>(ids: ID[], section: S, patch: Partial<SectionParams[S]>, coalesce?: string): void {
  if (!ids.length) return;
  const before = st().project;
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.includes(l.id)) continue;
        const cur = { ...((l.look[section] as Record<string, unknown> | undefined) ?? {}) };
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined) delete cur[k];
          else cur[k] = v;
        }
        if (Object.keys(cur).length) (l.look as Record<string, unknown>)[section] = cur;
        else delete (l.look as Record<string, unknown>)[section];
      }
      if (section === 'cut' && 'skill' in patch) quickHandFollows(before, d as unknown as Project);
    },
    { label: `Change ${section}`, coalesce: coalesce ? `look:${section}:${coalesce}:${ids.join(',')}` : undefined },
  );
}

/** Clears one look section (or all with section = null) of the given layers. */
export function resetLook(ids: ID[], section: Section | null): void {
  if (!ids.length) return;
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.includes(l.id)) continue;
        if (section) delete (l.look as Record<string, unknown>)[section];
        else l.look = {};
      }
    },
    { label: section ? `Reset ${section} to style` : 'Reset to style' },
  );
}

/** Edits each given layer with a recipe (one undo step; coalesced if a key is given). */
export function editLayers(ids: ID[], recipe: (l: Draft<Layer>) => void, label: string, coalesce?: string): void {
  if (!ids.length) return;
  st().updateProject(
    (d) => {
      for (const l of d.layers) if (ids.includes(l.id)) recipe(l);
    },
    { label, coalesce: coalesce ? `${coalesce}:${ids.join(',')}` : undefined },
  );
}

export function recutLayers(ids: ID[]): void {
  editLayers(
    ids,
    (l) => {
      l.look.cut = { ...(l.look.cut ?? {}), seed: randomSeed() };
    },
    'New wobble', // (the undo label matches the Cut section's button)
  );
}

/**
 * Same layer apart from its transform? (immer keeps the identity of unchanged fields, so identity
 * checks are enough.) Used to skip re-rendering panels while a piece is being dragged.
 */
export function sameLayerExceptTransform(a: Layer, b: Layer): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof Layer)[];
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (k === 'transform') continue;
    if (a[k] !== b[k]) return false;
  }
  return true;
}

export const KIND_LABEL: Record<Layer['kind'], string> = {
  image: 'Photo cut-out',
  text: 'Lettering',
  shape: 'Paper shape',
  tape: 'Tape',
  glue: 'Glue smear',
  glitter: 'Glitter',
  craft: 'From the craft box',
};
