/**
 * "Show original" (CLR-24): see the unadjusted photo (toggle button, or hold the backslash key). A module-level store remembers
 * which layer is being compared; the layer carries the transient `photoAdjustBypass` flag meanwhile (build/imageSources.ts builds
 * without photoAdjust; buildKey sees the flag, so the piece rebuilds). The flag is set and cleared with `noHistory`: no undo
 * step. Moving a slider or leaving the panel always clears it, and project files never keep it.
 *
 * A picture is never made of the original: every picture (Save or send, the photo window, printing, a saved card's preview,
 * "Save every page") is made in a dialog, behind a busy message, or by a command the person gives. So the compare cannot start
 * while a dialog is open or the app is busy, and it ends as soon as one opens, at a press on any other button, link or menu
 * item, and at any shortcut key (Ctrl or Cmd with a key), before that command runs.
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

/** A dialog is open or the app is busy: a picture may be in the making. */
function picturesBeingMade(): boolean {
  const { dialog, busy } = useStore.getState().ui;
  return dialog !== null || busy !== null;
}

/** The Photo colour section: its own controls toggle the compare or end it themselves. */
const OWN = '.pp-photo-colour';
const COMMAND = 'button, a[href], [role="button"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="tab"], [role="option"], select, summary, input, textarea';

/** True for a press on a button, link, menu item or field outside the Photo colour section. */
export function isOtherCommand(target: EventTarget | null): boolean {
  const el = target as Element | null;
  if (!el || typeof el.closest !== 'function') return false;
  return el.closest(COMMAND) !== null && el.closest(OWN) === null;
}

const MODIFIERS = new Set(['Control', 'Meta', 'Shift', 'Alt', 'AltGraph']);

/** True for a shortcut key: Ctrl or Cmd with a key (not the backslash that holds the compare, nor a modifier on its own). */
export function isShortcut(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>): boolean {
  return (e.ctrlKey || e.metaKey) && e.key !== '\\' && !MODIFIERS.has(e.key);
}

let unwatch: (() => void) | null = null;

/** While a compare is held: end it when a picture could be made. Capture phase, so it runs before the command itself. */
function watch(): void {
  const off = useStore.subscribe(() => {
    if (picturesBeingMade()) endCompareOriginal();
  });
  const w = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
  const press = (e: Event) => {
    if (isOtherCommand(e.target)) endCompareOriginal();
  };
  const key = (e: KeyboardEvent) => {
    if (isShortcut(e)) endCompareOriginal();
  };
  w?.addEventListener('pointerdown', press, true);
  w?.addEventListener('keydown', key, true);
  unwatch = () => {
    off();
    w?.removeEventListener('pointerdown', press, true);
    w?.removeEventListener('keydown', key, true);
  };
}

export function beginCompareOriginal(layerId: string): void {
  if (held === layerId) return;
  if (held) endCompareOriginal();
  if (picturesBeingMade()) return;
  held = layerId;
  setFlag(layerId, true);
  watch();
  emit();
}

export function endCompareOriginal(): void {
  if (!held) return;
  const id = held;
  held = null;
  unwatch?.();
  unwatch = null;
  setFlag(id, false);
  emit();
}

/** Clears a flag that came back without a compare holding it (undo, an old autosave). */
export function dropStrayCompareFlag(layerId: string): void {
  if (held !== layerId) setFlag(layerId, false);
}

export function useCompareOriginal(layerId: string): boolean {
  return useSyncExternalStore(subscribe, () => held === layerId, () => false);
}
