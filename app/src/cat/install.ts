/** The door wired to the app (App.tsx installs it once). */
import { useStore } from '../state/store';
import { useRenderMode } from '../state/renderMode';
import { useMenuUi } from '../ui/menus/menuStore';
import { useCardView } from '../ui/pages/card3d/cardView';
import { prefersReducedMotion } from '../ui/kit/useExit';
import { CAT_TEXT, useCat } from './choice';
import { createDoor, type Door } from './door';
import { onStage } from '../alive/choice';

const LAST_KEY = 'gluesday.catLast';
/** Anything that lies over the desk and wants the person's attention. */
export const MODAL = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';

/** A dialog, a save or an export, or the card turned in space: no cat. */
export function blocked(): boolean {
  const ui = useStore.getState().ui;
  return onStage.alive || !!ui.dialog || !!ui.busy || !!useMenuUi.getState().local || !!useRenderMode.getState().orbit || !!useCardView.getState().pose || !!document.querySelector(MODAL) || document.hidden;
}

let door: Door | null = null;

/** Is the cat on the desk just now? (The card does not come alive under its nose.) */
export const catVisiting = (): boolean => !!door?.visiting();

export function installCat(): () => void {
  const mine = createDoor({
    now: () => Date.now(),
    random: Math.random,
    welcome: () => useCat.getState().welcome,
    reducedMotion: prefersReducedMotion,
    // (never at the same time as the little sibling's hand)
    busy: (invited) => blocked() || !!document.querySelector('[data-testid="sibling-hand"]') || (!invited && !!useMenuUi.getState().openMenu),
    lastVisit: {
      get: () => {
        try {
          return Number(localStorage.getItem(LAST_KEY)) || 0;
        } catch {
          return 0;
        }
      },
      set: (t) => {
        try {
          localStorage.setItem(LAST_KEY, String(t));
        } catch {
          /* this session only */
        }
      },
    },
    visit: (o) => import('./visit').then((m) => m.visit(o)),
    prepare: (quiet) => import('./visit').then((m) => m.prepare(quiet)),
  });
  door = mine;

  const quiet = { capture: true, passive: true } as const;
  const touched = (): void => mine.input();
  const down = (): void => mine.held(true);
  const up = (): void => mine.held(false);
  const heard: [string, () => void][] = [
    ['keydown', touched],
    ['wheel', touched],
    ['pointerdown', down],
    ['pointerup', up],
    ['pointercancel', up],
    ['blur', up],
    // a file or picture dragged in from outside
    ['dragenter', down],
    ['dragover', down],
    ['dragend', up],
    ['drop', up],
  ];
  heard.forEach(([type, f]) => window.addEventListener(type, f, quiet));
  const offChoice = useCat.subscribe((s, was) => {
    if (s.welcome === was.welcome) return;
    if (s.welcome) return mine.arm();
    mine.sendAway();
    useStore.getState().setUi({ status: CAT_TEXT.away });
  });
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  calm?.addEventListener?.('change', mine.arm);
  mine.arm();
  // for tests and for looking at it: __gluesdayCat.come() in a DEV build
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gluesdayCat = mine;

  return () => {
    heard.forEach(([type, f]) => window.removeEventListener(type, f, quiet));
    offChoice();
    calm?.removeEventListener?.('change', mine.arm);
    mine.dispose();
    if (door === mine) door = null;
  };
}

/** View > Call the cat now. */
export async function callCat(): Promise<void> {
  const st = () => useStore.getState();
  st().setUi({ status: CAT_TEXT.coming });
  const r = await door?.callNow();
  if (r === 'no-room' || r === 'busy') st().setUi({ status: r === 'busy' ? CAT_TEXT.busy : CAT_TEXT.noRoom });
  else if (st().ui.status === CAT_TEXT.coming) st().setUi({ status: 'Ready' });
}
