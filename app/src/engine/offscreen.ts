/**
 * An engine of its own, off screen: it renders a copy of the card (another page, an earlier step) without touching the one
 * on screen. It has its own GL context on a small hidden canvas and draws no viewport frames, only exportPng().
 */
import { Engine, engine } from './Engine';

export interface OffscreenEngine {
  engine: Engine;
  /** Draws the way the user sees the card from now on (a mode that cannot run here leaves the standard one). */
  follow(): Promise<void>;
  /** Comes true when the graphics card was restarted (or this engine was put away): what still waits for it waits for ever. */
  gone: Promise<void>;
  /** Frees the renderer and the built pieces. */
  dispose(): void;
}

/** Throws without WebGL2. `photo`: only for raytrace/photo. Draws every card as a rectangle, unless `engine.shapes` is set. */
export function createOffscreenEngine(photo = false): OffscreenEngine {
  const off = new Engine({ viewport: false, photo });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  off.shapes = false;
  const gone = new Promise<void>((r) => canvas.addEventListener?.('webglcontextlost', () => r(), { once: true }));
  if (photo) void off.setRenderMode('raytrace'); // (before the canvas is there: the standard renderer is not started for nothing)
  off.attach(canvas);
  return {
    engine: off,
    gone,
    async follow() {
      if (off.getRenderMode() !== engine.getRenderMode()) await off.setRenderMode(engine.getRenderMode());
    },
    dispose() {
      off.detach();
      off.builder.prune(new Set());
      // (left to the garbage collector it would stop the page for seconds while the graphics card is busy with the next photo)
      if (photo) canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
