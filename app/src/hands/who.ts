/** The hands for a scene that may show them: loaded when the switch is on, never otherwise. Small: it may be used by what loads at the start. */
import { useStore } from '../state/store';
import { effectiveDefault } from '../state/pieceDefaults';
import type { Project } from '../model/types';
import type { Room, Who } from './hold';
import { handsWanted, useHands } from './settings';

/** Whose hands: the card's own skill level and its leading hand. */
export const whose = (project: Project = useStore.getState().project, skill = effectiveDefault(project, 'skill')): Who => ({ project, skill, card: useHands.getState().card, left: !!project.desk?.left });

/**
 * What of `module` is there when hands are wanted; the first call starts loading it. Null while there are no hands. A scene that starts with
 * hands waits for `ready()`; without hands that is null, and nothing waits.
 */
export function lazyHands<T>(module: () => Promise<T>): (() => T | null) & { ready(): Promise<unknown> | null } {
  let got: T | null = null, asked: Promise<unknown> | null = null;
  const load = (): Promise<unknown> => (asked ??= module().then((m) => (got = m), () => undefined)); // (decoration only)
  return Object.assign(() => (handsWanted() ? (void load(), got) : null), { ready: () => (handsWanted() && !got ? load() : null) });
}

/** A view over the card: its px per CSS px, where the card's corner is and how big one mm is (px of the view). */
export function roomOf(w: number, h: number, dpr: number, origin: readonly [number, number], ppm: number, project: Project = useStore.getState().project): Room {
  const mm = (px: number): number => (px * 25.4 * ppm) / project.canvas.dpi;
  return { w, h, mm: ppm, dpr, card: { x: origin[0], y: origin[1], w: mm(project.canvas.widthPx), h: mm(project.canvas.heightPx) } };
}
