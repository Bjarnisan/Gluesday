/**
 * An engine of its own, off screen: it renders a copy of the card (another page, an earlier step) without touching the one
 * on screen. It has its own GL context on a small hidden canvas and draws no viewport frames, only exportPng().
 */
import { Engine, engine } from './Engine';

export interface OffscreenEngine {
  engine: Engine;
  /** Draws the way the user sees the card from now on (a mode that cannot run here leaves the standard one). */
  follow(): Promise<void>;
  /** Frees the renderer and the built pieces. */
  dispose(): void;
}

/** Throws without WebGL2. */
export function createOffscreenEngine(): OffscreenEngine {
  const off = new Engine({ viewport: false });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  off.attach(canvas);
  return {
    engine: off,
    async follow() {
      if (off.getRenderMode() !== engine.getRenderMode()) await off.setRenderMode(engine.getRenderMode());
    },
    dispose() {
      off.detach();
      off.builder.prune(new Set());
    },
  };
}
