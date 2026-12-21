/** The '3D paper' render mode (engine/renderModes.ts). Loaded on first use: three.js is not in the app's first bundle. */
import type { Availability, EngineRenderer, RenderModeHost } from '../engine/renderModes';
import { ThreeRenderer } from './render/ThreeRenderer';

export function availability(gl: WebGL2RenderingContext): Availability {
  if (!gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_float_blend')) return { ok: false, reason: 'This graphics card cannot add up light finely enough for 3D paper.' };
  return { ok: true };
}

export function create(host: RenderModeHost): EngineRenderer {
  return new ThreeRenderer(host);
}
