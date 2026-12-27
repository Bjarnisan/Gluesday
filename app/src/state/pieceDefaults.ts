/**
 * State operations of the piece defaults (docs/PIECE_DEFAULTS.md): the card-wide default skill and "stuck down with"
 * (Project.pieceDefaults), and the per-piece choice between following a default and having a custom value.
 *
 * A piece FOLLOWS a look field when it stores no value of its own for it (layer.look[section][field] is absent); it is
 * CUSTOM when it stores one (also when the value equals the default today: it then stays when the default changes).
 * Every function here goes through `useStore.getState().updateProject`, so each call is one undo step (a slider drag
 * with `coalesce` is one step). Only layers of kind image, text and shape follow defaults; tape and glue layers are
 * ignored by every function here.
 */
import { useStore, continueLastStep } from './store';
import { withDefaults } from '../fonts/common';
import { getFont } from '../fonts/registry';
import { getGlueType } from '../model/glues';
import { resolveLook } from '../model/look';
import { normalizeTaskLevels, placingSkill, TASKS_OF_THE_MAKER } from '../model/tasks';
import {
  PIECE_DEFAULT_FIELDS,
  followsPieceDefaults,
  normalizePieceDefaults,
  styleDefaultOf,
  type PieceDefaultField,
} from '../model/pieceDefaults';
import { skillName } from '../model/skill';
import { quickHandFollows } from '../quick/hand';
import { laidTransform } from '../sticker/laySlip';
import type { CutParams, GlueParams, GlueTypeId, ID, Layer, PieceDefaults, PieceLook, Project, TaskChannel, TaskLevels } from '../model/types';

const st = () => useStore.getState();

// ---------------------------------------------------------------------------
// The card-wide defaults
// ---------------------------------------------------------------------------

/** Undo label of a change of a default, e.g. "Default skill: Kindergarten", "Default attachment: Glue stick". */
function defaultLabel(field: PieceDefaultField, value: number | GlueTypeId | undefined): string {
  if (value === undefined) return field === 'skill' ? "Default skill: the style's own" : "Default attachment: the style's own";
  return field === 'skill' ? `Default skill: ${skillName(value as number)}` : `Default attachment: ${getGlueType(value as GlueTypeId).name}`;
}

/**
 * Sets (or, with undefined, clears) one project default. A skill is clamped to 0..1 and rounded to two decimals, an
 * unknown glue id is ignored (nothing changes). Clearing the last field removes `pieceDefaults` entirely. One undo
 * step per call; with `coalesce` a run of calls (a slider drag, a key held down) is one step whose label names the last
 * value. Returns true when the project changed.
 */
export function setPieceDefault(field: 'skill', value: number | undefined, opts?: { coalesce?: boolean }): boolean;
export function setPieceDefault(field: 'glueType', value: GlueTypeId | undefined, opts?: { coalesce?: boolean }): boolean;
export function setPieceDefault(field: PieceDefaultField, value: number | GlueTypeId | undefined, opts?: { coalesce?: boolean }): boolean {
  let v = value;
  if (v !== undefined) {
    // the same validation as a loaded file: an invalid value changes nothing
    const ok = normalizePieceDefaults({ [field]: v });
    v = ok?.[field];
    if (v === undefined) return false;
  }
  const before = st().project;
  // (updateProject stamps updatedAt, so a no-op recipe would still make an undo step: leave early instead)
  if (before.pieceDefaults?.[field] === v) return false;
  const key = opts?.coalesce ? `pieceDefault:${field}` : undefined;
  const label = defaultLabel(field, v);
  st().updateProject(
    (d) => {
      if (v === undefined) {
        if (!d.pieceDefaults) return;
        delete d.pieceDefaults[field];
        if (!d.pieceDefaults.dryStart && !d.pieceDefaults.tasks && PIECE_DEFAULT_FIELDS.every((f) => d.pieceDefaults![f] === undefined)) delete d.pieceDefaults; // (never an empty set)
      } else {
        if (!d.pieceDefaults) d.pieceDefaults = {};
        (d.pieceDefaults as Record<string, unknown>)[field] = v;
      }
      if (field === 'skill') quickHandFollows(before, d);
    },
    { label, coalesce: key },
  );
  const changed = st().project !== before;
  // a coalesced run keeps the label of its first call: name the value the run ended on
  if (changed && key) continueLastStep(label, key);
  return changed;
}

/**
 * Gives one task of the card maker a level of its own (model/tasks.ts), or with undefined lets it follow the overall
 * level again. Clamped and rounded like the skill; the last one cleared removes `tasks`. One undo step per call, with
 * `coalesce` one per drag. Returns true when the project changed.
 */
export function setTaskLevel(task: TaskChannel, value: number | undefined, opts?: { coalesce?: boolean }): boolean {
  const v = value === undefined ? undefined : normalizeTaskLevels({ [task]: value })?.[task];
  const before = st().project;
  if ((value !== undefined && v === undefined) || before.pieceDefaults?.tasks?.[task] === v) return false;
  const name = TASKS_OF_THE_MAKER.find((t) => t.id === task)!.name;
  const label = v === undefined ? `${name}: follows the overall skill` : `${name}: ${skillName(v)}`;
  const key = opts?.coalesce ? `pieceTask:${task}` : undefined;
  st().updateProject(
    (d) => {
      const tasks = { ...d.pieceDefaults?.tasks };
      if (v === undefined) delete tasks[task];
      else tasks[task] = v;
      writeTasks(d, tasks);
      quickHandFollows(before, d);
    },
    { label, coalesce: key },
  );
  const changed = st().project !== before;
  if (changed && key) continueLastStep(label, key);
  return changed;
}

/** Every task follows the overall level again. One undo step. */
export function clearTaskLevels(): void {
  const before = st().project;
  if (!before.pieceDefaults?.tasks) return;
  st().updateProject(
    (d) => {
      writeTasks(d, {});
      quickHandFollows(before, d);
    },
    { label: 'Every task follows the overall skill' },
  );
}

function writeTasks(d: { pieceDefaults?: PieceDefaults }, tasks: TaskLevels): void {
  if (Object.keys(tasks).length) (d.pieceDefaults ??= {}).tasks = tasks;
  else if (d.pieceDefaults) {
    delete d.pieceDefaults.tasks;
    if (!d.pieceDefaults.dryStart && PIECE_DEFAULT_FIELDS.every((f) => d.pieceDefaults![f] === undefined)) delete d.pieceDefaults;
  }
}

/** What a piece that follows the default gets for `field` now: the project default, else the style's base value. */
export function effectiveDefault(project: Pick<Project, 'styleId' | 'pieceDefaults'>, field: 'skill'): number;
export function effectiveDefault(project: Pick<Project, 'styleId' | 'pieceDefaults'>, field: 'glueType'): GlueTypeId;
export function effectiveDefault(project: Pick<Project, 'styleId' | 'pieceDefaults'>, field: PieceDefaultField): number | GlueTypeId;
export function effectiveDefault(project: Pick<Project, 'styleId' | 'pieceDefaults'>, field: PieceDefaultField): number | GlueTypeId {
  return project.pieceDefaults?.[field] ?? styleDefaultOf(project.styleId, field);
}

// ---------------------------------------------------------------------------
// Follow or custom, per piece
// ---------------------------------------------------------------------------

export type LookSection = 'cut' | 'glue';
export type LookField<S extends LookSection> = S extends 'cut' ? keyof CutParams : keyof GlueParams;
export type FollowState = 'follow' | 'custom' | 'mixed';

const stored = (l: Layer, section: LookSection, field: string): unknown => (l.look[section] as Record<string, unknown> | undefined)?.[field];

/** The look the builder really uses for a layer (resolveLook plus the lettering font's suggestion, as the panel shows). */
function effectiveLookOf(project: Project, layer: Layer): PieceLook {
  const look = resolveLook(project, layer);
  return layer.kind === 'text' ? withDefaults(look, getFont(layer.fontId).look, layer.look, project.pieceDefaults) : look;
}

/**
 * Whether `layers` follow the default for a look field ('follow': none stores a value), have their own ('custom': all
 * store one) or differ ('mixed'). Tape and glue layers are not counted; with no piece among them the answer is 'follow'.
 */
export function followState<S extends LookSection>(_project: Pick<Project, 'styleId' | 'pieceDefaults'>, layers: readonly Layer[], section: S, field: LookField<S>): FollowState {
  const pieces = layers.filter((l) => followsPieceDefaults(l.kind));
  const own = pieces.filter((l) => stored(l, section, field as string) !== undefined).length;
  return own === 0 ? 'follow' : own === pieces.length ? 'custom' : 'mixed';
}

/** Undo-label names of the fields (the panel's own words). */
const FIELD_NAME: Record<LookSection, Record<string, string>> = { cut: { skill: 'Skill' }, glue: { type: 'Stuck down with' } };
const fieldName = (section: LookSection, field: string): string => FIELD_NAME[section][field] ?? `${section} ${field}`;

/** Removes one stored look value from a draft layer (and its section when that leaves it empty). */
function clearStored(l: { look: Record<string, unknown> }, section: LookSection, field: string): void {
  const sec = l.look[section] as Record<string, unknown> | undefined;
  if (!sec || sec[field] === undefined) return;
  delete sec[field];
  if (!Object.keys(sec).length) delete l.look[section];
}

/**
 * Makes the pieces `ids` follow the default for a look field (follow: the stored value is deleted) or go custom
 * (each piece stores its CURRENT effective value, so nothing visibly changes; a piece that already has its own keeps
 * it). One undo step, labelled "Skill: follow the default" / "Skill: custom".
 */
export function setFollow<S extends LookSection>(ids: readonly ID[], section: S, field: LookField<S>, follow: boolean): void {
  const project = st().project;
  const f = field as string;
  const targets = project.layers.filter((l) => ids.includes(l.id) && followsPieceDefaults(l.kind));
  if (!targets.length) return;
  const values = new Map<ID, unknown>();
  if (follow) {
    if (!targets.some((l) => stored(l, section, f) !== undefined)) return; // (a no-op recipe would still make an undo step)
  } else {
    for (const l of targets) if (stored(l, section, f) === undefined) values.set(l.id, (effectiveLookOf(project, l)[section] as unknown as Record<string, unknown>)[f]);
    if (!values.size) return;
  }
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.includes(l.id) || !followsPieceDefaults(l.kind)) continue;
        if (follow) clearStored(l as unknown as { look: Record<string, unknown> }, section, f);
        else if (values.has(l.id)) {
          const sec = ((l.look as Record<string, unknown>)[section] ??= {}) as Record<string, unknown>;
          sec[f] = values.get(l.id);
        }
      }
      if (f === 'skill') quickHandFollows(project, d);
    },
    { label: `${fieldName(section, f)}: ${follow ? 'follow the default' : 'custom'}` },
  );
}

/**
 * "Fix in place": the pieces `ids` that are Loose are stuck down with what a piece follows: the owner's default glue, else
 * the style's own for their kind (so they change with the style). Only when that would leave them Loose do they get a glue
 * of their own (the style's, else a plain glue stick). Already stuck pieces are left alone. A sticker slips a little as it is
 * laid (sticker/laySlip.ts; God-like not at all). One undo step. Returns how many pieces were fixed.
 */
export function fixInPlace(ids: readonly ID[]): number {
  const project = st().project;
  const targets = project.layers.filter((l) => ids.includes(l.id) && followsPieceDefaults(l.kind) && effectiveLookOf(project, l).glue.type === 'none');
  if (!targets.length) return 0;
  const now = Date.now();
  // where each sticker ends up (the place is in the key: laying it again is a new slip, not the same one once more)
  const laid = new Map<ID, Layer['transform']>();
  for (const l of targets) {
    if (!('sticker' in l) || !l.sticker) continue;
    const { x, y } = l.transform;
    laid.set(l.id, laidTransform(l.transform, `${l.id}@${Math.round(x)},${Math.round(y)}`, placingSkill(effectiveLookOf(project, l), project.pieceDefaults?.tasks, l.look.cut?.skill), project.canvas.dpi));
  }
  // the glue of its own a piece needs (undefined: it follows)
  const fix = new Map<ID, GlueTypeId | undefined>();
  for (const l of targets) {
    const following = { ...l, gluedAt: now, look: { ...l.look, glue: { ...l.look.glue, type: undefined } } } as Layer;
    const own = styleDefaultOf(project.styleId, 'glueType', l.kind);
    fix.set(l.id, effectiveLookOf(project, following).glue.type !== 'none' ? undefined : own === 'none' ? 'glue-stick' : own);
  }
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!fix.has(l.id)) continue;
        l.gluedAt = now;
        l.transform = laid.get(l.id) ?? l.transform;
        clearStored(l as unknown as { look: Record<string, unknown> }, 'glue', 'type');
        const t = fix.get(l.id);
        if (t !== undefined) (((l.look as Record<string, unknown>).glue ??= {}) as Record<string, unknown>).type = t;
      }
    },
    { label: fix.size === 1 ? 'Fix in place' : `Fix ${fix.size} pieces in place` },
  );
  return fix.size;
}

/** The other way: the pieces `ids` become Loose again (a dry fit). One undo step. Returns how many pieces changed. */
export function loosen(ids: readonly ID[]): number {
  const project = st().project;
  const targets = project.layers.filter((l) => ids.includes(l.id) && followsPieceDefaults(l.kind) && effectiveLookOf(project, l).glue.type !== 'none');
  if (!targets.length) return 0;
  const set = new Set(targets.map((l) => l.id));
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!set.has(l.id)) continue;
        const sec = ((l.look as Record<string, unknown>).glue ??= {}) as Record<string, unknown>;
        sec.type = 'none';
        delete l.gluedAt;
      }
    },
    { label: set.size === 1 ? 'Make loose' : `Make ${set.size} pieces loose` },
  );
  return set.size;
}

/** How many pieces (image, text, shape) have their own value of a look field. */
export function ownCount<S extends LookSection>(project: Pick<Project, 'layers'>, section: S, field: LookField<S>): number {
  return project.layers.filter((l) => followsPieceDefaults(l.kind) && stored(l, section, field as string) !== undefined).length;
}

/**
 * "Make them follow": clears the own value of that one field on every piece (image, text, shape). One undo step, no
 * change (and no step) when no piece has one. Returns how many pieces were changed.
 */
export function makePiecesFollow<S extends LookSection>(section: S, field: LookField<S>): number {
  const n = ownCount(st().project, section, field);
  if (!n) return 0;
  const f = field as string;
  const before = st().project;
  st().updateProject(
    (d) => {
      for (const l of d.layers) if (followsPieceDefaults(l.kind)) clearStored(l as unknown as { look: Record<string, unknown> }, section, f);
      if (f === 'skill') quickHandFollows(before, d);
    },
    { label: `${fieldName(section, f)}: every piece follows the default` },
  );
  return n;
}
