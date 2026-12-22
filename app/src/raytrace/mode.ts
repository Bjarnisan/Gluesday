/** The 'Ray traced' render mode (engine/renderModes.ts). Loaded on first use. */
import type { Availability, EngineRenderer, RenderModeHost } from '../engine/renderModes';
import { RayRenderer } from './RayRenderer';
import { webgpuProblem } from './tracer';

export async function availability(): Promise<Availability> {
  const reason = await webgpuProblem();
  return reason ? { ok: false, reason } : { ok: true };
}

export function create(host: RenderModeHost): EngineRenderer {
  return new RayRenderer(host);
}
