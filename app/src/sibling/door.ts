/**
 * When it comes: the paper cat's door (cat/door.ts) with the sibling's own times and rules. No window or document here, so
 * that the waiting can be tested.
 */
import { createDoor, type Door, type DoorTimes } from '../cat/door';
import type { Visit, VisitOptions } from '../cat/visit';
import type { ID } from '../model/types';
import { useSibling } from './choice';

export const SIBLING_TIMES: DoorTimes = {
  // the first time soon after switching on, so that it can be met; after that, long pauses
  firstMs: [25_000, 35_000],
  againMs: [3 * 60_000, 6 * 60_000],
  quietMs: 25_000,
  retryMs: 3_000,
  prepareLeadMs: 0,
};

/** A piece you have picked and touched this recently is still being worked on. */
export const PICKED_MS = 60_000;
export const stillOnIt = (selection: readonly ID[], touchedAt: number, now: number): boolean => selection.length > 0 && now - touchedAt < PICKED_MS;

export interface SiblingDoorDeps {
  now(): number;
  random(): number;
  /** A dialog, typing, a drag, the cat, a piece in hand... */
  busy(): boolean;
  visit(o: VisitOptions): Promise<Visit | null>;
}

export function createSiblingDoor(deps: SiblingDoorDeps): Door {
  /** After a visit it waits for you to have done something: a card left alone for an hour is not filled up. */
  let touched = true;
  let last = 0;
  let madeAtStart = 0;
  const made = (): number => useSibling.getState().fresh.length;
  const door = createDoor(
    {
      now: deps.now,
      random: deps.random,
      welcome: () => useSibling.getState().on,
      // (reduced motion does not keep it away: the visit itself then holds still)
      reducedMotion: () => false,
      // ("Not now" keeps it away whoever asks)
      busy: (invited) => (!invited && !touched) || deps.now() < useSibling.getState().awayUntil || deps.busy(),
      lastVisit: {
        get: () => last,
        set: (t) => {
          touched = false;
          // (interrupted before it made anything: it may try again in a minute)
          last = made() > madeAtStart ? t : t - SIBLING_TIMES.againMs[0] + 60_000;
        },
      },
      visit: (o) => {
        madeAtStart = made();
        return deps.visit(o).then((v) => {
          // (nothing to do here: it does not ask again until you have done something)
          if (!v) touched = false;
          return v;
        });
      },
      prepare: async () => {},
    },
    SIBLING_TIMES,
  );
  return {
    ...door,
    input() {
      touched = true;
      door.input();
    },
    held(on: boolean) {
      if (on) touched = true;
      door.held(on);
    },
  };
}
