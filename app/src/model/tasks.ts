/**
 * The card maker, task by task (SKL-02): one overall skill (Project.pieceDefaults.skill, or the style's own) and, for who
 * wants it, a level of its own per task (Project.pieceDefaults.tasks). A task with no level of its own follows the overall
 * one, so a card with none is made exactly as it always was.
 *
 * Which task changes what:
 *   cutting    how pictures and shapes are cut out (look.cut.skill of those pieces)
 *   lettering  how letters are set, cut and drawn (look.cut.skill of text pieces)
 *   gluing     glue on the pieces: how much, how messy, lifted corners, and glue drawn from now on
 *   taping     tape laid from now on
 *   placing    how straight pieces are laid down from now on (nothing on the card moves)
 *   tidiness   marks a hand leaves: fingerprints, knocked corners, tears on peeling, the desk
 *   materials  the grade of paper: thickness, evenness, how well the home printer did, curl
 *
 * A skill set by hand on a piece is that piece's skill for every task (SKL-14).
 *
 * Pure; imports types only (model/look.ts and model/pieceDefaults.ts import this file).
 */
import type { LayerKind, PieceLook, TaskChannel, TaskLevels } from './types';

export interface TaskInfo {
  id: TaskChannel;
  name: string;
  /** What moving it changes, for the tooltip. */
  what: string;
}

/** In the order the faders are listed: what shows most first. */
export const TASKS_OF_THE_MAKER: readonly TaskInfo[] = [
  { id: 'cutting', name: 'Cutting', what: 'How pictures and shapes are cut out: wobbles, notches, uneven margins.' },
  { id: 'gluing', name: 'Gluing', what: 'How much glue, how much of it shows round the edges, corners that lift. Glue you draw from now on too.' },
  { id: 'lettering', name: 'Lettering', what: 'How the letters are lined up and cut.' },
  { id: 'materials', name: 'Materials', what: 'How good the paper and the printer are: thin and cloudy or thick and even, a streaky or a clean print.' },
  { id: 'tidiness', name: 'Tidiness', what: 'Fingerprints, knocked corners, torn fibres where something was peeled off, the state of the desk.' },
  { id: 'taping', name: 'Taping', what: 'Tape you lay from now on. Tape already on the card stays as it is.' },
  { id: 'placing', name: 'Placing', what: 'How straight pieces are laid from now on. Nothing already on the card moves.' },
];

/** A fader let go this close to the overall level follows it again (SKL-09). */
export const FOLLOW_SNAP = 0.04;

const IDS: ReadonlySet<string> = new Set(TASKS_OF_THE_MAKER.map((t) => t.id));

/**
 * Validates the levels of a file: known tasks with finite numbers, clamped to 0..1 and rounded to two decimals; nothing
 * left gives undefined. An already canonical object comes back as it is.
 */
export function normalizeTaskLevels(raw: unknown): TaskLevels | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: TaskLevels = {};
  let same = true;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!IDS.has(k) || typeof v !== 'number' || !Number.isFinite(v)) {
      same = false;
      continue;
    }
    const n = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    if (n !== v) same = false;
    out[k as TaskChannel] = n;
  }
  if (!Object.keys(out).length) return undefined;
  return same ? (raw as TaskLevels) : out;
}

/** The task whose level cuts a piece of this kind: letters are lettering, everything else is cutting. */
export const cutTaskOf = (kind: LayerKind): 'cutting' | 'lettering' => (kind === 'text' ? 'lettering' : 'cutting');

/** The skill of a task's hand on a built look: the task's own level when the card gives it one, else the piece's skill. */
export const handSkill = (look: PieceLook, task: 'gluing' | 'tidiness' | 'materials'): number => look.hands?.[task] ?? look.cut.skill;

/** How well a piece that is there already is laid down again: its own skill, else the placing level, else its skill. */
export const placingSkill = (look: PieceLook, levels: TaskLevels | undefined, own: number | undefined): number => own ?? levels?.placing ?? look.cut.skill;

/**
 * The task levels laid on a piece's look. `look.cut.skill` is what the piece would have with no levels (the overall one);
 * a piece with its own skill is left alone. Returns `look` itself when nothing changes.
 */
export function applyTaskLevels(look: PieceLook, levels: TaskLevels | undefined, kind: LayerKind, ownSkill: boolean): PieceLook {
  if (!levels || ownSkill) return look;
  const overall = look.cut.skill;
  const skill = levels[cutTaskOf(kind)] ?? overall;
  const hands: NonNullable<PieceLook['hands']> = {};
  for (const task of ['gluing', 'tidiness', 'materials'] as const) {
    const v = levels[task] ?? overall;
    if (v !== skill) hands[task] = v;
  }
  if (skill === overall && !Object.keys(hands).length) return look;
  const out: PieceLook = { ...look, cut: skill === overall ? look.cut : { ...look.cut, skill } };
  if (Object.keys(hands).length) out.hands = hands;
  return out;
}
