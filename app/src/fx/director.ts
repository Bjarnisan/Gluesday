/**
 * Hooks the delete animations to the store (DOC-149, 159, 163, 173, 176, 181, 182). The card is already changed when this
 * runs: it only watches, chooses how each piece leaves, and hands that to a `Stage` to show. Nothing here edits the project,
 * and an error in here never reaches the edit that caused it.
 */
import type { StoreApi } from 'zustand';
import type { AppState } from '../state/store';
import { storedMode } from '../state/mode';
import { effectiveDefault } from '../state/pieceDefaults';
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { grainAngleFor } from '../model/grain';
import { pieceFootprint } from '../model/peelMarks';
import type { ID, Layer, PaperTypeId, Project } from '../model/types';
import { hashSeed } from '../util/random';
import { cardChange, REMOVES, type CardChange } from './change';
import { isCut } from './intent';
import { CALM, type EditOp, type Mood, type MoodReading } from './mood';
import { chooseOutcome, cornerOfMark } from './outcome';
import { outcomesOf, rememberOutcomes } from './registry';
import { useMotionSettings } from './settings';
import { FADE_MS, JUMP_FADE_MS, stagger } from './timing';
import type { Corner, FxKind, Outcome } from './types';

/** One leaving layer: everything the picture needs, nothing about the person. */
export interface Leaving {
  layer: Layer;
  z: number;
  kind: FxKind;
  outcome: Outcome;
  paper: PaperTypeId;
  grainAngle: number;
  startMs: number;
  /** false = one of many small ones: a short lift and fade. */
  full: boolean;
}
export interface LeaveJob {
  stepId: string;
  prev: Project;
  next: Project;
  items: Leaving[];
  /** Maker skill of the card: how choppy the poses are. */
  skill: number;
  /** null = the real motion; a number = just fade that long. */
  fadeMs: number | null;
}
export interface Stage {
  leave(job: LeaveJob): void;
  /** An undone delete. `jerky`: For keeps. */
  comeBack(job: { stepId: string; ids: ID[]; jerky: boolean; fadeMs: number | null; skill: number }): void;
  clear(): void;
  /** The corner of a sticker that already stands up the most, when it can be told. */
  liftedCorner?(layer: Layer): Corner | undefined;
}
export interface DirectorOptions {
  stage: Stage;
  mood: Mood;
  now: () => number;
  reducedMotion: () => boolean;
}

export function kindOf(l: Layer): FxKind | null {
  if (l.kind === 'tape') return 'tape';
  if (l.kind === 'glue') return 'glue';
  if (l.kind === 'glitter') return null; // (thousands of loose flakes: no outline to lift)
  if (l.kind === 'craft') return null; // (not paper: it is picked off, nothing to peel or crumple)
  if (l.sticker) return 'sticker';
  return l.kind === 'text' ? 'letter' : 'paper';
}

/** The outcome of every piece a step removed, seeded by the step and the piece (never by the clock). */
export function outcomesFor(c: CardChange, prev: Project, next: Project, mood: MoodReading, cut: boolean, atMs: number, liftedCorner?: Stage['liftedCorner']): Map<ID, Outcome> {
  const out = new Map<ID, Outcome>();
  const mode = storedMode(prev);
  const marks = (next.peels ?? []).slice(next.peels === prev.peels ? Infinity : (prev.peels?.length ?? 0));
  for (const { layer } of c.gone) {
    const kind = kindOf(layer);
    if (!kind) continue;
    const seed = hashSeed(c.stepId, layer.id, layer.seed);
    if (layer.kind === 'tape' || layer.kind === 'glue') {
      const held = layer.kind === 'tape' ? 'tape-corners' : layer.glue;
      const skill = layer.kind === 'tape' ? (layer.laid?.skill ?? 0.5) : 0.5;
      out.set(layer.id, chooseOutcome({ kind, mode: mode ?? 'stuck', glued: true, glue: held, paper: 'magazine', wMm: 20, hMm: 20, skill, ...mood, cut, seed }));
      continue;
    }
    const look = resolveLook(prev, layer);
    const glue = look.glue.type;
    const f = pieceFootprint(layer, prev.canvas.dpi);
    const mark = marks.filter((m) => m.layerId === layer.id).sort((a, b) => b.strength - a.strength)[0];
    const h = layer.kind === 'text' ? layer.sizeMm : (f?.h ?? 20);
    out.set(
      layer.id,
      chooseOutcome({
        kind,
        mode: mode ?? (glue === 'none' ? 'dry-fit' : 'stuck'),
        glued: glue !== 'none' && mode !== 'dry-fit',
        glue,
        ageSeconds: typeof layer.gluedAt === 'number' ? Math.max(0, (atMs - layer.gluedAt) / 1000) : undefined,
        paper: look.paper.type,
        wMm: layer.kind === 'text' ? h : (f?.w ?? 20),
        hMm: h,
        skill: look.cut.skill,
        ...mood,
        cut,
        seed,
        markCorner: mark ? cornerOfMark(mark.seed) : kind === 'sticker' ? liftedCorner?.(layer) : undefined,
      }),
    );
  }
  return out;
}

/** What an edit was, for the estimates. */
function editOp(c: CardChange, prev: Project, next: Project): { op: EditOp; ids: ID[]; at?: [number, number] } {
  if (c.kind === 'delete') return { op: 'delete', ids: c.gone.map((g) => g.layer.id) };
  if (c.back.length) return { op: 'place', ids: c.back };
  const was = new Map(prev.layers.map((l) => [l.id, l] as const));
  const changed = next.layers.filter((l) => was.get(l.id) !== l);
  const recut = changed.filter((l) => l.look.cut?.seed !== was.get(l.id)?.look.cut?.seed);
  if (recut.length) return { op: 'recut', ids: recut.map((l) => l.id) };
  const moved = changed.filter((l) => {
    const t = was.get(l.id)?.transform;
    return t && t !== l.transform && (t.x !== l.transform.x || t.y !== l.transform.y);
  });
  // (where the piece STARTED this move is where the last one ended: a drag is one step with many positions)
  if (moved.length) {
    const t = was.get(moved[0].id)!.transform;
    return { op: 'move', ids: [moved[0].id], at: [t.x, t.y] };
  }
  return { op: 'other', ids: [] };
}

/** Starts watching. Returns a function that stops. */
export function installDirector(store: Pick<StoreApi<AppState>, 'subscribe'>, opts: DirectorOptions): () => void {
  const { stage, mood } = opts;
  const onChange = (next: AppState, prev: AppState): void => {
    const lively = useMotionSettings.getState().lively;
    if (lively && next.selection !== prev.selection && next.project === prev.project && next.selection.length) mood.feed({ t: opts.now(), kind: 'select' });
    const c = cardChange(prev, next);
    if (!c) return;
    const plain = opts.reducedMotion() || !useMotionSettings.getState().animate;
    if (c.kind === 'load') {
      mood.reset();
      stage.clear();
      return;
    }
    if (lively) {
      if (c.kind === 'undo' || c.kind === 'redo') mood.feed({ t: opts.now(), kind: c.kind });
      else if (c.stepId) mood.feed({ t: opts.now(), kind: 'edit', ...editOp(c, prev.project, next.project) });
    }
    const skill = effectiveDefault(next.project, 'skill');
    if (c.kind === 'undo' && c.back.length) {
      if (outcomesOf(c.stepId) || REMOVES.test(prev.past[prev.past.length - 1]?.label ?? '')) stage.comeBack({ stepId: c.stepId, ids: c.back, jerky: storedMode(next.project) === 'keeps', fadeMs: plain ? FADE_MS : null, skill });
      return;
    }
    if (!c.gone.length || (c.kind !== 'delete' && c.kind !== 'redo' && c.kind !== 'jump')) return;
    let outcomes: ReadonlyMap<ID, Outcome> | undefined;
    if (c.kind === 'redo') {
      // redoing an Add undone earlier is not a delete; a delete from an opened file gets its calm outcome
      outcomes = outcomesOf(c.stepId);
      if (!outcomes && !REMOVES.test(next.past[next.past.length - 1]?.label ?? '')) return;
    }
    outcomes ??= outcomesFor(c, prev.project, next.project, lively && c.kind === 'delete' ? mood.read(opts.now()) : CALM, isCut(), next.project.updatedAt, stage.liftedCorner?.bind(stage));
    if (c.kind !== 'jump') rememberOutcomes(c.stepId, outcomes);

    const gi = groupIndex(prev.project);
    const shown = c.gone.filter((g) => outcomes.has(g.layer.id) && gi.visible(g.layer) && !gi.locked(g.layer));
    if (!shown.length) return;
    const areaOf = (l: Layer): number => {
      const f = pieceFootprint(l, prev.project.canvas.dpi);
      return f ? f.w * f.h : l.kind === 'tape' ? l.lengthMm * l.widthMm : 100;
    };
    const slots = new Map(stagger(shown.map((g) => ({ id: g.layer.id, z: g.z, areaMm2: areaOf(g.layer) }))).map((s) => [s.id, s] as const));
    stage.leave({
      stepId: c.kind === 'jump' ? '' : c.stepId,
      prev: prev.project,
      next: next.project,
      skill,
      fadeMs: c.kind === 'jump' ? (plain ? FADE_MS : JUMP_FADE_MS) : plain ? FADE_MS : null,
      items: shown.map(({ layer, z }): Leaving => {
        const slot = slots.get(layer.id)!;
        const paper = layer.kind === 'tape' || layer.kind === 'glue' || layer.kind === 'glitter' ? 'magazine' : resolveLook(prev.project, layer).paper.type;
        return { layer, z, kind: kindOf(layer)!, outcome: outcomes.get(layer.id)!, paper, grainAngle: grainAngleFor(layer), startMs: slot.startMs, full: slot.full };
      }),
    });
  };
  return store.subscribe((next, prev) => {
    try {
      onChange(next, prev);
    } catch (e) {
      console.warn('delete animation skipped', e); // decoration only: the edit is done
    }
  });
}
