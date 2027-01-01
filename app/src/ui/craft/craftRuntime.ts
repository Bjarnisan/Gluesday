/**
 * Keeps the app root dressed for the current craft level. The only part of ui/craft that touches the page.
 *
 * ThemeProvider calls `useCraftLook()`; everything else follows from the stores. Reads the card's master skill
 * (never a single piece's own skill), the app-look preference and the theme; writes CSS custom properties on <html> (and, for
 * what follows a drag, on <body>).
 * A change of level plays as a paper wave (wave.ts) at the moments makerSignal.ts allows.
 */
import { useInsertionEffect } from 'react';
import { effectiveDefault } from '../../state/pieceDefaults';
import { useStore } from '../../state/store';
import type { Project } from '../../model/types';
import { CRAFT_VARS, craftCssVars, craftLabelCss, craftStyleText, craftValues, paperCssVars, uiSkillOf } from './craft';
import { useCraftPrefs } from './craftPrefs';
import { createMakerSignal } from './makerSignal';
import { playWave, type Point } from './wave';
import { CURSOR_KINDS, cursorBaseCss, cursorSet, cursorVarName } from './cursors';
import { useToolPrefs } from '../panels/toolPrefs';
import { getUiTheme } from '../theme/themes';
import { prefersReducedMotion } from '../kit/useExit';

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

const LIVE = new Set(CRAFT_VARS.filter((v) => v.when === 'live').map((v) => v.name as string));
/** The amounts that follow a drag stand on <body>: any change on <html> makes the browser work out the style of the whole page anew. */
const homeOf = (name: string): HTMLElement => (LIVE.has(name) ? document.body : document.documentElement);

function writeVars(vars: Record<string, string>): void {
  for (const [k, v] of Object.entries(vars)) if (homeOf(k).style.getPropertyValue(k) !== v) homeOf(k).style.setProperty(k, v);
}

/** A whole look: the craft amounts, and what the paper controls make of them. */
function writeLook(skill: number): void {
  writeVars({ ...craftCssVars(skill), ...paperCssVars(skill) });
  document.documentElement.toggleAttribute('data-craft-askew', craftValues(skill).labelTilt > 0);
}

const forcedColors =(): MediaQueryList | null => (typeof window.matchMedia === 'function' ? window.matchMedia('(forced-colors: active)') : null);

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
  style.textContent = craftStyleText() + craftLabelCss() + cursorBaseCss();
  document.head.appendChild(style);

  // --- the look, and the wave between two looks
  /** What the root wears and the pointer is drawn for: it changes once per change of skill, half way through the wave, with the rest of the root (SKL-67). */
  let pointerSkill = currentUiSkill();
  let stopWave: ((another?: boolean) => void) | null = null;
  const pointersNow = () => writePointers(pointerSkill);
  const setPointer = (skill: number) => {
    pointerSkill = skill;
    pointersNow();
  };
  /** Takes a level at once. */
  const wear = (skill: number) => {
    stopWave?.();
    stopWave = null;
    dress(skill);
  };
  const dress = (skill: number) => {
    writeLook(skill);
    setPointer(skill);
  };
  const wave = (to: number) => {
    if (prefersReducedMotion() || document.hidden) {
      wear(to);
      return;
    }
    // never two at once (UI-39): the running wave ends, and the new one starts from what the root wears (one that is stopped before its middle
    // never got there, and the pointer changes once for both)
    stopWave?.(true);
    // (the drawings are made while nothing else is happening, so the change itself is only a few properties)
    window.requestIdleCallback?.(() => cursorSet(to, getUiTheme(useStore.getState().ui.theme), useCraftPrefs.getState().pointerSize), { timeout: 100 });
    stopWave = playWave({ from: pointerSkill, to, origin: waveOrigin(), wear: () => dress(to), onEnd: () => (stopWave = null) });
  };

  const signal = createMakerSignal(
    pointerSkill,
    {
      now: () => performance.now(),
      after: (ms, fn) => {
        const t = setTimeout(fn, ms);
        return () => clearTimeout(t);
      },
    },
    (s) => {
      if (s.kind === 'wave') wave(s.to);
      else if (s.kind === 'snap') wear(s.to);
      else writeVars(craftCssVars(s.to, 'live'));
    },
  );

  // --- where the change was made, and whether a slider is still being held
  let last: (Point & { at: number }) | null = null;
  const waveOrigin = (): Point => {
    if (last && performance.now() - last.at < 1000) return last;
    const r = document.activeElement && document.activeElement !== document.body ? document.activeElement.getBoundingClientRect() : null;
    return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };
  const at = (e: PointerEvent) => (last = { x: e.clientX, y: e.clientY, at: performance.now() });
  const isSlider = (t: EventTarget | null): boolean => t instanceof HTMLInputElement && t.type === 'range';
  const down = (e: PointerEvent) => {
    at(e);
    signal.holding(true);
  };
  const up = (e: PointerEvent) => {
    at(e);
    signal.holding(false);
  };
  const keyDown = (e: KeyboardEvent) => {
    last = null; // (the wave then starts at the focused control)
    if (e.repeat || isSlider(e.target)) signal.holding(true);
  };
  const letGo = () => signal.holding(false);

  // "Hand cursors" (View menu, freehand cut) is the switch; this preference remembers it
  useToolPrefs.getState().set({ handCursors: useCraftPrefs.getState().pointer });
  wear(pointerSkill);

  // the last card's level, for when no card is open (written when things are quiet, not on every step of a drag)
  let remember: ReturnType<typeof setTimeout> | undefined;
  const rememberSoon = () => {
    clearTimeout(remember);
    remember = setTimeout(() => useCraftPrefs.getState().set({ lastCard: masterSkillOf(useStore.getState().project) }), 500);
  };

  const hc = forcedColors();
  const listen = new AbortController();
  const o = { capture: true, passive: true, signal: listen.signal } as const;
  window.addEventListener('pointerdown', down, o);
  window.addEventListener('pointerup', up, o);
  window.addEventListener('pointercancel', up, o);
  window.addEventListener('keydown', keyDown, o);
  window.addEventListener('keyup', letGo, o);
  window.addEventListener('blur', letGo, { signal: listen.signal });
  hc?.addEventListener('change', pointersNow, { signal: listen.signal });

  const offs = [
    () => listen.abort(),
    () => signal.dispose(),
    () => clearTimeout(remember),
    () => stopWave?.(),
    useStore.subscribe((s, prev) => {
      if (s.ui.theme !== prev.ui.theme) pointersNow();
      if (s.project === prev.project) return;
      // opening a card is not a change the person made (UI-40); a NEW card is one
      signal.skill(currentUiSkill(), s.loaded.seq !== prev.loaded.seq && s.loaded.kind !== 'new');
      rememberSoon();
    }),
    useToolPrefs.subscribe((s, prev) => {
      if (s.handCursors !== prev.handCursors) useCraftPrefs.getState().set({ pointer: s.handCursors });
    }),
    useCraftPrefs.subscribe((s, prev) => {
      if (s.source !== prev.source) signal.skill(currentUiSkill());
      else if (s.pointer !== prev.pointer || s.pointerSize !== prev.pointerSize) pointersNow();
    }),
  ];
  return () => {
    for (const off of offs) off();
    style.remove();
    const root = document.documentElement;
    for (const v of CRAFT_VARS) homeOf(v.name).style.removeProperty(v.name);
    for (const k of Object.keys(paperCssVars(0))) root.style.removeProperty(k);
    root.removeAttribute('data-craft-askew');
    for (const k of CURSOR_KINDS) root.style.removeProperty(cursorVarName(k));
  };
}

/**
 * Called once, by ThemeProvider: before the first paint, so the app never shows a wrong level first. And before anything on the page is measured (the
 * sheets of paper do): put there after that, the browser worked out the style of every button a second time at each start.
 */
export function useCraftLook(): void {
  useInsertionEffect(() => installCraftLook(), []);
}
