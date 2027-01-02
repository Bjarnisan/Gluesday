/**
 * What lies far from sight in the properties is not painted while a hand types in them, pulls a slider or drags a piece.
 *
 * The browser puts the painted parts of the WHOLE page together anew for every letter (a caret that moves is enough), and asks all of them what is
 * under the pointer. The properties of one piece are ten sheets of cut paper with some four hundred such parts, and three of the ten can be seen:
 * at a quarter of the speed the others took a third of every picture. So while the hand is at work they are left out (`[data-away]` in
 * panels.css), each as tall as it was. As soon as the hand rests (the button let go, the pointer moved, the field left, a second and a half without a
 * key) they come back, the nearest first and one at a time: all at once it stopped the page for a tenth of a second there. At once comes what
 * the panel is rolled near to, and everything for the Tab key, which looks for the next field.
 */

import { afterPaint } from '../../util/afterPaint';

/** Nearer than this (px) to what can be seen nothing is left out: as far as a sheet may move up in one picture. */
const NEAR = 200;
/** What comes back at once when the panel rolls: as far as a turn of the wheel or two. */
const ROLL = 1200;
/** So long after the last key the hand rests. */
const REST_MS = 1500;
/** From one sheet that comes back to the next. */
const NEXT_MS = 40;
const FIELDS = 'textarea, input, [contenteditable]';

let now: () => void = () => {};
/** Everything is back at once: for who gives the focus to a field (one that is left out cannot take it). */
export const allInSight = (): void => now();

/** Looks after the panel; returns how to stop. */
export function outOfSight(panel: HTMLElement): () => void {
  /** From the nearest to the furthest. */
  let away: HTMLElement[] = [], near: IntersectionObserver | null = null, pane: Element | null = null, pressed = false;
  let rest: ReturnType<typeof setTimeout> | undefined, next: ReturnType<typeof setTimeout> | undefined, begin: (() => void) | undefined;

  const show = (l: readonly Element[]): void => {
    for (const e of l as readonly HTMLElement[]) {
      near?.unobserve(e);
      e.removeAttribute('data-away');
      e.style.containIntrinsicBlockSize = '';
    }
    away = away.filter((e) => !l.includes(e));
    if (away.length) return;
    near?.disconnect();
    near = null;
  };
  /** How far (px) something lies from what can be seen. */
  const farOff = (e: Element, seen: DOMRect): number => { const r = e.getBoundingClientRect(); return Math.max(0, seen.top - r.bottom, r.top - seen.bottom); };
  /** The hand rests: one after the other. */
  const back = (): void => {
    clearTimeout(rest);
    begin?.();
    begin = undefined;
    if (!away.length || next) return;
    next = setTimeout(() => {
      next = undefined;
      show(away.slice(0, 1));
      back();
    }, NEXT_MS);
  };
  const backNow = (within = Infinity): void => {
    if (away.length && pane) {
      const seen = pane.getBoundingClientRect();
      show(within === Infinity ? away : away.filter((e) => farOff(e, seen) < within));
    }
    back();
  };
  const hide = (): void => {
    pane = panel.querySelector('.rp-props');
    if (!pane || typeof IntersectionObserver === 'undefined') return;
    const seen = pane.getBoundingClientRect(), far: [HTMLElement, number, number][] = [];
    const look = (within: Iterable<Element>): void => {
      for (const e of within) {
        if (away.includes(e as HTMLElement)) continue;
        const r = e.getBoundingClientRect(), off = farOff(e, seen);
        // (a wrapper without a box of its own, ui/level: what is in it)
        if (!r.height && !r.width) look(e.children);
        // (never what has the focus: it would lose it)
        else if (e.contains(document.activeElement)) continue;
        else if (off > NEAR) {
          // (above what is seen only whole sheets: the margins of rows and notes run into each other, and no longer where one is left out; all below
          // them would move by those few px)
          if (r.top > seen.bottom || e.matches('.pk-panel')) far.push([e as HTMLElement, off, r.height]);
        }
        // (a tall sheet that is seen in part: its rows)
        else if (r.bottom > seen.bottom + NEAR) for (const body of e.querySelectorAll(':scope > .pk-panel-body')) look(body.children);
      }
    };
    look(pane.querySelectorAll('.pp > *'));
    if (!far.length) return;
    near ??= new IntersectionObserver((l) => show(l.filter((e) => e.isIntersecting).map((e) => e.target)), { root: pane, rootMargin: `${NEAR}px 0px` });
    // (all of them are measured before the first is changed)
    const edges = far.map(([e]) => { const s = getComputedStyle(e); return [s.paddingTop, s.paddingBottom, s.borderTopWidth, s.borderBottomWidth].reduce((a, v) => a + (parseFloat(v) || 0), 0); });
    far.forEach(([e, , height], i) => {
      e.style.containIntrinsicBlockSize = `${height - edges[i]}px`;
      e.setAttribute('data-away', '');
      near!.observe(e);
    });
    const had = new Map(far.map(([e, off]) => [e, off]));
    away = [...away, ...had.keys()].sort((a, b) => (had.get(a) ?? farOff(a, seen)) - (had.get(b) ?? farOff(b, seen)));
  };

  /** The hand is at work: behind the picture of its first step, which has enough to do. */
  const work = (): void => {
    if (away.length && !next) return;
    clearTimeout(next);
    next = undefined;
    begin ??= afterPaint(() => {
      begin = undefined;
      hide();
    });
  };

  const inProps = (at: Element | null): boolean => !!at?.closest?.('.rp-props');
  const on = (e: Event): void => {
    const at = e.target as Element | null;
    if (e.type === 'pointerdown') {
      back();
      pressed = !!at?.closest?.('.viewport') || (inProps(at) && !!at?.matches('input[type=range]'));
    } else if (e.type === 'pointermove') {
      const p = e as PointerEvent;
      if (p.buttons && pressed) work();
      // (the browser sends a move of its own when something moved under a pointer that rests)
      else if (p.movementX || p.movementY) back();
    } else if (e.type === 'keydown') {
      if ((e as KeyboardEvent).key === 'Tab') return backNow();
      if (!inProps(at) || !at?.matches(FIELDS)) return back();
      work();
      clearTimeout(rest);
      rest = setTimeout(back, REST_MS);
    } else if (e.type === 'wheel' || e.type === 'scroll') {
      // (not a long text that rolls in its own field)
      if (e.type === 'wheel' ? inProps(at) : at === pane) backNow(ROLL);
    } else {
      if (e.type === 'pointerup' || e.type === 'pointercancel') pressed = false;
      back();
    }
  };
  const kinds = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'keydown', 'wheel', 'scroll', 'focusout', 'blur', 'resize'] as const;
  for (const k of kinds) window.addEventListener(k, on, { capture: true, passive: true });
  const all = (): void => backNow();
  now = all;
  return () => {
    if (now === all) now = () => {};
    backNow();
    clearTimeout(rest);
    clearTimeout(next);
    show(away);
    for (const k of kinds) window.removeEventListener(k, on, { capture: true });
  };
}
