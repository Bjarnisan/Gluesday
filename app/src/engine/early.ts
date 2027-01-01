/**
 * The drawing programs of a new browser take seconds to make, and "How do you want to start?" is on screen before there is any card view:
 * they are begun behind that question, on a canvas of its own. The view that is chosen takes that canvas over, with all that is made.
 * Where the card view comes at once they are begun before React puts the page together (main.tsx).
 */
import { useRenderMode } from '../state/renderMode';
import { engine } from './Engine';
import { DEFAULT_RENDER_MODE } from './renderModes';
import { pageBuilding } from '../render/pageBuilt';

let early: HTMLCanvasElement | null = null;

/**
 * Begins now, unless the card will be drawn in another mode, which has programs of its own. `building`: the page is put together next, with the card
 * view in it: until that takes the canvas the programs are only handed over (render/pageBuilt.ts).
 */
export function startEarly(building = false): void {
  if (early || useRenderMode.getState().wanted !== DEFAULT_RENDER_MODE) return;
  const c = document.createElement('canvas');
  try {
    engine.attach(c);
    early = c;
    pageBuilding(building);
  } catch {
    /* no WebGL2: the card view says so when it is there */
  }
}

/** The canvas for the card view: the one begun early, once, or a new one. */
export function takeCanvas(className: string): HTMLCanvasElement {
  // (the graphics card was restarted meanwhile: a canvas that has lost its context is no use)
  const c = early && !early.getContext('webgl2')?.isContextLost() ? early : document.createElement('canvas');
  early = null;
  pageBuilding(false);
  c.className = className;
  return c;
}
