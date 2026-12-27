/**
 * The desk's part of an edit, as the store calls it: `withDesk(prev, next)` inside `updateProject`. Holds what belongs to the
 * session and not to the card: which pieces are in the hand, what Ctrl+X is carrying, the mood, and the 'Let scraps pile up'
 * preference. Does not import the store.
 *
 * Recording is OFF until the app switches it on (`startDesk`, called by desk/ui/DeskLayer.tsx): the harness, the workers and
 * every test that builds a card without the app keep producing cards without a `desk` key.
 */
import type { ID, Project } from '../model/types';
import { lettingGo } from '../state/letGo';
import { moodFrom, MOOD_WINDOW_MS } from './discard';
import type { OutlineSource } from './piece';
import { recordDesk } from './record';

export const PILE_UP_KEY = 'gluesday.deskScraps';

let on = false;
let outlineOf: OutlineSource | undefined;
let picked: () => readonly ID[] = () => [];
let pileUp: boolean | null = null;

let hand: { card: ID; ids: Set<ID> } = { card: '', ids: new Set() };
let holding = false;
/** The pieces Ctrl+X took are waiting to be put back; `putting` while the paste that does it runs. */
let carrying = false;
let putting = false;
let deletes: number[] = [];

export interface DeskSession {
  outlineOf?: OutlineSource;
  picked?: () => readonly ID[];
}
/** Starts recording. Returns the way to stop. */
export function startDesk(s: DeskSession = {}): () => void {
  on = true;
  outlineOf = s.outlineOf;
  picked = s.picked ?? (() => []);
  return stopDesk;
}
export function stopDesk(): void {
  on = false;
  outlineOf = undefined;
  picked = () => [];
  hand = { card: '', ids: new Set() };
  holding = carrying = putting = false;
  deletes = [];
}

// ---- 'Let scraps pile up' (DOC-203): an app preference, on by default ---------------------------------------------------

const watchers = new Set<() => void>();
export function getPileUp(): boolean {
  if (pileUp !== null) return pileUp;
  try {
    return (typeof localStorage === 'undefined' ? null : localStorage.getItem(PILE_UP_KEY)) !== '0';
  } catch {
    return true;
  }
}
export function setPileUp(v: boolean): void {
  pileUp = v;
  try {
    localStorage.setItem(PILE_UP_KEY, v ? '1' : '0');
  } catch {
    /* kept for this session */
  }
  watchers.forEach((f) => f());
}
export function onPileUp(fn: () => void): () => void {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}

/** The app is running and scraps are let pile up: what a tool drops is written down. */
export const recording = (): boolean => on && getPileUp();

// ---- in the hand (DOC-199) ----------------------------------------------------------------------------------------------

/** The selection changed: whatever is not picked any more has been put down. */
export function handFollows(selection: readonly ID[]): void {
  if (!hand.ids.size) return;
  const sel = new Set(selection);
  hand = { ...hand, ids: new Set([...hand.ids].filter((id) => sel.has(id))) };
}
export const inHand = (id: ID): boolean => hand.ids.has(id);

/** Runs a copy, or Ctrl+X's delete (`cut`): then the pieces go into the hand and nothing is thrown on the desk. */
export function keepInHand<T>(cut: boolean, fn: () => T): T {
  holding = cut;
  try {
    return fn();
  } finally {
    holding = false;
    carrying = on && cut;
  }
}
/** Runs an edit whose leftovers are not scraps: what fire took is ash, not a piece to sweep up. */
export function burntAway<T>(fn: () => T): T {
  holding = true;
  try {
    return fn();
  } finally {
    holding = false;
  }
}

/** Runs a paste. The first one after Ctrl+X puts down what was in the hand: nothing new is cut. */
export function fromHand<T>(fn: () => T): T {
  putting = carrying;
  carrying = false;
  try {
    return fn();
  } finally {
    putting = false;
  }
}

/** Runs the edit that fetches a piece back from the desk: it arrives finished, nothing new is cut or dripped. */
export function fetching<T>(fn: () => T): T {
  putting = true;
  try {
    return fn();
  } finally {
    putting = false;
  }
}

/** `next` with whatever the edit left on the desk. Called by updateProject for every edit; the same object when nothing did. */
export function withDesk(prev: Project, next: Project, now: number = Date.now()): Project {
  if (!on || !getPileUp() || prev.layers === next.layers) return next;
  if (hand.card !== next.id) hand = { card: next.id, ids: new Set() };
  const off = lettingGo();
  if (off) return recordDesk(prev, next, { outlineOf, fell: off.letters }).project;
  deletes = deletes.filter((t) => now - t < MOOD_WINDOW_MS);
  const r = recordDesk(prev, next, {
    outlineOf, inHand: hand.ids, picked: new Set(picked()), hold: holding, held: putting,
    // (this delete counts too: it is the fifth one in a minute that is fed up)
    mood: moodFrom([...deletes, now], now),
  });
  if (r.discarded) deletes.push(now);
  r.cut.forEach((id) => hand.ids.add(id));
  return r.project;
}
