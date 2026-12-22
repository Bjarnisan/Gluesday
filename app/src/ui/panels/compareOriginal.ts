/**
 * "Show original" (CLR-24): see the unadjusted photo (toggle button, or hold the backslash key). A module-level store remembers
 * which layer is being compared; the layer carries the transient `photoAdjustBypass` flag meanwhile (build/imageSources.ts builds
 * without photoAdjust; buildKey sees the flag, so the piece rebuilds). The flag is set and cleared with `noHistory`: no undo
 * step. Moving a slider or leaving the panel always clears it, and project files never keep it.
 */
import { useSyncExternalStore } from 'react';
import { useStore } from '../../state/store';

let held: string | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

function setFlag(layerId: string, on: boolean) {
  useStore.getState().updateProject(
    (d) => {
      const l = d.layers.find((x) => x.id === layerId);
      if (!l || l.kind !== 'image') return;
      if (on) l.photoAdjustBypass = true;
      else delete l.photoAdjustBypass;
    },
    { noHistory: true },
  );
}

export function beginCompareOriginal(layerId: string): void {
  if (held === layerId) return;
  if (held) endCompareOriginal();
  held = layerId;
  setFlag(layerId, true);
  emit();
}

export function endCompareOriginal(): void {
  if (!held) return;
  const id = held;
  held = null;
  setFlag(id, false);
  emit();
}

export function useCompareOriginal(layerId: string): boolean {
  return useSyncExternalStore(subscribe, () => held === layerId, () => false);
}
