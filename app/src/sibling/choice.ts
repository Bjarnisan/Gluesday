/**
 * The little sibling's switch and what it has just made. The switch is remembered on this computer (never in the card) and is
 * OFF unless turned on. Small: this loads with the app.
 */
import { create } from 'zustand';
import { useStore } from '../state/store';
import { allLayers } from '../model/pages';
import type { ID, Project } from '../model/types';

export const SIBLING_KEY = 'gluesday.sibling';

export const SIBLING_TEXT = {
  heading: 'Little sibling',
  on: 'Little sibling may help',
  onHint: 'When you sit still for a while, a small child cut out of paper may reach onto the desk and add a thing or two to your card, very badly. It goes as soon as you move. Remembered on this computer',
  takeOff: 'Take off what it made',
  takeOffHint: 'Removes every piece your little sibling added to this card, and nothing of yours. One Undo brings them back',
  coming: 'Your little sibling will come when you sit still for a while.',
  gone: 'Your little sibling has gone to play somewhere else.',
  nothing: 'Your little sibling has not made anything on this card.',
  group: 'From your little sibling',
  noRoom: 'Your little sibling found no empty spot on this card.',
  noteTitle:'Your little sibling made',
  keep: 'Keep it',
  keepHint: 'It stays on your card. View > Little sibling can still take it off later',
  off: 'Take it off',
  offHint: 'Removes what it just made; your own things are not touched',
  notNow: 'Not now',
  notNowHint: 'Leaves this as it is and keeps your little sibling away for half an hour',
} as const;

/** How long "Not now" keeps it away. */
export const NOT_NOW_MS = 30 * 60_000;

export interface SiblingState {
  on: boolean;
  /** Pieces it added since you last answered the note. */
  fresh: ID[];
  /** It stays away until then. */
  awayUntil: number;
}

const read = (): boolean => {
  try {
    return localStorage.getItem(SIBLING_KEY) === '1';
  } catch {
    return false;
  }
};

export const useSibling = create<SiblingState>(() => ({ on: read(), fresh: [], awayUntil: 0 }));

export function setSibling(on: boolean): void {
  useSibling.setState({ on, awayUntil: 0 });
  try {
    localStorage.setItem(SIBLING_KEY, on ? '1' : '0');
  } catch {
    /* kept for this session */
  }
}

export const siblingPieces = (p: Project): ID[] => p.layers.filter((l) => l.sibling === 1).map((l) => l.id);

/** Removes these pieces of its (all of them when none are named) in one step, leaving your own things and no glue marks. */
export function takeOffSibling(ids?: readonly ID[]): number {
  const st = useStore.getState();
  const theirs = new Set(siblingPieces(st.project));
  const gone = new Set((ids ?? [...theirs]).filter((id) => theirs.has(id)));
  useSibling.setState((s) => ({ fresh: s.fresh.filter((id) => !gone.has(id)) }));
  if (!gone.size) return 0;
  const { peels, desk } = st.project;
  const deposits = st.project.layers.flatMap((l) => (l.kind === 'glitter' && gone.has(l.id) && l.depositId ? [l.depositId] : []));
  st.updateProject(
    (d) => {
      d.layers = d.layers.filter((l) => !gone.has(l.id));
      // (its glitter is in layers of its own, so its records can go with them, unless a copy of yours still uses one)
      for (const dep of deposits) if (!allLayers(d).some((l) => l.kind === 'glitter' && l.depositId === dep)) delete d.assets[dep];
    },
    { label: "Take off your sibling's things" },
  );
  // (a child's piece comes off again without leaving a mark on your card, and goes back in its own pocket, not on your desk)
  useStore.getState().updateProject(
    (d) => {
      d.peels = peels;
      d.desk = desk;
    },
    { noHistory: true },
  );
  const now = useStore.getState();
  now.select(now.selection.filter((id) => !gone.has(id)));
  return gone.size;
}

export const keepSibling = (): void => useSibling.setState({ fresh: [] });

export function notNow(): void {
  useSibling.setState({ fresh: [], awayUntil: Date.now() + NOT_NOW_MS });
}
