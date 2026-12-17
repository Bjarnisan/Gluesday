/**
 * Sticky-note tooltips for every element with a `title` (or `data-tip`) attribute, app-wide,
 * so other modules get themed tooltips without any API change. While a note is shown the
 * native title is parked in data-pk-title (so the browser's grey tooltip does not appear too).
 * OWNER: UI theme agent.
 */
import { useEffect, useRef, useState } from 'react';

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

function park(el: HTMLElement): string {
  const t = el.getAttribute('data-tip') ?? el.getAttribute('title') ?? el.getAttribute('data-pk-title') ?? '';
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
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const t = findTipTarget(e.target);
      if (t === cur.current) return;
      hide();
      if (!t) return;
      cur.current = t;
      // park the native title immediately so the browser tooltip never starts its own timer
      const text = park(t);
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
    const leaveWindow = (e: PointerEvent) => {
      if (!e.relatedTarget) hide();
    };
    document.addEventListener('pointerover', over, true);
    document.addEventListener('pointerout', leaveWindow, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    document.addEventListener('wheel', hide, { capture: true, passive: true });
    window.addEventListener('blur', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', over, true);
      document.removeEventListener('pointerout', leaveWindow, true);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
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

  if (!tip) return null;
  return (
    <div
      ref={noteRef}
      className={`pk-tooltip ${tip.below ? 'is-below' : 'is-above'}`}
      style={{ left: tip.x, top: tip.y, ['--rot' as string]: `${tip.rot}deg` }}
      role="tooltip"
    >
      <span className="pk-tooltip-paper" aria-hidden />
      <span className="pk-tooltip-text">{tip.text}</span>
    </div>
  );
}
