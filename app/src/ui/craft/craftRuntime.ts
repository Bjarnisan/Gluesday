/**
 * Keeps the app root dressed for the current craft level. The only part of ui/craft that touches the page.
 *
 * ThemeProvider calls `useCraftLook(theme)`; everything else follows from the stores. Reads the card's master skill
 * (never a single piece's own skill), the app-look preference and the theme; writes CSS custom properties on <html>.
 */
import { useLayoutEffect } from 'react';
import { effectiveDefault } from '../../state/pieceDefaults';
import { useStore } from '../../state/store';
import type { Project } from '../../model/types';
import type { UiTheme } from '../theme/themes';
import { CRAFT_VARS, craftCssVars, craftStyleText, uiSkillOf } from './craft';
import { useCraftPrefs } from './craftPrefs';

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

/** Dresses the page and follows the stores. Returns the way back: every trace is removed again. */
export function installCraftLook(): () => void {
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = craftStyleText();
    document.head.appendChild(style);
  }
  const apply = () => writeVars(craftCssVars(currentUiSkill()));
  const remember = () => useCraftPrefs.getState().set({ lastCard: masterSkillOf(useStore.getState().project) });
  apply();
  const offs = [
    useStore.subscribe((s, prev) => {
      if (s.project === prev.project || masterSkillOf(s.project) === masterSkillOf(prev.project)) return;
      apply();
      remember();
    }),
    useCraftPrefs.subscribe((s, prev) => {
      if (s.source !== prev.source) apply();
    }),
  ];
  return () => {
    for (const off of offs) off();
    style.remove();
    for (const v of CRAFT_VARS) document.documentElement.style.removeProperty(v.name);
  };
}

/** Called once, by ThemeProvider: before the first paint, so the app never shows a wrong level first. */
export function useCraftLook(_theme: UiTheme): void {
  useLayoutEffect(() => installCraftLook(), []);
}
