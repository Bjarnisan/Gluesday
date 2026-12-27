/**
 * Piece defaults: the owner's card-wide skill and "stuck down with" (docs/PIECE_DEFAULTS.md). Pure; imports only model
 * files. The data type is PieceDefaults (model/types.ts), stored as Project.pieceDefaults.
 *
 * Where it is read: resolveLook (model/look.ts) applies it, for layer kinds image, text and shape only, after the
 * style's per-kind look and before the piece's own overrides. Tape and glue layers have neither a skill nor a
 * "stuck down with": they never read it.
 */
import { GLUE_TYPES, getGlueType } from './glues';
import { getStyle } from './styles';
import { normalizeTaskLevels } from './tasks';
import type { GlueTypeId, LayerKind, LookOverrides, PieceDefaults, PieceLook, TaskChannel } from './types';

/** The fields a project default can set, in the order the Style tab lists them. */
export type PieceDefaultField = Exclude<keyof PieceDefaults, 'dryStart' | 'tasks'>;
export const PIECE_DEFAULT_FIELDS: readonly PieceDefaultField[] = ['skill', 'glueType'];

/** Where each default lives inside a piece's look (the section and key of look.cut.skill and look.glue.type). */
export const PIECE_DEFAULT_LOOK = {
  skill: { section: 'cut', key: 'skill' },
  glueType: { section: 'glue', key: 'type' },
} as const satisfies Record<PieceDefaultField, { section: 'cut' | 'glue'; key: string }>;

/** The layer kinds that follow the defaults (tape strips and glue smears do not). */
export const DEFAULT_FOLLOWING_KINDS: readonly LayerKind[] = ['image', 'text', 'shape'];
export const followsPieceDefaults = (kind: LayerKind): boolean => kind === 'image' || kind === 'text' || kind === 'shape';

/** The skill slider's step (ui/panels/LookSections.tsx Skill: step 0.01): a stored default is rounded to it. */
export const SKILL_STEP = 0.01;
/** Clamped to 0..1 and rounded to the slider's step as two exact decimals (0.29 not 0.29000000000000004). */
const canonSkill = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

const GLUE_IDS: ReadonlySet<string> = new Set(GLUE_TYPES.map((g) => g.id));
const KNOWN_KEYS: ReadonlySet<string> = new Set([...PIECE_DEFAULT_FIELDS, 'dryStart', 'tasks']);

const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Validates an untrusted value (project.json): skill must be a finite number (clamped to 0..1 and rounded to two
 * decimals, the slider's step), an unknown glue id is dropped, unknown keys are dropped, an empty result is
 * undefined (never an empty object). When the value is already canonical the SAME object comes back, so a second
 * pass changes nothing (and an immer state keeps its identity).
 */
export function normalizePieceDefaults(raw: unknown): PieceDefaults | undefined {
  if (!isPlain(raw)) return undefined;
  let skill: number | undefined;
  if (typeof raw.skill === 'number' && Number.isFinite(raw.skill)) skill = canonSkill(raw.skill);
  const glueType = typeof raw.glueType === 'string' && GLUE_IDS.has(raw.glueType) ? (raw.glueType as GlueTypeId) : undefined;
  const dryStart = raw.dryStart === true ? true : undefined;
  const tasks = normalizeTaskLevels(raw.tasks);
  if (skill === undefined && glueType === undefined && dryStart === undefined && tasks === undefined) return undefined;
  const keys = Object.keys(raw);
  const canonical = keys.every((k) => KNOWN_KEYS.has(k) && raw[k] !== undefined) && raw.skill === skill && raw.glueType === glueType && raw.dryStart === dryStart && raw.tasks === tasks;
  if (canonical) return raw as PieceDefaults;
  const out: PieceDefaults = {};
  if (skill !== undefined) out.skill = skill;
  if (glueType !== undefined) out.glueType = glueType;
  if (dryStart) out.dryStart = true;
  if (tasks) out.tasks = tasks;
  return out;
}

/** True when the owner chose at least one field (`dryStart` is the card's starting state, not a choice). */
export function hasPieceDefaults(d: PieceDefaults | undefined): d is PieceDefaults {
  return !!d && (d.skill !== undefined || d.glueType !== undefined || d.tasks !== undefined);
}

/**
 * The style's own value of a default field, for display ("The style's own: Weekend crafter"): without `kind` the
 * style's base look, with `kind` the base look plus that kind's per-kind look (what a piece of that kind gets from the
 * style alone). Unknown style ids give the default style, as getStyle does.
 */
export function styleDefaultOf(styleId: string, field: 'skill', kind?: LayerKind): number;
export function styleDefaultOf(styleId: string, field: 'glueType', kind?: LayerKind): GlueTypeId;
export function styleDefaultOf(styleId: string, field: PieceDefaultField, kind?: LayerKind): number | GlueTypeId;
export function styleDefaultOf(styleId: string, field: PieceDefaultField, kind?: LayerKind): number | GlueTypeId {
  const s = getStyle(styleId);
  const o: LookOverrides | undefined = kind ? s.lookByKind?.[kind] : undefined;
  if (field === 'skill') return o?.cut?.skill ?? s.look.cut.skill;
  return o?.glue?.type ?? s.look.glue.type;
}

/** The level of one task on this card: its own when it has one, else the card's skill, else the style's (model/tasks.ts). */
export function taskLevel(p: { styleId: string; pieceDefaults?: PieceDefaults }, task: TaskChannel): number {
  return p.pieceDefaults?.tasks?.[task] ?? p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill');
}

/**
 * Whether the style gives pieces of the three following kinds different values of this field (for example the
 * Diorama's shapes use foam pads under a glue stick: the Style tab can say "varies by kind" next to the style's own
 * value). A project default overrides all of them.
 */
export function styleDefaultVariesByKind(styleId: string, field: PieceDefaultField): boolean {
  const base = styleDefaultOf(styleId, field);
  return DEFAULT_FOLLOWING_KINDS.some((k) => styleDefaultOf(styleId, field, k) !== base);
}

/** Display name of a glue type id ("Glue stick"). */
export const glueTypeName = (id: GlueTypeId): string => getGlueType(id).name;

/**
 * The project defaults laid over a piece's look (only cut.skill and glue.type). `look` is the style's look including the
 * per-kind values; the piece's own overrides go on top AFTER this (model/look.ts). Returns `look` itself when `d` sets
 * nothing or changes nothing. On a card that started as a dry fit, a piece that was never fixed in place (`fixed`) is
 * Loose unless the owner chose a glue for every piece.
 */
export function applyPieceDefaults(look: PieceLook, d: PieceDefaults | undefined, fixed = false): PieceLook {
  if (!d) return look;
  const skill = d.skill !== undefined && d.skill !== look.cut.skill ? d.skill : undefined;
  const glue = d.glueType ?? (d.dryStart && !fixed ? 'none' : undefined);
  const type = glue !== undefined && glue !== look.glue.type ? glue : undefined;
  if (skill === undefined && type === undefined) return look;
  return {
    cut: skill === undefined ? look.cut : { ...look.cut, skill },
    paper: look.paper,
    glue: type === undefined ? look.glue : { ...look.glue, type },
  };
}

/**
 * A font's look suggestion without the fields the project default sets: a project default is the owner's explicit
 * choice and beats the font (precedence: piece, project default, font, style per kind, style). Today no font suggests
 * a skill or a glue type (tested), so this is a safety net; fonts/common.ts withDefaults and the panel's effectiveLook
 * (ui/panels/layerOps.ts) both go through it, so the panel never shows something the builder does not use.
 */
export function withoutDefaultedFields(fontLook: LookOverrides | undefined, d: PieceDefaults | undefined): LookOverrides | undefined {
  if (!fontLook || !d) return fontLook;
  const dropSkill = d.skill !== undefined && fontLook.cut?.skill !== undefined;
  const dropType = d.glueType !== undefined && fontLook.glue?.type !== undefined;
  if (!dropSkill && !dropType) return fontLook;
  const out: LookOverrides = { ...fontLook };
  if (dropSkill) {
    const { skill: _s, ...cut } = fontLook.cut!;
    out.cut = cut;
  }
  if (dropType) {
    const { type: _t, ...glue } = fontLook.glue!;
    out.glue = glue;
  }
  return out;
}

