/**
 * The door wired to the app (App.tsx installs it once). The same door as the paper cat's (cat/door.ts) with its own times.
 * While the switch is off there is no door at all; the child itself (./visit) is loaded the first time it comes.
 */
import { useStore } from '../state/store';
import { useMenuUi } from '../ui/menus/menuStore';
import { useDraw } from '../ui/viewport/drawStore';
import { useToolPrefs } from '../ui/panels/toolPrefs';
import { blocked } from '../cat/install';
import { createDoor, type Door, type DoorTimes } from '../cat/door';
import { useSibling } from './choice';

export const SIBLING_TIMES: DoorTimes = {
  // the first time soon after switching on, so that it can be met; after that, long pauses
  firstMs: [25_000, 35_000],
  againMs: [3 * 60_000, 6 * 60_000],
  quietMs: 25_000,
  retryMs: 3_000,
  prepareLeadMs: 0,
};

/** Is something being typed, drawn or poured? Then it does not come. */
function working(): boolean {
  const a = document.activeElement as HTMLElement | null;
  const typing = !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes((a as HTMLInputElement).type)));
  return typing || useDraw.getState().on || !!useToolPrefs.getState().glitterBusy;
}

export const siblingBusy = (): boolean =>
  blocked() || !!useMenuUi.getState().openMenu || working() || !!document.querySelector('[data-testid="paper-cat"]') || Date.now() < useSibling.getState().awayUntil;

export function installSibling(): () => void {
  let door: Door | null = null;
  /** After a visit it waits for you to have done something: a card left alone for an hour is not filled up. */
  let touched = true;
  let last = 0;
  let madeAtStart = 0;
  let at: [number, number] | null = null;

  const open = (): void => {
    if (door) return;
    touched = true;
    last = 0;
    door = createDoor(
      {
        now: () => Date.now(),
        random: Math.random,
        welcome: () => useSibling.getState().on,
        // (reduced motion does not keep it away: the visit itself then holds still)
        reducedMotion: () => false,
        busy: (invited) => (!invited && !touched) || siblingBusy(),
        lastVisit: {
          get: () => last,
          set: (t) => {
            touched = false;
            // (interrupted before it made anything: it may try again in a minute)
            last = useSibling.getState().fresh.length > madeAtStart ? t : t - SIBLING_TIMES.againMs[0] + 60_000;
          },
        },
        visit: (o) => {
          madeAtStart = useSibling.getState().fresh.length;
          return import('./visit')
            .then((m) => m.visit(o))
            .then((v) => {
              // (nothing to do here: it does not ask again until you have done something)
              if (!v) touched = false;
              return v;
            });
        },
        prepare: async () => {},
      },
      SIBLING_TIMES,
    );
    door.arm();
    // for tests and for looking at it: __gluesdaySibling.callNow() in a DEV build
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gluesdaySibling = door;
  };
  const shut = (): void => {
    door?.dispose();
    door = null;
  };

  const input = (): void => {
    touched = true;
    door?.input();
  };
  const move = (e: Event): void => {
    const p = e as PointerEvent;
    if (at && Math.hypot(p.clientX - at[0], p.clientY - at[1]) < 4) return;
    at = [p.clientX, p.clientY];
    input();
  };
  const down = (): void => {
    touched = true;
    door?.held(true);
  };
  const up = (): void => door?.held(false);
  const heard: [string, (e: Event) => void][] = [
    ['keydown', input],
    ['wheel', input],
    ['pointermove', move],
    ['pointerdown', down],
    ['pointerup', up],
    ['pointercancel', up],
    ['blur', up],
    ['dragenter', down],
    ['dragover', down],
    ['dragend', up],
    ['drop', up],
  ];
  const quiet = { capture: true, passive: true } as const;
  heard.forEach(([type, f]) => window.addEventListener(type, f, quiet));
  const off = useSibling.subscribe((s, was) => {
    if (s.on !== was.on) s.on ? open() : shut();
    else if (s.awayUntil !== was.awayUntil && s.awayUntil) door?.sendAway(), door?.arm();
  });
  // another card: what it made on the last one is not asked about here
  const offCard = useStore.subscribe((s, was) => {
    if (s.loaded !== was.loaded) useSibling.setState({ fresh: [] });
  });
  if (useSibling.getState().on) open();

  return () => {
    heard.forEach(([type, f]) => window.removeEventListener(type, f, quiet));
    off();
    offCard();
    shut();
  };
}
