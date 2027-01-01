/**
 * Applies the current UI theme: CSS variables, procedural paper/desk textures, SVG filter defs,
 * sticky-note tooltips. Also handles the ?theme=<id> and ?dialog=<id> URL params (screenshots/tests).
 * OWNER: UI theme agent.
 */
import React, { lazy, Suspense, useEffect, useInsertionEffect } from 'react';
import { useStore } from '../../state/store';
import { isDialogName } from './dialogNames';
import { getUiTheme, UI_THEMES } from './themes';
import { getDeskTexture, getMottleTexture, getPaperTexture } from './textures';
import { dress, dressPapers } from './dress';
import { TooltipLayer } from './TooltipLayer';
import { useCraftLook } from '../craft/craftRuntime';
import { useMenuUi, LOCAL_DIALOGS, type LocalDialog } from '../menus/menuStore';
import { TEST_SWITCHES } from '../../testSwitches';

let prefetching = false;

/**
 * Once the current theme is dressed, generate the other themes' textures one at a time in the
 * background (in the texture worker), so switching themes later is instant.
 */
function prefetchOtherThemes() {
  if (prefetching) return;
  prefetching = true;
  const jobs: (() => Promise<unknown>)[] = [];
  for (const t of UI_THEMES) {
    jobs.push(() => getPaperTexture(t.textures.paper), () => getPaperTexture(t.textures.chip), () => getDeskTexture(t.textures.desk), () => getMottleTexture(t.dark));
  }
  const idle = (fn: () => void) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 3000 });
    else setTimeout(fn, 200);
  };
  const step = () => {
    const job = jobs.shift();
    if (!job) return;
    job().then(
      () => idle(step),
      () => idle(step),
    );
  };
  // start a little later so it never competes with the first card build
  setTimeout(() => idle(step), 4000);
}

let urlParamsApplied = false;

function applyUrlParams() {
  if (urlParamsApplied || typeof location === 'undefined') return;
  urlParamsApplied = true;
  const q = new URLSearchParams(location.search);
  const theme = q.get('theme');
  if (theme && UI_THEMES.some((t) => t.id === theme)) useStore.getState().setUi({ theme });
  const dialog = q.get('dialog');
  if (dialog) {
    if ((LOCAL_DIALOGS as string[]).includes(dialog)) useMenuUi.getState().setLocal(dialog as LocalDialog);
    else if (isDialogName(dialog)) useStore.getState().openDialog(dialog);
  }
}

// URL params must win before the first paint
applyUrlParams();

export function ThemeProvider(props: { children: React.ReactNode }) {
  const themeId = useStore((s) => s.ui.theme);
  const theme = getUiTheme(themeId);

  useInsertionEffect(() => dress(theme), [theme]); // (before anything is measured, as the craft look)
  useCraftLook(); // tilt, edges, tape and pointers follow the card's skill (ui/craft)

  useEffect(() => {
    let cancelled = false;
    void dressPapers(theme, () => cancelled).then((on) => on && prefetchOtherThemes());
    return () => {
      cancelled = true;
    };
  }, [theme]);

  return (
    <>
      <SvgDefs />
      {props.children}
      {showGallery && (
        <Suspense fallback={null}>
          <KitGallery />
        </Suspense>
      )}
      <TooltipLayer />
    </>
  );
}

const showGallery = TEST_SWITCHES && typeof location !== 'undefined' && new URLSearchParams(location.search).has('kit');
const KitGallery = lazy(() => import('../kit/KitGallery').then((m) => ({ default: m.KitGallery })));

/** Shared SVG filters (used by icons and decorative strokes only — never on text). */
function SvgDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden focusable="false">
      <defs>
        {/* slight rough-edge displacement for cut paper shapes in icons */}
        <filter id="pk-rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="0.9" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* rough + contact shadow: icons */}
        <filter id="pk-icon" x="-20%" y="-20%" width="140%" height="150%">
          <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="0.7" xChannelSelector="R" yChannelSelector="G" result="r" />
          <feGaussianBlur in="r" stdDeviation="0.55" result="b" />
          <feOffset in="b" dx="0.35" dy="0.75" result="o" />
          <feComponentTransfer in="o" result="s">
            <feFuncA type="linear" slope="0.38" />
          </feComponentTransfer>
          <feFlood floodColor="#140a00" result="fc" />
          <feComposite in="fc" in2="s" operator="in" result="sh" />
          <feMerge>
            <feMergeNode in="sh" />
            <feMergeNode in="r" />
          </feMerge>
        </filter>
        {/* pencil / marker line wobble for hand-drawn strokes */}
        <filter id="pk-pencil" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="11" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.2" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}
