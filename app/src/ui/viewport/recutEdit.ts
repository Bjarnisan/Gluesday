/**
 * Re-cut at drag release (CUT-083, CUT-084): while a scale or stretch handle is dragged the piece's edges are held at the scale
 * they were cut at (cutScale = the existing one, or the scale at pointer-down), so the renderer only magnifies the cut; on
 * release the final scale goes through state/recutRules `applyScaleEdit` once, and a resize that crossed the +-13 % band re-cuts
 * (cutScale moves to the new scale) inside the SAME undo step as the drag.
 */
import { continueLastStep, useStore } from '../../state/store';
import { applyScaleEdit, canRecut } from '../../state/recutRules';
import type { ID, Layer } from '../../model/types';

/** What a scale drag remembers of one piece at pointer-down. */
export interface ScaleStart {
  /** transform.scale at pointer-down. */
  pre: number;
  /** layer.cutScale at pointer-down (undefined = never set). */
  cut0: number | undefined;
}

export const scaleStartOf = (l: Layer): ScaleStart => ({ pre: l.transform.scale, cut0: l.cutScale });

/** The cutScale to write while the drag is still going: the edges stay as they were cut. */
export const heldCutScale = (s: ScaleStart): number => s.cut0 !== undefined && s.cut0 > 0 ? s.cut0 : s.pre;

/** Writes the held cutScale on a (draft) layer during the drag. Kinds without a scale-dependent cut are left alone. */
export function holdCut(l: Layer, s: ScaleStart | undefined): void {
  if (s && canRecut(l)) l.cutScale = heldCutScale(s);
}

/** The cutScale a layer ends with when released at `finalScale` (the rule of recutRules, from the pointer-down state). */
export function releasedCutScale(l: Layer, s: ScaleStart, finalScale: number): number {
  const from = { ...l, cutScale: s.cut0, transform: { ...l.transform, scale: s.pre } } as Layer;
  return applyScaleEdit(from, finalScale).layer.cutScale as number;
}

/** The layers whose cutScale must change at release (pure: used by commitRecuts and the tests). */
export function recutsAtRelease(layers: readonly Layer[], starts: ReadonlyMap<ID, ScaleStart>): Map<ID, number> {
  const out = new Map<ID, number>();
  for (const l of layers) {
    const s = starts.get(l.id);
    if (!s || !canRecut(l)) continue;
    const cs = releasedCutScale(l, s, l.transform.scale);
    if (cs !== l.cutScale) out.set(l.id, cs);
  }
  return out;
}

/**
 * Applies the release re-cut to the store inside the drag's own undo step (`key`, the gesture's coalesce key). Does nothing
 * (and makes no undo step) when no piece crossed its band. Returns how many pieces were cut again.
 */
export function commitRecuts(starts: ReadonlyMap<ID, ScaleStart>, key: string, label: string): number {
  const s = useStore.getState();
  const todo = recutsAtRelease(s.project.layers, starts);
  if (!todo.size) return 0;
  // (the release may come after the coalesce window has run out: renew it on the drag's step, which is the newest one)
  continueLastStep(label, key);
  s.updateProject(
    (d) => {
      for (const l of d.layers) {
        const cs = todo.get(l.id);
        if (cs !== undefined) l.cutScale = cs;
      }
    },
    { label, coalesce: key },
  );
  return todo.size;
}
