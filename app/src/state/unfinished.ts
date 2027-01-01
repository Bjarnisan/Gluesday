/**
 * Edits of the card that were made already but are still being worked out beside the page (a burn: burn/actions.ts). For everybody else such an edit
 * is done: whoever changes the card, takes a step back, opens another one or saves calls `finishNow` first, and then it is worked out here and
 * now and written, in the order the edits were made. So nothing can come in between, and it is as if the page had waited all along.
 *
 * The store does so before every edit and every step. And because much reads the card first and changes it afterwards, so does any press of the
 * hand or a key, and leaving the page, before whatever answers to it. Only what is marked `data-unfinished-ok` can be pressed meanwhile: the
 * match itself ("all": with what is in it), and the card and the handles round a piece ("card": nothing else that lies over it), where a press picks
 * a piece and reads nothing that such an edit changes.
 */

const open: { now: () => void; done: Promise<unknown> }[] = [];

const PRESSES = ['pointerdown', 'click', 'keydown', 'paste', 'cut', 'drop', 'beforeunload', 'pagehide', 'visibilitychange'];
const QUIET_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);
const mayWait = (e: Event): boolean => {
  if (e.type === 'visibilitychange') return document.visibilityState !== 'hidden';
  if (e.type === 'keydown') return QUIET_KEYS.has((e as KeyboardEvent).key);
  const to = e.target;
  if (!(to instanceof Element) || (e.type !== 'pointerdown' && e.type !== 'click')) return false;
  const at = to.closest('[data-unfinished-ok]'), how = at?.getAttribute('data-unfinished-ok');
  return how === 'all' || (how === 'card' && (to === at || to.matches('.viewport-canvas, [data-handle]')));
};
const onPress = (e: Event): void => {
  if (!mayWait(e)) finishNow();
};
function listen(): void {
  if (typeof window === 'undefined') return;
  for (const k of PRESSES) open.length ? window.addEventListener(k, onPress, true) : window.removeEventListener(k, onPress, true);
}

/** `now`: works the edit out at once and writes it. `done`: settles when it is written, whichever way. Returns what to call right before it is written. */
export function unfinished(now: () => void, done: Promise<unknown>): () => void {
  const it = { now, done };
  open.push(it);
  listen();
  return () => {
    const i = open.indexOf(it);
    if (i >= 0) open.splice(i, 1);
    listen();
  };
}

/** Is there one? */
export const anyUnfinished = (): boolean => open.length > 0;

/** Writes all of them, the oldest first. Costs nothing when there are none. */
export function finishNow(): void {
  if (!open.length) return;
  while (open.length) open.shift()!.now();
  listen();
}

/** Resolves when there are none left. */
export async function whenFinished(): Promise<void> {
  while (open.length) await open[open.length - 1].done.catch(() => {});
}
