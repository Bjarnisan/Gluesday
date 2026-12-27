/**
 * The move recorder (DOC-086, DOC-087): remembers the moves made while a piece was Loose (a dry fit), so that leaving Dry fit
 * can answer 'Yes, as if glued all along' by replaying them as the peel marks a glued piece would have left.
 *
 * Minimal on purpose: one list per card (by project id), kept in memory only (it is not saved and not undone); each entry is
 * where a loose piece sat when a move of it started. A drag (coalesced edit) is one move, noted on its first tick, like peels.
 * Capped at RECORD_MAX (the most recent win; DOC-087's "most recent 200"). Pure of the store: state/peel.ts feeds it.
 */
import { handSkill } from '../model/tasks';
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import { liftedBy, peelMarksFor, pieceFootprint, capPeels, type PeelFootprint } from '../model/peelMarks';
import type { ID, PeelMark, Project } from '../model/types';

export const RECORD_MAX = 200;

export interface LooseMove {
  layerId: ID;
  /** Where the piece sat when the move began (card mm). */
  footprint: PeelFootprint;
}

const byCard = new Map<ID, LooseMove[]>();

/** The moves recorded for a card, oldest first. */
export const recordedMoves = (projectId: ID): readonly LooseMove[] => byCard.get(projectId) ?? [];
/** Forget a card's recorded moves (after the question was answered either way). */
export const clearRecordedMoves = (projectId: ID): void => void byCard.delete(projectId);
export const clearAllRecordedMoves = (): void => byCard.clear();

/** Seeds a card's recorded moves (when a saved card loads, DOC-089); capped at RECORD_MAX. An empty list forgets them. */
export function setRecordedMoves(projectId: ID, moves: readonly LooseMove[] | undefined): void {
  if (!moves || !moves.length) byCard.delete(projectId);
  else byCard.set(projectId, moves.slice(-RECORD_MAX));
}

const COORD_MAX = 100000;
const finN = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clampN = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Validates an untrusted `dryFitMoves` value: bad entries dropped, numbers clamped, the last RECORD_MAX kept; empty = undefined. */
export function normalizeDryFitMoves(raw: unknown): LooseMove[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: LooseMove[] = [];
  for (const e of raw as Record<string, unknown>[]) {
    const f = e && typeof e === 'object' ? (e.footprint as Record<string, unknown> | undefined) : undefined;
    if (!f || typeof e.layerId !== 'string') continue;
    if (!finN(f.x) || !finN(f.y) || !finN(f.rotation) || !finN(f.w) || !finN(f.h)) continue;
    out.push({
      layerId: e.layerId,
      footprint: {
        x: clampN(f.x, -COORD_MAX, COORD_MAX), y: clampN(f.y, -COORD_MAX, COORD_MAX),
        rotation: clampN(f.rotation, -1000, 1000), w: clampN(f.w, 0, COORD_MAX), h: clampN(f.h, 0, COORD_MAX),
      },
    });
  }
  return out.length ? out.slice(-RECORD_MAX) : undefined;
}

/** Notes the loose pieces lifted by the edit prev -> next. Cheap when nothing moved (the layers array is the same). */
export function recordLooseMoves(prev: Project, next: Project, continuing = false): void {
  if (continuing || prev.layers === next.layers) return;
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  let list: LooseMove[] | undefined;
  for (const l of prev.layers) {
    const n = after.get(l.id);
    if (n === l) continue;
    if (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape') continue;
    if (!liftedBy(l, n)) continue;
    if (resolveLook(prev, l).glue.type !== 'none') continue; // glued pieces leave real marks (state/peel.ts), not records
    const footprint = pieceFootprint(l, prev.canvas.dpi);
    if (!footprint) continue;
    const { x, y, rotation, w, h } = footprint; // (the outline is read again when the marks are replayed)
    (list ??= [...(byCard.get(prev.id) ?? [])]).push({ layerId: l.id, footprint: { x, y, rotation, w, h } });
  }
  if (list) byCard.set(prev.id, list.length > RECORD_MAX ? list.slice(list.length - RECORD_MAX) : list);
}

/**
 * The marks the recorded moves would have left had the pieces been glued all along, by the glue each piece has in `project`
 * NOW (call it after the pieces were fixed in place). Pieces that are gone or still Loose give nothing. Deterministic.
 */
export function replayAsGlued(project: Project, moves: readonly LooseMove[] = recordedMoves(project.id)): PeelMark[] {
  const out: PeelMark[] = [];
  for (const m of moves) {
    const l = project.layers.find((x) => x.id === m.layerId);
    if (!l) continue;
    const look = resolveLook(project, l);
    if (look.glue.type === 'none') continue;
    const skill = handSkill(look, 'tidiness'); // (a ladder value; the tidiness level where the card gives one)
    out.push(
      ...peelMarksFor({
        layerId: l.id,
        glue: look.glue.type,
        skill,
        paper: getPaperType(look.paper.type),
        footprint: { ...m.footprint, outline: pieceFootprint(l, project.canvas.dpi)?.outline },
        seed: l.seed,
        event: (project.peels?.length ?? 0) + out.length,
      }),
    );
  }
  return out;
}

/** How many marks 'as if glued all along' would add (for the 'N marks' on the button). */
export const asGluedCount = (project: Project): number => replayAsGlued(project).length;

/** `project` with the replayed marks added (the same object when there are none). */
export function withAsGluedMarks(project: Project): Project {
  const add = replayAsGlued(project);
  return add.length ? { ...project, peels: capPeels([...(project.peels ?? []), ...add]) } : project;
}
