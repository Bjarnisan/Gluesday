/**
 * The way from the straight-down view to the tilted one and back: the eye starts exactly where the straight-down view sees the card from, so
 * nothing on the desk jumps, and moves from there. Nothing moves before the first tilted picture is there (Ray traced needs a while for it).
 */
import { engine } from '../../engine/Engine';
import type { OrbitView } from '../../engine/renderModes';
import { ORBIT_START, useRenderMode } from '../../state/renderMode';
import { useStore } from '../../state/store';
import { prefersReducedMotion } from '../kit/useExit';
import { ORBIT_FOV } from '../pages/card3d/project';

const MOVE_MS = 480;
/** A slow picture must not hold the view for ever. */
const WAIT_MS = 6000;
const SLOW_MS = 150;

/** The straight-down view, as a tilted view that is not tilted. */
export function straightDown(v: { zoom: number; panX: number; panY: number; viewportW: number; viewportH: number }, c: { widthPx: number; heightPx: number; dpi: number }): OrbitView {
  const mm = 25.4 / c.dpi, half = Math.tan((ORBIT_FOV * Math.PI) / 360);
  // (project.ts eyeFrame: how far away the eye is at zoom 1, and how large a mm is seen from there)
  const dist = (0.56 * Math.hypot(c.widthPx * mm, c.heightPx * mm)) / half / Math.min(1, v.viewportW / v.viewportH);
  return {
    yawDeg: 0, tiltDeg: 0, zoom: ((v.zoom / mm) * 2 * half * dist) / v.viewportH,
    pan: [(v.panX + (c.widthPx * v.zoom) / 2) / v.viewportW - 0.5, (v.panY + (c.heightPx * v.zoom) / 2) / v.viewportH - 0.5],
  };
}

/** Between two views; `k` 0..1. */
export function between(a: OrbitView, b: OrbitView, k: number): OrbitView {
  const s = k * k * (3 - 2 * k), mix = (x: number, y: number): number => x + (y - x) * s;
  const pan = [0, 1].map((i) => mix(a.pan?.[i] ?? 0, b.pan?.[i] ?? 0)) as [number, number];
  const o = { gliding: true, yawDeg: mix(a.yawDeg, b.yawDeg), tiltDeg: mix(a.tiltDeg, b.tiltDeg), zoom: a.zoom * (b.zoom / a.zoom) ** s };
  return { ...o, pan };
}

let moving: { stop(): void } | null = null;
/** The hand takes over, or something else moves the eye. */
export const stopTilting = (): void => moving?.stop();

function move(from: OrbitView, to: OrbitView, wait: boolean, then?: () => void): void {
  stopTilting();
  const { setOrbit, setWaiting } = useRenderMode.getState(), asked = performance.now();
  let raf = 0, at = 0, k = 0, seen = !wait, since = asked, ticks = 0;
  // (the page has had its turn to hand over what lies on the desk, and a picture was drawn with it)
  const off = engine.onFrame(() => { seen ||= ticks > 2 && !!engine.getView().orbit && !useRenderMode.getState().deskComing && engine.pictureIsCurrent(); });
  const me = {
    stop() {
      cancelAnimationFrame(raf);
      off();
      setWaiting(false);
      engine.setInteracting(false);
      if (moving === me) moving = null;
    },
  };
  moving = me;
  setWaiting(wait);
  setOrbit({ ...from, gliding: true });
  engine.setInteracting(true);
  const tick = (now: number): void => {
    if (!useRenderMode.getState().orbit) return me.stop(); // (the renderer was changed)
    if (++ticks === 3) engine.requestRender();
    if (!seen && now - asked < WAIT_MS) at = since = now;
    // (a renderer that needs a while for each picture gets fewer places to draw it from)
    else if (k === 0 || engine.pictureIsCurrent() || now - since > SLOW_MS) {
      since = now;
      if (useRenderMode.getState().waiting) setWaiting(false);
      // (a long frame is not made up for: that would be a jump)
      k = Math.min(1, k + Math.min(80, Math.max(0, now - (at || now))) / MOVE_MS);
      at = now;
      setOrbit(k < 1 ? between(from, to, k) : to);
      // (asked for before the next turn is: then that turn finds the picture drawn. The page itself asks later, and every second frame was lost)
      engine.requestRender();
      if (k >= 1) return me.stop(), then?.();
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

const flatNow = (): OrbitView | null => {
  const v = engine.getView(), p = engine.getProject(), ui = useStore.getState().ui;
  return p && v.viewportW > 0 && v.viewportH > 0 ? straightDown({ ...v, zoom: ui.zoom, panX: ui.panX, panY: ui.panY }, p.canvas) : null;
};

export function tiltCard(): void {
  const { status, setOrbit } = useRenderMode.getState(), from = status.canOrbit && !prefersReducedMotion() ? flatNow() : null;
  if (from) move(from, { ...ORBIT_START }, true);
  else setOrbit({ ...ORBIT_START });
}

export function layCardFlat(): void {
  const { orbit, status, setOrbit } = useRenderMode.getState(), to = status.canOrbit && !prefersReducedMotion() ? flatNow() : null;
  if (orbit && to) move(orbit, to, false, () => setOrbit(null));
  else {
    stopTilting();
    setOrbit(null);
  }
}
