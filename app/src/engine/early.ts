/**
 * The drawing programs of a new browser take seconds to make, and "How do you want to start?" is on screen before there is any card view:
 * they are begun behind that question, on a canvas of its own. The view that is chosen takes that canvas over, with all that is made.
 */
import { useRenderMode } from '../state/renderMode';
import { engine } from './Engine';
import { DEFAULT_RENDER_MODE } from './renderModes';

let early: HTMLCanvasElement | null = null;

/** Begins now, unless the card will be drawn in another mode, which has programs of its own. */
export function startEarly(): void {
  if (early || useRenderMode.getState().wanted !== DEFAULT_RENDER_MODE) return;
  const c = document.createElement('canvas');
  try {
    engine.attach(c);
    early = c;
  } catch {
    /* no WebGL2: the card view says so when it is there */
  }
}

/** The canvas for the card view: the one begun early, once, or a new one. */
export function takeCanvas(className: string): HTMLCanvasElement {
  // (the graphics card was restarted meanwhile: a canvas that has lost its context is no use)
  const c = early && !early.getContext('webgl2')?.isContextLost() ? early : document.createElement('canvas');
  early = null;
  c.className = className;
  if (c.dataset) c.dataset.blank = ''; // (nothing is drawn on it yet: the engine, which takes it over a turn later, says the same)
  return c;
}
