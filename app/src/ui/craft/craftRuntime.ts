/**
 * Keeps the app root dressed for the current craft level. The only part of ui/craft that touches the page.
 *
 * ThemeProvider calls `useCraftLook()`; everything else follows from the stores. Reads the card's master skill
 * (never a single piece's own skill), the app-look preference and the theme; writes CSS custom properties on <html>.
 */
import { useLayoutEffect } from 'react';
import { effectiveDefault } from '../../state/pieceDefaults';
import { useStore } from '../../state/store';
import type { Project } from '../../model/types';
import { CRAFT_VARS, craftCssVars, craftStyleText, uiSkillOf } from './craft';
import { useCraftPrefs } from './craftPrefs';
import { CURSOR_KINDS, cursorBaseCss, cursorSet, cursorVarName } from './cursors';
import { useToolPrefs } from '../panels/toolPrefs';
import { getUiTheme } from '../theme/themes';

/**
 * The card's master skill, null with no card. One door: when the card-maker mixer lands, its master fader is this same
 * number (SKL-69), so nothing here changes.
 */
export const masterSkillOf = (p: Project | null | undefined): number | null => (p ? effectiveDefault(p, 'skill') : null);

/** The level the interface should be at now. */
export function currentUiSkill(): number {
  const prefs = useCraftPrefs.getState();
  return uiSkillOf({ source: prefs.source, card: masterSkillOf(useStore.getState().project), last: prefs.lastCard });
}

const STYLE_ID = 'craft-look';

function writeVars(vars: Record<string, string>): void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v);
}

const forcedColors = (): MediaQueryList | null => (typeof window.matchMedia === 'function' ? window.matchMedia('(forced-colors: active)') : null);

/** The pointers for a level, or the system's own when they are switched off or the system asks for high contrast. */
function writePointers(skill: number): void {
  const { pointer, pointerSize } = useCraftPrefs.getState();
  if (pointer && !forcedColors()?.matches) writeVars(cursorSet(skill, getUiTheme(useStore.getState().ui.theme), pointerSize));
  else for (const k of CURSOR_KINDS) document.documentElement.style.removeProperty(cursorVarName(k));
}

/** Dresses the page and follows the stores. Returns the way back: every trace is removed again. */
export function installCraftLook(): () => void {
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = craftStyleText() + cursorBaseCss();
  document.head.appendChild(style);

  const apply = () => {
    const skill = currentUiSkill();
    writeVars(craftCssVars(skill));
    writePointers(skill);
  };
  const pointersNow = () => writePointers(currentUiSkill());
  // "Hand cursors" (View menu, freehand cut) is the switch; this preference remembers it
  useToolPrefs.getState().set({ handCursors: useCraftPrefs.getState().pointer });
  apply();
  const hc = forcedColors();
  hc?.addEventListener('change', pointersNow);
  const offs = [
    () => hc?.removeEventListener('change', pointersNow),
    useStore.subscribe((s, prev) => {
      if (s.ui.theme !== prev.ui.theme) pointersNow();
      if (s.project === prev.project || masterSkillOf(s.project) === masterSkillOf(prev.project)) return;
      apply();
      useCraftPrefs.getState().set({ lastCard: masterSkillOf(s.project) });
    }),
    useToolPrefs.subscribe((s, prev) => {
      if (s.handCursors !== prev.handCursors) useCraftPrefs.getState().set({ pointer: s.handCursors });
    }),
    useCraftPrefs.subscribe((s, prev) => {
      if (s.source !== prev.source) apply();
      else if (s.pointer !== prev.pointer || s.pointerSize !== prev.pointerSize) pointersNow();
    }),
  ];
  return () => {
    for (const off of offs) off();
    style.remove();
    const root = document.documentElement;
    for (const v of CRAFT_VARS) root.style.removeProperty(v.name);
    for (const k of CURSOR_KINDS) root.style.removeProperty(cursorVarName(k));
  };
}

/** Called once, by ThemeProvider: before the first paint, so the app never shows a wrong level first. */
export function useCraftLook(): void {
  useLayoutEffect(() => installCraftLook(), []);
}
