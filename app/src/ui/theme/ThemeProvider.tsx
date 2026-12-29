/**
 * Applies the current UI theme: CSS variables, procedural paper/desk textures, SVG filter defs,
 * sticky-note tooltips. Also handles the ?theme=<id> and ?dialog=<id> URL params (screenshots/tests).
 * OWNER: UI theme agent.
 */
import React, { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { useStore } from '../../state/store';
import { isDialogName } from './dialogNames';
import { getUiTheme, UI_THEMES, type UiTheme } from './themes';
import { getDeskTexture, getMottleTexture, getPaperTexture, getTapeTexture } from './textures';
import { TooltipLayer } from './TooltipLayer';
import { useCraftLook } from '../craft/craftRuntime';
import { useMenuUi, LOCAL_DIALOGS, type LocalDialog } from '../menus/menuStore';
import { TEST_SWITCHES } from '../../testSwitches';
import { battery } from '../../util/battery';
import './theme.css';

function cssVars(t: UiTheme): Record<string, string> {
  const c = t.colors;
  return {
    // legacy names (others may use them)
    '--ui-bg': c.bg,
    '--ui-desk': c.desk,
    '--ui-panel': c.panel,
    '--ui-panel-alt': c.panelAlt,
    '--ui-note': c.note,
    '--ui-ink': c.ink,
    '--ui-ink-soft': c.inkSoft,
    '--ui-accent': c.accent,
    '--ui-accent-ink': c.accentInk,
    '--ui-accent-2': c.accent2,
    '--ui-line': c.line,
    '--ui-font': `${t.fonts.body}, 'Segoe UI', sans-serif`,
    '--ui-font-title': `${t.fonts.title}, 'Segoe UI', sans-serif`,
    '--ui-font-mono': `${t.fonts.mono}, 'Courier New', monospace`,
    // new tokens
    '--ui-note-ink': c.noteInk,
    '--ui-core': c.core,
    '--ui-accent-2-ink': c.accent2Ink,
    '--ui-gold': c.gold,
    '--ui-chip': c.chip,
    '--ui-chip-ink': c.chipInk,
    '--ui-input': c.input,
    '--ui-menu-paper': c.menuPaper,
    '--ui-menu-ink': c.menuInk,
    '--ui-menu-line': c.menuLine,
    '--ui-menu-margin': c.menuMargin,
    '--ui-highlight': c.highlight,
    '--ui-focus': c.focus,
    '--ui-tape': c.tape,
    '--ui-tape-2': c.tape2,
    '--ui-desk-ink': c.deskInk,
    '--ui-board': c.board,
    '--ui-board-edge': c.boardEdge,
    '--ui-board-ink': c.boardInk,
    '--ui-font-size': `${t.fonts.bodySize}px`,
    '--ui-title-size': `${t.fonts.titleSize}px`,
    '--ui-sheet-shadow': t.sheetShadow,
    '--ui-chip-shadow': t.chipShadow,
  };
}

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
    // (on the battery they wait until it is plugged in: a theme picked before then is made when it is picked)
    if (battery().on()) {
      const off = battery().changes((on) => on || (off(), idle(step)));
      return;
    }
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

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme.id;
    root.style.colorScheme = theme.dark ? 'dark' : 'light';
    for (const [k, v] of Object.entries(cssVars(theme))) root.style.setProperty(k, v);
  }, [theme]);
  useCraftLook(); // tilt, edges, tape and pointers follow the card's skill (ui/craft)

  useEffect(() => {
    let cancelled = false;
    const root = document.documentElement;
    Promise.all([
      getPaperTexture(theme.textures.paper),
      getPaperTexture(theme.textures.chip),
      getDeskTexture(theme.textures.desk),
      getTapeTexture(),
      getMottleTexture(theme.dark),
      getPaperTexture('notepad'),
    ]).then(([paper, chip, desk, tape, mottle, notepad]) => {
      if (cancelled) return;
      root.style.setProperty('--tex-paper', `url("${paper}")`);
      root.style.setProperty('--tex-chip', `url("${chip}")`);
      root.style.setProperty('--tex-desk', `url("${desk.url}")`);
      root.style.setProperty('--tex-desk-size', `${desk.size}px ${desk.size}px`);
      root.style.setProperty('--tex-tape', `url("${tape}")`);
      root.style.setProperty('--tex-mottle', `url("${mottle}")`);
      root.style.setProperty('--tex-notepad', `url("${notepad}")`);
      root.dataset.textures = 'ready';
      prefetchOtherThemes();
    });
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
