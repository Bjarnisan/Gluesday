/** The '3D paper' render mode (engine/renderModes.ts). Loaded on first use: three.js is not in the app's first bundle. */
import type { Availability, EngineRenderer, RenderModeHost } from '../engine/renderModes';

export function availability(gl: WebGL2RenderingContext): Availability {
  if (!gl.getExtension('EXT_color_buffer_float')) return { ok: false, reason: 'This graphics card cannot do the 3D renderer’s light sums.' };
  return { ok: false, reason: 'The 3D renderer is still being built.' };
}

export function create(_host: RenderModeHost): EngineRenderer {
  throw new Error('not built yet');
}
