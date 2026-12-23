/**
 * Hooks the delete animations to the store (DOC-149, 159, 163, 173, 176, 181, 182). The card is already changed when this
 * runs: it only watches, chooses how each piece leaves, and hands that to a `Stage` to show. Nothing here edits the project,
 * and an error in here never reaches the edit that caused it.
 */
import type { StoreApi } from 'zustand';
import type { AppState } from '../state/store';
import { storedMode } from '../state/mode';
import { effectiveDefault } from '../state/pieceDefaults';
import { unpackRing } from '../desk/geometry';
import { deskScene } from '../desk/scene';
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { grainAngleFor } from '../model/grain';
import { pieceFootprint } from '../model/peelMarks';
import type { CraftLayer, ID, Layer, PaperTypeId, Project } from '../model/types';
import { hashSeed } from '../util/random';
import { cardChange, REMOVES, type CardChange } from './change';
import { isCut } from './intent';
import { CALM, type EditOp, type Mood, type MoodReading } from './mood';
import { chooseOutcome, cornerOfMark } from './outcome';
import { outcomesOf, rememberOutcomes } from './registry';
import type { Rest } from './rest';
import { useMotionSettings } from './settings';
import { showsOwnColour } from '../cut/tornLine';
import { getPaperType } from '../model/papers';
import { ladderToResearch } from '../model/skill';
import { glueHolds, tearOf } from './tear';
import { FADE_MS, JUMP_FADE_MS, stagger } from './timing';
import type { Corner, FxKind, Outcome, Pt } from './types';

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
  /** Where the desk has put its scraps of this piece: the moving picture ends there. */
  lies?: Rest[];
  /** The torn edge the desk has recorded, piece's own frame, mm. */
  torn?: Pt[];
  /** It shows its own colour and no print. */
  own?: boolean;
  /** Research level of the hand that made it. */
  tearR?: number;
  /** Where the layer's origin lies on the card, mm (the recorded edge is measured from it). */
  origin?: Pt;
  /** Under which names the desk keeps the last picture of each scrap (desk/pictures.ts). */
  keys?: string[];
}
/** A craft box thing leaving: it is picked off, not peeled. */
export interface CraftLeaving {
  layer: CraftLayer;
  z: number;
  /** 0 it lies loose .. 1 held by set strong glue (tear.ts glueHolds). */
  holds: number;
  seed: number;
}

/** The places of the scraps a delete step has just left on the desk, by layer. */
function placesOf(prev: Project, next: Project, ids: ReadonlySet<ID>, keys: Map<ID, string[]>): Map<ID, Rest[]> {
  const out = new Map<ID, Rest[]>();
  const was = new Set(prev.desk?.events);
  for (const e of next.desk?.events ?? []) {
    if (e.k !== 'discard' || was.has(e) || !ids.has(e.of)) continue;
    const layer = prev.layers.find((l) => l.id === e.of)!;
    // (a scrap's place depends on itself alone, DOC-201: the desk with only this event puts it where the whole desk does)
    const scraps = deskScene({ ...next, desk: { ...next.desk!, events: [e] } }).scraps;
    keys.set(e.of, scraps.map((s) => s.key));
    out.set(e.of, scraps.map((s): Rest => ({ at: [s.x, s.y], turn: s.rot - layer.transform.rotation })));
  }
  return out;
}
export interface LeaveJob {
  stepId: string;
  prev: Project;
  next: Project;
  items: Leaving[];
  crafts?: CraftLeaving[];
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
  if (l.kind === 'text' && l.written) return null; // (ink: it leaves with the paper it lies on, never on its own)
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
    const torn = cut ? null : tearOf(prev, layer, atMs);
    const tear = { tear: torn?.kind ?? null, tearShare: torn?.share, markCorner: torn?.corner };
    if (layer.kind === 'tape' || layer.kind === 'glue') {
      const held = layer.kind === 'tape' ? 'tape-corners' : layer.glue;
      const skill = layer.kind === 'tape' ? (layer.laid?.skill ?? 0.5) : 0.5;
      out.set(layer.id, chooseOutcome({ kind, mode: mode ?? 'stuck', glued: true, glue: held, paper: 'magazine', wMm: 20, hMm: 20, skill, ...mood, cut, seed, ...tear }));
      continue;
    }
    const look = resolveLook(prev, layer);
    const glue = look.glue.type;
    const f = pieceFootprint(layer, prev.canvas.dpi);
    const mark = marks.filter((m) => m.layerId === layer.id).sort((a, b) => b.strength - a.strength)[0];
    const h = layer.kind === 'text' ? layer.sizeMm : (f?.h ?? 20);
    // what the desk wrote down about this delete, if it keeps the scraps
    const thrown = next.desk?.events.find((e) => e.k === 'discard' && e.of === layer.id && !prev.desk?.events.includes(e));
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
        thrown: thrown?.k === 'discard' ? thrown.how : undefined,
        seed,
        ...tear,
        markCorner: torn?.corner ?? (mark ? cornerOfMark(mark.seed) : kind === 'sticker' ? liftedCorner?.(layer) : undefined),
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
    const crafts = c.gone.flatMap(({ layer, z }): CraftLeaving[] => {
      if (layer.kind !== 'craft' || !gi.visible(layer) || gi.locked(layer)) return [];
      const glue = resolveLook(prev.project, layer).glue.type;
      const age = typeof layer.gluedAt === 'number' ? Math.max(0, (next.project.updatedAt - layer.gluedAt) / 1000) : undefined;
      return [{ layer, z, holds: glueHolds({ glued: glue !== 'none' && prev.project.editMode !== 'dry-fit', glue, ageSeconds: age }), seed: hashSeed(c.stepId, layer.id, layer.seed) }];
    });
    if (!shown.length && !crafts.length) return;
    const areaOf = (l: Layer): number => {
      const f = pieceFootprint(l, prev.project.canvas.dpi);
      return f ? f.w * f.h : l.kind === 'tape' ? l.lengthMm * l.widthMm : 100;
    };
    const slots = new Map(stagger(shown.map((g) => ({ id: g.layer.id, z: g.z, areaMm2: areaOf(g.layer) }))).map((s) => [s.id, s] as const));
    const keys = new Map<ID, string[]>(); // (the scraps' names, to keep their last pictures under)
    const places = c.kind === 'jump' ? undefined : placesOf(prev.project, next.project, new Set(slots.keys()), keys);
    const was = new Set(prev.project.desk?.events);
    const written = new Map((c.kind === 'jump' ? [] : (next.project.desk?.events ?? [])).flatMap((e) => (e.k === 'discard' && !was.has(e) ? [[e.of, e] as const] : [])));
    stage.leave({
      stepId: c.kind === 'jump' ? '' : c.stepId,
      prev: prev.project,
      next: next.project,
      skill,
      crafts,
      fadeMs: c.kind === 'jump' ? (plain ? FADE_MS : JUMP_FADE_MS) : plain ? FADE_MS : null,
      items: shown.map(({ layer, z }): Leaving => {
        const slot = slots.get(layer.id)!;
        const paper = layer.kind === 'tape' || layer.kind === 'glue' || layer.kind === 'glitter' ? 'magazine' : resolveLook(prev.project, layer).paper.type;
        const e = written.get(layer.id);
        const torn = e?.torn && unpackRing(e.torn);
        return { layer, z, kind: kindOf(layer)!, outcome: outcomes.get(layer.id)!, paper, grainAngle: grainAngleFor(layer), startMs: slot.startMs, full: slot.full, tearR: ladderToResearch(resolveLook(prev.project, layer).cut.skill), own: layer.kind !== 'tape' && layer.kind !== 'glue' && layer.kind !== 'glitter' && layer.kind !== 'craft' && showsOwnColour(resolveLook(prev.project, layer).paper.printMode, getPaperType(paper).defaultPrint), lies: places?.get(layer.id), torn, origin: [(layer.transform.x * 25.4) / prev.project.canvas.dpi, (layer.transform.y * 25.4) / prev.project.canvas.dpi] as Pt, keys: keys.get(layer.id) };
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
