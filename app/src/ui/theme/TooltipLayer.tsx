/**
 * Sticky-note tooltips for every element with a `title` (or `data-tip`) attribute, app-wide,
 * so other modules get themed tooltips without any API change. While a note is shown the
 * native title is parked in data-pk-title (so the browser's grey tooltip does not appear too).
 * OWNER: UI theme agent.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { setClosing, useExit } from '../kit/useExit';

interface Tip {
  text: string;
  x: number;
  y: number;
  below: boolean;
  rot: number;
}

const DELAY = 450;

function findTipTarget(el: EventTarget | null): HTMLElement | null {
  let n = el as HTMLElement | null;
  while (n && n !== document.body) {
    if (n.nodeType === 1) {
      if (n.classList?.contains('pk-no-tip')) return null;
      if (n.hasAttribute('data-tip') || (n.hasAttribute('title') && n.getAttribute('title')) || n.hasAttribute('data-pk-title')) return n;
    }
    n = n.parentElement;
  }
  return null;
}

function tipText(el: HTMLElement): string {
  return el.getAttribute('data-tip') ?? el.getAttribute('title') ?? el.getAttribute('data-pk-title') ?? '';
}

function park(el: HTMLElement): string {
  const t = tipText(el);
  if (el.hasAttribute('title')) {
    el.setAttribute('data-pk-title', el.getAttribute('title') ?? '');
    el.removeAttribute('title');
  }
  return t;
}

function unpark(el: HTMLElement | null) {
  if (!el) return;
  const t = el.getAttribute('data-pk-title');
  if (t != null) {
    if (!el.hasAttribute('title')) el.setAttribute('title', t);
    el.removeAttribute('data-pk-title');
  }
}

export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const cur = useRef<HTMLElement | null>(null);
  const timer = useRef<number>(0);
  const noteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hide = () => {
      window.clearTimeout(timer.current);
      unpark(cur.current);
      cur.current = null;
      setTip(null);
    };
    /**
     * Show the note for `t` after the delay. Hover parks the native title at once, so the browser
     * tooltip never starts its own timer. Keyboard focus leaves the title in place: browsers show
     * no title tooltip on focus, and a screen reader may be reading it as the name right now.
     */
    const showFor = (t: HTMLElement | null, viaFocus: boolean) => {
      if (t === cur.current) {
        if (t && !viaFocus) park(t); // the mouse came over a note shown for focus
        return;
      }
      hide();
      if (!t) return;
      cur.current = t;
      const text = viaFocus ? tipText(t) : park(t);
      if (!text.trim()) return;
      timer.current = window.setTimeout(() => {
        if (cur.current !== t || !t.isConnected) return;
        const r = t.getBoundingClientRect();
        const below = r.bottom + 70 < window.innerHeight;
        let seed = 0;
        for (let i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) | 0;
        setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below, rot: ((Math.abs(seed) % 7) - 3) * 0.45 });
      }, DELAY);
    };
    // after a click no note comes back until the mouse really moves: the page often changes under a still pointer,
    // and the new note would lie on the button below the one just pressed
    let pressed: { x: number; y: number } | null = null;
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (pressed && Math.abs(e.clientX - pressed.x) < 3 && Math.abs(e.clientY - pressed.y) < 3) return;
      pressed = null;
      showFor(findTipTarget(e.target), false);
    };
    const leaveWindow = (e: PointerEvent) => {
      if (!e.relatedTarget) hide();
    };
    // hints also show on keyboard focus; a click that focuses a text box shows none
    let keyboard = false;
    const down = (e: PointerEvent) => {
      keyboard = false;
      pressed = { x: e.clientX, y: e.clientY };
      hide();
    };
    const focusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (keyboard && t?.matches?.(':focus-visible')) showFor(findTipTarget(t), true);
    };
    const focusOut = (e: FocusEvent) => {
      const c = cur.current;
      if (c && (e.target === c || c.contains(e.target as Node))) hide();
    };
    // Tab and Shift move to the next note (focusin); any other key hides it
    const keyHide = (e: KeyboardEvent) => {
      keyboard = true;
      if (e.key !== 'Tab' && e.key !== 'Shift') hide();
    };
    document.addEventListener('pointerover', over, true);
    document.addEventListener('pointerout', leaveWindow, true);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', keyHide, true);
    document.addEventListener('focusin', focusIn, true);
    document.addEventListener('focusout', focusOut, true);
    document.addEventListener('wheel', hide, { capture: true, passive: true });
    window.addEventListener('blur', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', over, true);
      document.removeEventListener('pointerout', leaveWindow, true);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', keyHide, true);
      document.removeEventListener('focusin', focusIn, true);
      document.removeEventListener('focusout', focusOut, true);
      document.removeEventListener('wheel', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  // keep the note on screen
  useEffect(() => {
    const n = noteRef.current;
    if (!n || !tip) return;
    const r = n.getBoundingClientRect();
    let dx = 0;
    if (r.left < 6) dx = 6 - r.left;
    if (r.right > window.innerWidth - 6) dx = window.innerWidth - 6 - r.right;
    if (dx) n.style.marginLeft = `${dx}px`;
  }, [tip]);

  // UI-31/33: a hidden note fades out (inert) instead of vanishing; it keeps the last note's text and place while it does
  const lastTip = useRef<Tip | null>(null);
  if (tip) lastTip.current = tip;
  const { mounted, closing } = useExit(!!tip);
  useLayoutEffect(() => {
    setClosing(noteRef.current, closing);
  }, [closing, mounted]);
  const shown = tip ?? (mounted ? lastTip.current : null);
  if (!shown) return null;
  return (
    <div
      ref={noteRef}
      className={`pk-tooltip ${shown.below ? 'is-below' : 'is-above'}`}
      style={{ left: shown.x, top: shown.y, ['--rot' as string]: `${shown.rot}deg` }}
      role="tooltip"
    >
      <span className="pk-tooltip-paper" aria-hidden />
      <span className="pk-tooltip-text">{shown.text}</span>
    </div>
  );
}
