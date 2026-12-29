/**
 * A mark in the graphics process's queue (a fence in a tiny WebGL context of its own, flushed at once): the function it gives tells,
 * without waiting, whether the chip is through with everything sent before it. The desk's picture is made in steps that each wait for
 * the one before (DeskLayer), so that its scraps never pile up in that queue ahead of the card. Null where there is no way to tell.
 */
let gl: WebGL2RenderingContext | null | undefined;
/** The one mark not yet passed (a new one lets go of it: one job waits at a time). */
let open: WebGLSync | null = null;

export function gpuMark(): (() => boolean) | null {
  if (gl === undefined) {
    try {
      gl = typeof OffscreenCanvas === 'undefined' ? null : (new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext | null);
    } catch {
      gl = null;
    }
  }
  const g = gl;
  if (!g || g.isContextLost()) return null;
  if (open) g.deleteSync(open);
  const f = (open = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0));
  if (!f) return null;
  g.flush();
  return () => {
    if (open !== f) return true;
    if (g.isContextLost() || g.getSyncParameter(f, g.SYNC_STATUS) === g.SIGNALED) {
      open = null;
      if (!g.isContextLost()) g.deleteSync(f);
      return true;
    }
    return false;
  };
}
