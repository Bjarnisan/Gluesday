/**
 * Layer groups on the card: the pure rules the canvas (Viewport, Overlay) follows (docs/LAYER_GROUPS.md section 5, amendments
 * G3 to G6 and G12). No engine, no store, no DOM: every function is a function of the project value and the pick, so each rule
 * is tested as plain data.
 *
 *  - which pieces a transform of the pick moves, which stay behind (locked ones), and what the status line says;
 *  - the pieces that give the pick its ONE box (unlocked members first), the lock state of the handles and when the side
 *    handles may show (only when every moved piece is turned by a multiple of 90 degrees: the stretch is exact there);
 *  - the marquee rule (a group is picked when the box touches any member; Alt: the pieces) and what a hover outlines;
 *  - the group's paper tag and which pieces get the faint dashed member outline;
 *  - the moving, turning and scaling of one piece about a point (the recipes of the gestures), and the one clamp of a group
 *    scale against its most restrictive piece, so the shape holds.
 *
 * A group is never a transform of its own: every piece's own transform is written, exactly as for any multi-pick.
 */
import { groupIndex, piecesOf, selectionUnits, type GroupIndex } from '../../model/groups';
import type { ID, Layer, Project } from '../../model/types';
import { labelName, lockedStayedMessage } from '../../state/groupOps';

// ---------------------------------------------------------------------------
// The pick: units and who is in it
// ---------------------------------------------------------------------------

/** A glitter layer is never moved, turned, scaled, stretched or flipped with a pick (known limit, docs/GLITTER.md Q9). */
export const isTransformable = (l: Pick<Layer, 'kind'>): boolean => l.kind !== 'glitter';

/** The picked pieces, in z order (a stale id is ignored). */
export function pickedLayers(p: Pick<Project, 'layers'>, selection: readonly ID[]): Layer[] {
  const want = new Set(selection);
  return p.layers.filter((l) => want.has(l.id));
}

/** The picked units that are groups. */
function groupUnits(p: Project, selection: readonly ID[]): ID[] {
  const gi = groupIndex(p);
  if (gi.empty) return [];
  return selectionUnits(p, selection).filter((u) => gi.group(u) !== undefined);
}

/** A whole group is in the pick (the box, handles and rules of a group apply, not those of loose pieces). */
export function pickedHasGroup(p: Project, selection: readonly ID[]): boolean {
  return groupUnits(p, selection).length > 0;
}

/** The pick is exactly one group (and nothing else). */
export function singlePickedGroup(p: Project, selection: readonly ID[]): ID | null {
  const gi = groupIndex(p);
  if (gi.empty) return null;
  const units = selectionUnits(p, selection);
  return units.length === 1 && gi.group(units[0]) !== undefined ? units[0] : null;
}

// ---------------------------------------------------------------------------
// What a transform moves, what stays behind
// ---------------------------------------------------------------------------

export interface TransformPlan {
  /** The pieces that move, in z order: every effectively unlocked picked piece, hidden ones included (amendment G4). */
  ids: ID[];
  /** Picked pieces that stay where they are (locked alone or through their group). */
  stayed: number;
  /** The status line to show while it happens (`2 locked pieces stayed`); null when nothing stayed. */
  message: string | null;
  /** Why nothing may move (`“Snowman” is locked — unlock it to move it`); null when something moves. */
  refusal: string | null;
}

/**
 * The pieces a move, turn, scale or stretch of the pick acts on (amendment G3). Locked pieces stay; a locked group does not
 * move at all (its own lock, or one of the groups above it).
 */
export function transformPlan(p: Project, selection: readonly ID[]): TransformPlan {
  const gi = groupIndex(p);
  // a glitter layer has no frame and its deposit is in absolute card mm: every move, turn, scale and stretch skips it (it does not count as stayed)
  const picked = pickedLayers(p, selection).filter(isTransformable);
  const ids = picked.filter((l) => !gi.locked(l)).map((l) => l.id);
  const stayed = picked.length - ids.length;
  if (ids.length) return { ids, stayed, message: stayed ? lockedStayedMessage(stayed) : null, refusal: null };
  if (!stayed) return { ids, stayed, message: null, refusal: null };
  const one = singlePickedGroup(p, selection);
  const g = one !== null ? gi.group(one) : undefined;
  const lockedGroup = g !== undefined && (g.locked || gi.lockedByGroup(one!)); // own flag: of the group
  return { ids, stayed, message: null, refusal: lockedGroup ? `“${labelName(g!.name)}” is locked — unlock it to move it` : lockedStayedMessage(stayed) };
}

// ---------------------------------------------------------------------------
// The one box, the handles
// ---------------------------------------------------------------------------

/**
 * The pieces whose frames make the picked box (and give the pivot): the picked pieces that are effectively visible; when some of
 * them are unlocked, only those (the box covers what moves; locked ones stay out of it), else all of them (a locked pick still
 * shows its box and a note). A hidden piece never counts: it rides along but has nothing to measure (amendment G4).
 */
export function frameMemberIds(p: Project, selection: readonly ID[]): ID[] {
  const gi = groupIndex(p);
  const seen = pickedLayers(p, selection).filter((l) => isTransformable(l) && gi.visible(l));
  const free = seen.filter((l) => !gi.locked(l));
  return (free.length ? free : seen).map((l) => l.id);
}

/**
 * The handles are drawn locked (no chips, no pin, a note): a pick with a group in it when nothing in it can move; any other
 * pick as ever, as soon as one piece in it is locked.
 */
export function handlesLocked(p: Project, selection: readonly ID[]): boolean {
  const gi = groupIndex(p);
  const picked = pickedLayers(p, selection).filter(isTransformable);
  if (!picked.length) return false;
  if (pickedHasGroup(p, selection)) return picked.every((l) => gi.locked(l));
  return picked.some((l) => gi.locked(l));
}

/** A turn of this many radians is a multiple of 90 degrees (the same test as `layerWorldBox`). */
export function isQuarterTurn(rotation: number): boolean {
  return Math.abs(Math.sin(rotation * 2)) <= 1e-3;
}

/**
 * Side handles (width or height only) on a picked group work only when every piece that would stretch is turned by a multiple
 * of 90 degrees: the stretch is exact there, and a piece turned otherwise would shear (amendment G12). Corner handles always show.
 * A pick without a group keeps today's rule (side handles always, the stretch approximates a turned piece).
 */
export function sideHandlesAllowed(p: Project, selection: readonly ID[]): boolean {
  if (!pickedHasGroup(p, selection)) return true;
  const ids = new Set(transformPlan(p, selection).ids);
  return p.layers.every((l) => !ids.has(l.id) || isQuarterTurn(l.transform.rotation));
}

// ---------------------------------------------------------------------------
// Picking
// ---------------------------------------------------------------------------

/** The outermost group holding a piece, if any. */
function outermostGroup(gi: GroupIndex, id: ID): ID | undefined {
  const a = gi.ancestors(id);
  return a.length ? a[a.length - 1] : undefined;
}

/**
 * What a marquee picks. `touched` are the pieces its box overlaps (the caller leaves out the pieces that are hidden or locked:
 * they cannot be touched). Every touched piece picks its whole group (all the group's pieces, hidden and locked ones too, so the
 * group is picked as a whole); with Alt held it picks just the piece. `base` (the pick before the marquee, with Shift or Ctrl
 * held) stays. The result is the base first, then the new pieces in z order, each once.
 */
export function marqueePick(p: Project, touched: readonly ID[], base: readonly ID[], alt: boolean): ID[] {
  const gi = groupIndex(p);
  const want = new Set<ID>();
  for (const id of touched) {
    const g = alt ? undefined : outermostGroup(gi, id);
    for (const x of g === undefined ? [id] : piecesOf(p, g)) want.add(x);
  }
  const out = [...new Set(base)];
  const have = new Set(out);
  for (const l of p.layers) if (want.has(l.id) && !have.has(l.id)) out.push(l.id);
  return out;
}

/**
 * The pieces a hover outlines: the whole unit under the pointer (a grouped piece outlines its whole group), without the
 * pieces already picked (they have their own outline). `alt` outlines just the piece.
 */
export function hoverIdsFor(p: Project, hitId: ID | null, selection: readonly ID[], alt = false): ID[] {
  if (hitId === null) return [];
  const gi = groupIndex(p);
  const g = alt ? undefined : outermostGroup(gi, hitId);
  const ids = g === undefined ? [hitId] : piecesOf(p, g);
  const picked = new Set(selection);
  return ids.filter((id) => !picked.has(id));
}

// ---------------------------------------------------------------------------
// How a picked group looks
// ---------------------------------------------------------------------------

export interface GroupTag {
  group: ID;
  name: string;
  pieces: number;
  /** 'all': every piece is locked (the group or all its pieces); 'some': only some are; null: none. */
  lock: 'all' | 'some' | null;
  /** The tag's words: `Snowman · 4 pieces`, with ` · locked` or ` · some pieces are locked`. */
  text: string;
}

/** The tag's text (docs/LAYER_GROUPS.md section 8: `Snowman · 4 pieces`, `Snowman · 1 piece`). */
export function groupTagText(name: string, pieces: number, lock: GroupTag['lock']): string {
  const base = `${labelName(name)} · ${pieces} ${pieces === 1 ? 'piece' : 'pieces'}`;
  return lock === 'all' ? `${base} · locked` : lock === 'some' ? `${base} · some pieces are locked` : base;
}

/** The paper tag of a picked group: only when the pick is exactly one group (a mixed pick draws one box and no tag, amendment G15). */
export function groupTag(p: Project, selection: readonly ID[]): GroupTag | null {
  const one = singlePickedGroup(p, selection);
  if (one === null) return null;
  const gi = groupIndex(p);
  const g = gi.group(one)!;
  const pieces = pickedLayers(p, piecesOf(p, one));
  const locked = pieces.filter((l) => gi.locked(l)).length;
  const lock: GroupTag['lock'] = locked === 0 ? null : locked === pieces.length ? 'all' : 'some';
  return { group: one, name: g.name, pieces: pieces.length, lock, text: groupTagText(g.name, pieces.length, lock) };
}

/** The pieces that get the faint dashed member outline: the pieces of every whole picked group. Empty when no group is picked. */
export function memberOutlineIds(p: Project, selection: readonly ID[]): ID[] {
  const groups = groupUnits(p, selection);
  if (!groups.length) return [];
  return groups.flatMap((g) => piecesOf(p, g));
}

/** The status line when a click picks exactly one whole group (section 8, with Alt where the design said Ctrl: amendment G6). */
export function groupPickedMessage(name: string): string {
  return `Group “${labelName(name)}” — click a piece again to pick it, Alt+click picks just the piece`;
}

// ---------------------------------------------------------------------------
// The recipes of the gestures: one piece about a point
// ---------------------------------------------------------------------------

/** What a gesture remembers of a piece at pointer-down. */
export interface Snapshot {
  x: number;
  y: number;
  rotation: number;
  scale: number;
  aspect: number;
  lengthMm?: number;
  widthMm?: number;
}

export function snapshotOf(l: Layer): Snapshot {
  const s: Snapshot = { x: l.transform.x, y: l.transform.y, rotation: l.transform.rotation, scale: l.transform.scale, aspect: l.transform.aspect ?? 1 };
  if (l.kind === 'tape') {
    s.lengthMm = l.lengthMm;
    s.widthMm = l.widthMm;
  }
  return s;
}

/** The part of a layer (or an immer draft of it) the recipes write. */
type Writable = { kind: Layer['kind']; transform: { x: number; y: number; rotation: number; scale: number }; lengthMm?: number; widthMm?: number };

/** Wraps an angle in radians to (-PI, PI]. */
export function wrapAngle(a: number): number {
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}

/** Move by (dx, dy) from the snapshot. */
export function moveTo(l: Writable, t: Snapshot, dx: number, dy: number): void {
  l.transform.x = t.x + dx;
  l.transform.y = t.y + dy;
}

/**
 * Scale by `f` about `c` from the snapshot: a piece's own scale, a tape's lengths, and (for a pick of several) its position about
 * the centre; glue smears scale too when several are picked (their own scale), a lone smear has no scale handle. Returns the piece's new scale (for the readout).
 */
export function scaleTo(l: Writable, t: Snapshot, c: readonly [number, number], f: number, single: boolean): number {
  if (!single) {
    l.transform.x = c[0] + (t.x - c[0]) * f;
    l.transform.y = c[1] + (t.y - c[1]) * f;
  }
  if (l.kind === 'tape') {
    l.lengthMm = Math.max(3, (t.lengthMm ?? l.lengthMm ?? 3) * f);
    l.widthMm = Math.max(2, (t.widthMm ?? l.widthMm ?? 2) * f);
  } else if (l.kind !== 'glue' || !single) {
    // (glue smears scale with a pick of several, owner answer layers-glue-turn: the layer's own scale scales the strokes and
    // their widths about the layer origin, which the position step above has already put in the right place)
    l.transform.scale = Math.max(0.02, Math.min(20, t.scale * f));
  }
  return l.transform.scale;
}

/**
 * Turn by `a` radians about `c` from the snapshot. One piece turns about its own origin (`single`: Shift snaps its final turn to
 * `snap`); several turn their positions about the centre and grow each piece's own turn (glue smears turn like the rest). Returns the angle for the readout.
 */
export function rotateTo(l: Writable, t: Snapshot, c: readonly [number, number], a: number, single: boolean, snap: number | null): number {
  if (single) {
    let r = t.rotation + a;
    if (snap) r = Math.round(r / snap) * snap;
    l.transform.rotation = wrapAngle(r);
    return l.transform.rotation;
  }
  const aa = snap ? Math.round(a / snap) * snap : a;
  const cs = Math.cos(aa);
  const sn = Math.sin(aa);
  const rx = t.x - c[0];
  const ry = t.y - c[1];
  l.transform.x = c[0] + rx * cs - ry * sn;
  l.transform.y = c[1] + rx * sn + ry * cs;
  l.transform.rotation = wrapAngle(t.rotation + aa); // (glue smears turn too: see state/groupTurn)
  return aa;
}

export interface ScaleBounds {
  min: number;
  max: number;
}

/**
 * The factors a scale of these pieces may take: every piece's own scale stays within 0.02..20 and every tape keeps at least
 * 3 mm of length and 2 mm of width, so the SAME factor reaches every piece and the shape of the group holds (amendment G12:
 * the factor is clamped once against the most restrictive piece, never piece by piece). 1 is always allowed.
 */
export function scaleBoundsFor(layers: readonly Layer[], t0: ReadonlyMap<ID, Snapshot>): ScaleBounds {
  let min = 0.02;
  let max = 50;
  for (const l of layers) {
    const t = t0.get(l.id);
    if (!t) continue;
    if (l.kind === 'tape') {
      const len = t.lengthMm ?? l.lengthMm;
      const wid = t.widthMm ?? l.widthMm;
      if (len > 0) min = Math.max(min, 3 / len);
      if (wid > 0) min = Math.max(min, 2 / wid);
    } else if (t.scale > 0) {
      min = Math.max(min, 0.02 / t.scale);
      max = Math.min(max, 20 / t.scale);
    }
  }
  return { min: Math.min(min, 1), max: Math.max(max, 1) };
}

export function clampScale(f: number, b: ScaleBounds): number {
  return Math.max(b.min, Math.min(b.max, f));
}
