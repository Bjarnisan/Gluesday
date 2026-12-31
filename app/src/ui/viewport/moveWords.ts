/**
 * The little sign by a stuck piece saying what moving it will cost (DOC-098), and what is said once it has (DOC-099,
 * DOC-103). Never in the way: it takes no clicks and makes no sound. What it says comes from state/moveCost.ts.
 */
import { create } from 'zustand';
import type { ID, PeelMark, Project } from '../../model/types';
import { AFTER_WORDS, COST_OF_MOVING, COST_WORDS, costOfMarks, moveCost, type MoveCost } from '../../state/moveCost';
import { useStore } from '../../state/store';
import { noteHasPlace } from '../panels/panelSlots';
import { toast } from '../project/overlays';

/** `again`: the arrow key waits for a second press. */
export interface Sign {
  cost: MoveCost;
  again?: boolean;
  /** A resize still inside the free band: the cost is what a big one would come to. */
  resize?: 'inside';
  /** A finger covers what is under it: the sign stands above the piece. */
  touch?: boolean;
}

export const useMoveSign = create<{ sign: Sign | null }>(() => ({ sign: null }));
export const showSign = (sign: Sign): void => useMoveSign.setState({ sign });
export const hideSign = (): void => {
  if (useMoveSign.getState().sign) useMoveSign.setState({ sign: null });
};
export const signText = (s: Sign): string => (s.resize ? `A big resize ${COST_OF_MOVING[s.cost]}` : `${COST_WORDS[s.cost]}${s.again ? ' · press again to move' : ''}`);

// ---- the arrow keys (DOC-095): the first press only says what it costs, a second one within 1.5 s moves ------------------

export const AGAIN_MS = 1500;
let armed: { key: string; until: number; past: number; free: boolean } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Whether this arrow press moves the pieces. False = it was the first press on a stuck piece: the sign is up. A key held
 * down does not count as the second press. Returns 'run' when a stuck piece is on its way (the presses are one run).
 */
export function arrowPress(project: Project, ids: readonly ID[], repeat: boolean, now: number = Date.now()): false | 'free' | 'run' {
  const found = moveCost(project, ids, now);
  if (!found) {
    disarm();
    return 'free';
  }
  const key = `${project.id}:${ids.join(',')}`;
  const past = useStore.getState().past.length;
  const same = armed && armed.key === key && now < armed.until && past >= armed.past; // (undone: ask again)
  if (!same) armed = { key, until: now + AGAIN_MS, past, free: false };
  else if (armed!.free || !repeat) armed = { key, until: now + AGAIN_MS, past, free: true };
  else return false;
  const go = armed!.free;
  showSign({ cost: found.cost, again: !go });
  clearTimeout(timer);
  timer = setTimeout(hideSign, AGAIN_MS);
  return go ? 'run' : false;
}

/** The piece has moved: an undo after this is noticed, and the next press asks again. */
export function arrowMoved(): void {
  if (armed) armed.past = useStore.getState().past.length;
}

export function disarm(): void {
  if (!armed) return;
  armed = null;
  clearTimeout(timer);
  hideSign();
}

// ---- afterwards ----------------------------------------------------------------------------------------------------

export const TEAR_NOTE_KEY = 'gluesday.tearNoteSeen';
export const TEAR_NOTE = 'That tore the card where the piece lay. Undo puts it back. To move without marks, choose “leaves no mark” under “Moving a stuck piece” at the bottom.';
/** Long enough to be read twice where it lies beside the card; over the card, in a narrow window, once and a little. */
export const TEAR_NOTE_MS = { beside: 12000, over: 8000 } as const;

let seen = false;
const tearNoteSeen = (): boolean => {
  try {
    return seen || localStorage.getItem(TEAR_NOTE_KEY) === '1';
  } catch {
    return seen;
  }
};
/** For tests. */
export function forgetTearNote(): void {
  seen = false;
  try {
    localStorage.removeItem(TEAR_NOTE_KEY);
  } catch {
    /* nothing kept */
  }
}

/** The first tear a person ever makes: one note, with the way back on a button. It goes when the card changes again. */
function firstTearNote(): void {
  if (tearNoteSeen()) return;
  seen = true;
  try {
    localStorage.setItem(TEAR_NOTE_KEY, '1');
  } catch {
    /* kept for this session */
  }
  const at = useStore.getState();
  let off: () => void = () => {};
  const close = toast(TEAR_NOTE, 'warn', noteHasPlace() ? TEAR_NOTE_MS.beside : TEAR_NOTE_MS.over, {
    label: 'Undo',
    onClick: () => {
      off();
      useStore.getState().undo();
    },
  }, { aside: true });
  off = useStore.subscribe((s) => {
    if (s.project.id === at.project.id && s.past === at.past) return;
    off();
    close();
  });
}

/**
 * A move has ended. `before` = the peel marks the card had when it began, `was` = what the sign said (null: nothing was
 * stuck). Says on the status line what happened, and the first time it tore, the note. `quietClean`: no new marks is only
 * worth saying when a stuck piece was expected to come off clean.
 */
export function tellMoveCost(before: readonly PeelMark[] | undefined, was: MoveCost | null): void {
  if (was === null) return;
  const s = useStore.getState();
  const had = new Set(before ?? []);
  const added = (s.project.peels ?? []).filter((m) => !had.has(m));
  if (!added.length && was !== 'clean') return;
  const cost = costOfMarks(added);
  s.setUi({ status: AFTER_WORDS[cost] });
  if (cost === 'tear') firstTearNote();
}
