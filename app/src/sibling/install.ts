/**
 * The door wired to the app (App.tsx installs it once). While the switch is off there is no door at all; the child itself
 * (./visit) is loaded the first time it comes.
 */
import { useStore } from '../state/store';
import { useMenuUi } from '../ui/menus/menuStore';
import { useDraw } from '../ui/viewport/drawStore';
import { useToolPrefs } from '../ui/panels/toolPrefs';
import { blocked } from '../cat/install';
import type { Door } from '../cat/door';
import { useSibling } from './choice';
import { createSiblingDoor, stillOnIt } from './door';

/** When you last picked, changed or pressed on what you have selected. */
let pickedAt = 0;

/** Is something being typed, drawn or poured? Then it does not come. */
function working(): boolean {
  const a = document.activeElement as HTMLElement | null;
  const typing = !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes((a as HTMLInputElement).type)));
  return typing || useDraw.getState().on || !!useToolPrefs.getState().glitterBusy;
}

export const siblingBusy = (): boolean =>
  blocked() || !!useMenuUi.getState().openMenu || working() || !!document.querySelector('[data-testid="paper-cat"]') || stillOnIt(useStore.getState().selection, pickedAt, Date.now());

export function installSibling(): () => void {
  let door: Door | null = null;
  let at: [number, number] | null = null;

  const open = (): void => {
    if (door) return;
    door = createSiblingDoor({ now: () => Date.now(), random: Math.random, busy: siblingBusy, visit: (o) => import('./visit').then((m) => m.visit(o)) });
    door.arm();
    // for tests and for looking at it: __gluesdaySibling.callNow() in a DEV build
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gluesdaySibling = door;
  };
  const shut = (): void => {
    door?.dispose();
    door = null;
  };

  const input = (): void => door?.input();
  const move = (e: Event): void => {
    const p = e as PointerEvent;
    if (at && Math.hypot(p.clientX - at[0], p.clientY - at[1]) < 4) return;
    at = [p.clientX, p.clientY];
    input();
  };
  const down = (e: Event): void => {
    if ((e.target as Element | null)?.closest?.('[data-testid="viewport"]') && useStore.getState().selection.length) pickedAt = Date.now();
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
  const offCard = useStore.subscribe((s, was) => {
    // another card: what it made on the last one is not asked about here
    if (s.loaded !== was.loaded) {
      pickedAt = 0;
      useSibling.setState({ fresh: [] });
    } else if (s.selection !== was.selection) pickedAt = Date.now();
    else if (s.project !== was.project && s.selection.length) {
      const changed = s.selection.some((id) => s.project.layers.find((l) => l.id === id) !== was.project.layers.find((l) => l.id === id));
      if (changed) pickedAt = Date.now();
    }
  });
  if (useSibling.getState().on) open();

  return () => {
    heard.forEach(([type, f]) => window.removeEventListener(type, f, quiet));
    off();
    offCard();
    shut();
  };
}
