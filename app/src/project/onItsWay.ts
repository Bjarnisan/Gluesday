/**
 * A card was said yes to ("Restore", "Open it") and is not on the screen yet. Until it is, the page does nothing but that.
 *
 * At a start much waits for the first picture: the files that the start did without (util/later.tsx) and the closed panes on the right (RightPanel).
 * Where that picture is the empty card, there before the press, all of it fell between the press and the card, and the empty card itself was still
 * drawn then, for nobody: 0.2 to 0.25 s (NFR-207). While the question stands all of that goes on; the press stops it.
 *
 * Not where the drawing programs are made for the first time: there the card waits for its drawing programs, seconds, and the order of things is another (NFR-199).
 */
import { programsKept } from '../render/screenShown';

/** Longer than this nobody waits for a card (one that cannot be drawn, a helper that does not answer). */
export const LONGEST_MS = 15_000;
/** So long the first picture of all waits for the card: a helper that is slow must not leave the place empty. */
export const FIRST_PICTURE_MS = 1000;

let now: { from: string; at: number } | null = null;

/** The press. `from`: the card on the screen. */
export function cardComes(from: string): void {
  if (programsKept()) now = { from, at: performance.now() };
}

/** A whole picture of this card is on the screen. */
export function cardSeen(id: string | undefined): void {
  if (now && id !== undefined && id !== now.from) now = null;
}

/** The opening has ended, and this is the card now: still the one from before when nothing came of it. */
export function openingEnded(id: string): void {
  if (now?.from === id) now = null;
}

export const onItsWay = (): boolean => !!now && performance.now() - now.at < LONGEST_MS;

/** When it was known that a question about a card is about to be asked; null: none is, or it stands there. */
let asking: number | null = null;
/** "Unsaved work found!" or "Open your last card?" is about to come: it is not to stand behind the picture of the empty card (0.1 to 0.15 s). */
export const questionComes = (): void => void (programsKept() && (asking ??= performance.now()));
/** The question says so itself, once it has been painted. */
export const questionThere = (): void => void (asking = null);

/** Nothing has been drawn yet, and what could be is an empty card: does that wait? */
export const firstPictureWaits = (): boolean => [now?.at, asking].some((t) => typeof t === 'number' && performance.now() - t < FIRST_PICTURE_MS);
