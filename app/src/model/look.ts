import type { Layer, LookOverrides, PieceLook, Project, ProjectStyle } from './types';
import { getStyle } from './styles';

function mergeLook(base: PieceLook, o: LookOverrides | undefined): PieceLook {
  if (!o) return base;
  return {
    cut: { ...base.cut, ...stripUndef(o.cut) },
    paper: { ...base.paper, ...stripUndef(o.paper) },
    glue: { ...base.glue, ...stripUndef(o.glue) },
  };
}

function stripUndef<T extends object>(o: T | undefined): Partial<T> {
  if (!o) return {};
  const out: Partial<T> = {};
  for (const k of Object.keys(o) as (keyof T)[]) {
    if (o[k] !== undefined) out[k] = o[k];
  }
  return out;
}

/** Effective look of a layer: style defaults -> style per-kind defaults -> layer overrides. */
export function resolveLook(project: Pick<Project, 'styleId'>, layer: Pick<Layer, 'kind' | 'look' | 'seed'>, style?: ProjectStyle): PieceLook {
  const s = style ?? getStyle(project.styleId);
  let look = mergeLook(s.look, s.lookByKind?.[layer.kind]);
  look = mergeLook(look, layer.look);
  // Seed: style seed is a placeholder; a layer without explicit cut seed uses its own seed.
  if (layer.look.cut?.seed === undefined) look = { ...look, cut: { ...look.cut, seed: layer.seed } };
  return look;
}

/** Which look fields the layer overrides (for UI "reset to style" affordances). */
export function isOverridden(layer: Layer, section: keyof LookOverrides, field: string): boolean {
  const sec = layer.look[section] as Record<string, unknown> | undefined;
  return !!sec && sec[field] !== undefined;
}
