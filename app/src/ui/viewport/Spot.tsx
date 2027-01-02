/**
 * What goes along with a drag: a sign beside the hand or a piece (viewport.css .vp-sign-at), the outline of a piece (Overlay.tsx), at x, y px of
 * the viewport.
 *
 * A `left` or a `transform` that changes makes the browser put the whole page together anew, a third of every picture of a drag. What an
 * animation moves it only moves. So two animations that stand still hold it, one across and one down, and each is set to the time at which it is
 * where the thing has to be: by whole px of the screen, or its words would blur on the way. Once it lies still it is laid there by `left` and
 * `top`, to the fraction of a px, and the animations hold it at 0.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** From -FAR to FAR px, a ms for each px. */
const FAR = 20000;
/** So long after its last step a thing that is moved lies still. */
export const STILL_MS = 120;

/** (not in a page of the tests) */
export const canHold = (): boolean => typeof Element !== 'undefined' && typeof Element.prototype?.animate === 'function';

/** The nearest place that is a whole px of the screen. */
export const wholePx = (v: number): number => { const k = window.devicePixelRatio || 1; return Math.round(v * k) / k; };

interface Held { across: Animation; down: Animation; /** Where it was laid last. */ left: number; top: number }

/** `sheet`: a sheet of marks as large as the viewport, which is moved by whole px only. */
export function Spot({ x, y, sheet, children }: { x: number; y: number; sheet?: boolean; children: ReactNode }) {
  const ref = useRef<(HTMLDivElement & SVGSVGElement) | null>(null), held = useRef<Held | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lay = (left: number, top: number): void => void Object.assign(el.style, { left: `${left}px`, top: `${top}px` });
    if (!canHold()) return lay(x, y);
    const first = !held.current, hold = (frames: Keyframe[]): Animation => { const a = el.animate(frames, { duration: 2 * FAR, fill: 'both' }); a.pause(); return a; };
    const h = (held.current ??= { across: hold([{ transform: `translateX(${-FAR}px)` }, { transform: `translateX(${FAR}px)` }]), down: hold([{ translate: `0 ${-FAR}px` }, { translate: `0 ${FAR}px` }]), left: 0, top: 0 });
    const go = (): void => {
      h.across.currentTime = wholePx(x - h.left) + FAR;
      h.down.currentTime = wholePx(y - h.top) + FAR;
    };
    const still = (): void => {
      [h.left, h.top] = [x, y];
      lay(x, y);
      go();
    };
    if (sheet) return go();
    if (first) return still();
    go();
    const t = setTimeout(still, STILL_MS);
    return () => clearTimeout(t);
  }, [x, y, sheet]);
  useLayoutEffect(() => () => {
    held.current?.across.cancel();
    held.current?.down.cancel();
    held.current = null;
  }, []);
  return sheet ? <svg ref={ref} className="vp-overlay vp-carried" width="100%" height="100%">{children}</svg> : <div ref={ref} className="vp-sign-at">{children}</div>;
}
