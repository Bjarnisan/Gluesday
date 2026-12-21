/**
 * The hand cursor drawn as a sprite that shakes with the skill (SKL-60/62): at most +-1.5 px, driven by
 * requestAnimationFrame ONLY while the pointer moves, off under reduced motion and at God-like. Until the first pointer
 * move the CSS cursor (set by the Viewport) stays; the sprite then reports itself engaged and the Viewport hides the CSS
 * cursor. It is an indicator: clicks still land on the real pointer.
 */
import { useEffect, useRef } from 'react';
import { handSpecForTool, handSpriteActive, handSpriteOffset, HAND_SPRITE_IDLE_MS } from './handCursor';

export const prefersReducedMotion = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function HandSprite(props: { host: React.RefObject<HTMLElement | null>; tool: string; skill: number; seed: number; onEngaged: (on: boolean) => void }) {
  const { host, tool, skill, seed, onEngaged } = props;
  const img = useRef<HTMLImageElement>(null);
  const spec = handSpecForTool(tool, skill);
  const on = !!spec && handSpriteActive(skill, prefersReducedMotion());
  useEffect(() => {
    const el = host.current;
    const sprite = img.current;
    if (!on || !spec || !el || !sprite) return;
    let x = 0;
    let y = 0;
    let lastMove = 0;
    let raf = 0;
    let engaged = false;
    const draw = (now: number) => {
      raf = 0;
      const o = handSpriteOffset(skill, now / 1000, seed);
      sprite.style.transform = `translate(${x - spec.hotspot[0] + o.dx}px, ${y - spec.hotspot[1] + o.dy}px)`;
      if (now - lastMove < HAND_SPRITE_IDLE_MS) raf = requestAnimationFrame(draw);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      x = e.clientX - r.left;
      y = e.clientY - r.top;
      lastMove = performance.now();
      sprite.style.visibility = 'visible';
      if (!engaged) {
        engaged = true;
        onEngaged(true);
      }
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const leave = () => {
      sprite.style.visibility = 'hidden';
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      if (raf) cancelAnimationFrame(raf);
      if (engaged) onEngaged(false);
    };
  }, [on, spec?.dataUri, skill, seed, host, onEngaged]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on || !spec) return null;
  return (
    <img
      ref={img}
      className="vp-hand-sprite"
      src={spec.dataUri}
      width={spec.size}
      height={spec.size}
      alt=""
      draggable={false}
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', visibility: 'hidden', zIndex: 30 }}
    />
  );
}
