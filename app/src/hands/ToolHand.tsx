/**
 * View > Show hands, while somebody glues, draws or pours: the hand that holds the tool, on a canvas over the card. The pointer does the
 * work and the hand follows it; it takes no click and changes nothing. Loaded only when the switch is on.
 */
import { useEffect, useRef } from 'react';
import type { Pt } from '../motion/handMotion';
import { useRenderMode } from '../state/renderMode';
import { useStore } from '../state/store';
import { useToolPrefs } from '../ui/panels/toolPrefs';
import { useDraw } from '../ui/viewport/drawStore';
import { inHand, PointerHand } from './atPointer';
import { handsOf } from './cut';
import { paintTool } from './hold';
import { handsWanted } from './settings';
import { roomOf, whose } from './who';

/** What lies over the card and is not the card. */
const UI = '.vp-ui, .draw-bar, button, input, [role="toolbar"], [role="menu"]';

export default function ToolHand() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, box = canvas?.parentElement, x = canvas?.getContext('2d');
    if (!canvas || !box || !x) return;
    let hand: PointerHand | null = null, raf = 0;
    const dpr = (): number => Math.min(window.devicePixelRatio || 1, 1.5);
    const at = (e: PointerEvent): Pt => {
      const r = box.getBoundingClientRect();
      return [(e.clientX - r.left) * dpr(), (e.clientY - r.top) * dpr()];
    };
    const now = (): number => performance.now();

    const draw = (): void => {
      raf = 0;
      const t = now();
      if (!hand || hand.over(t) || !handsWanted()) {
        hand = null;
        canvas.style.display = 'none';
        canvas.width = canvas.height = 1;
        return;
      }
      const w = Math.round(box.clientWidth * dpr()), h = Math.round(box.clientHeight * dpr());
      if (canvas.width !== w || canvas.height !== h) (canvas.width = w), (canvas.height = h);
      canvas.style.display = 'block';
      const { ui, project } = useStore.getState();
      const room = roomOf(w, h, dpr(), [ui.panX * dpr(), ui.panY * dpr()], (ui.zoom * dpr() * project.canvas.dpi) / 25.4);
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, w, h);
      const p = hand.pose(t);
      paintTool(x, whose(), room, hand.what.tool, hand.what.colour, p.tip, p);
      raf = requestAnimationFrame(draw);
    };
    const start = (): void => void (raf ||= requestAnimationFrame(draw));

    const down = (e: PointerEvent): void => {
      if (e.button !== 0 || !handsWanted() || useRenderMode.getState().orbit || box.classList.contains('is-space') || (e.target as Element).closest(UI)) return hand?.leave(now());
      const what = inHand(useStore.getState().ui, useToolPrefs.getState(), useDraw.getState());
      if (!what) return hand?.leave(now());
      if (hand && !hand.over(now()) && hand.what.tool === what.tool && hand.what.colour === what.colour) hand.press(at(e), now());
      else hand = new PointerHand(what, at(e), now(), dpr());
      start();
    };
    const move = (e: PointerEvent): void => {
      if (!hand) return;
      if (!e.buttons && (e.target as Element).closest(UI)) return hand.leave(now());
      hand.move(at(e));
    };
    const up = (): void => hand?.release(now());
    const leave = (): void => hand?.leave(now());

    box.addEventListener('pointerdown', down, true);
    box.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    box.addEventListener('pointerleave', leave);
    // (cut before it is needed, so that the first stroke does not wait for it)
    const idle = window.setTimeout(() => {
      const h = whose();
      handsOf('grip', h.left, h.project, h.skill, h.card);
    }, 400);
    return () => {
      window.clearTimeout(idle);
      cancelAnimationFrame(raf);
      box.removeEventListener('pointerdown', down, true);
      box.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      box.removeEventListener('pointerleave', leave);
    };
  }, []);
  return <canvas ref={ref} width={1} height={1} aria-hidden="true" data-testid="tool-hand" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'none', pointerEvents: 'none', zIndex: 5 }} />;
}
