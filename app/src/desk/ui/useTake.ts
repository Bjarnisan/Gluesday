/**
 * Picking a thrown-away piece up off the desk with the pointer and dragging it back onto the card. Listens on the viewport
 * ahead of its own handlers, and only acts when the press is on the bare canvas, with the Select tool, on a scrap that can
 * come back: everywhere else the viewport pans, draws boxes and picks pieces as before. Escape, or letting go off the card,
 * leaves the scrap where it lay.
 */
import { useEffect, type MutableRefObject, type RefObject } from 'react';
import { engine } from '../../engine/Engine';
import { useStore } from '../../state/store';
import { placedRings } from '../scene';
import { takeable } from '../putBack';
import type { DeskScene, PlacedScrap } from '../types';
import { putBack } from './actions';

/** The scrap in the hand: where its middle is now, card mm. */
export interface Held {
  key: string;
  x: number;
  y: number;
}

export const HINT = 'Drag it onto the card to glue it down';
const HELD_HINT = 'Let go on the card. Escape cancels';

const inside = (ring: readonly (readonly [number, number])[], x: number, y: number): boolean => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
};

export function useTake(canvas: RefObject<HTMLCanvasElement | null>, held: MutableRefObject<Held | null>, sceneNow: () => DeskScene, on: boolean, repaint: () => void): void {
  useEffect(() => {
    const box = canvas.current?.parentElement;
    if (!box || !on) return;
    /** Held down on a scrap: where on it (mm from its middle). */
    let grip: { id: number; scrap: PlacedScrap; dx: number; dy: number; moved: boolean; sx: number; sy: number } | null = null;
    let hinting = false, before = '', space = false;

    const at = (e: PointerEvent): [number, number] => {
      const r = box.getBoundingClientRect(), { ui, project } = useStore.getState();
      const k = (ui.zoom * project.canvas.dpi) / 25.4;
      return [(e.clientX - r.left - ui.panX) / k, (e.clientY - r.top - ui.panY) / k];
    };
    /** The scrap under the pointer that can be taken, if the press would reach the card's own canvas. */
    const under = (e: PointerEvent): PlacedScrap | null => {
      const { ui, project } = useStore.getState();
      const t = e.target as Element;
      if (space || ui.tool !== 'select' || ui.dialog || !(t === box || t.classList.contains('viewport-canvas'))) return null;
      const [x, y] = at(e);
      const scene = sceneNow();
      if (x >= 0 && y >= 0 && x <= scene.card.w && y <= scene.card.h) return null;
      const k = project.canvas.dpi / 25.4;
      if (engine.hitTest(x * k, y * k)) return null; // (a piece that sticks out over the edge is picked first)
      for (let i = scene.scraps.length - 1; i >= 0; i--) {
        const s = scene.scraps[i];
        const ring = placedRings(s)[0];
        if (ring && inside(ring, x, y)) return takeable(project, s) ? s : null;
      }
      return null;
    };
    const hint = (text: string | null): void => {
      const ui = useStore.getState().ui;
      if (text) {
        if (!hinting) before = ui.status ?? '';
        hinting = true;
        if (ui.status !== text) useStore.getState().setUi({ status: text });
      } else if (hinting) {
        hinting = false;
        if (ui.status === HINT || ui.status === HELD_HINT) useStore.getState().setUi({ status: before });
      }
    };
    const mark = (v: 'can' | 'holds' | null): void => {
      if (v) box.setAttribute('data-desk-take', v);
      else box.removeAttribute('data-desk-take');
    };
    const drop = (): void => {
      if (grip && box.hasPointerCapture?.(grip.id)) box.releasePointerCapture(grip.id);
      grip = null;
      held.current = null;
      mark(null);
      repaint();
    };

    const down = (e: PointerEvent): void => {
      if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = under(e);
      if (!s) return;
      e.stopPropagation();
      e.preventDefault();
      const [x, y] = at(e);
      grip = { id: e.pointerId, scrap: s, dx: s.x - x, dy: s.y - y, moved: false, sx: e.clientX, sy: e.clientY };
      box.setPointerCapture?.(e.pointerId);
      useStore.getState().select([]);
    };
    const move = (e: PointerEvent): void => {
      if (!grip) {
        const s = !e.buttons && under(e);
        mark(s ? 'can' : null);
        hint(s ? HINT : null);
        return;
      }
      e.stopPropagation();
      if (!grip.moved && Math.hypot(e.clientX - grip.sx, e.clientY - grip.sy) < 4) return;
      grip.moved = true;
      const [x, y] = at(e);
      held.current = { key: grip.scrap.key, x: x + grip.dx, y: y + grip.dy };
      mark('holds');
      hint(HELD_HINT);
      repaint();
    };
    const up = (e: PointerEvent): void => {
      if (!grip) return;
      e.stopPropagation();
      const h = grip.moved ? held.current : null;
      const scene = sceneNow();
      const onCard = !!h && h.x > 0 && h.y > 0 && h.x < scene.card.w && h.y < scene.card.h;
      hint(null);
      if (h && onCard) putBack(h.key, [h.x, h.y]);
      else if (h) useStore.getState().setUi({ status: 'Left on the desk' });
      drop();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.code === 'Space') space = e.type === 'keydown';
      if (e.type === 'keydown' && e.key === 'Escape' && grip) {
        e.stopPropagation();
        e.preventDefault();
        hint(null);
        useStore.getState().setUi({ status: 'Left on the desk' });
        drop();
      }
    };
    const leave = (): void => {
      if (grip) return;
      mark(null);
      hint(null);
    };

    box.addEventListener('pointerdown', down, true);
    box.addEventListener('pointermove', move, true);
    box.addEventListener('pointerup', up, true);
    box.addEventListener('pointercancel', drop, true);
    box.addEventListener('pointerleave', leave);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    return () => {
      drop();
      box.removeEventListener('pointerdown', down, true);
      box.removeEventListener('pointermove', move, true);
      box.removeEventListener('pointerup', up, true);
      box.removeEventListener('pointercancel', drop, true);
      box.removeEventListener('pointerleave', leave);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', key, true);
    };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
}
