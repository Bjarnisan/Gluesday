/** Puts an app look on the page: its colours and letters at once, its papers as soon as they are made. The first page of all needs no more than this. */
import { getDeskTexture, getMottleTexture, getPaperTexture, getTapeTexture } from './textures';
import { getUiTheme, type UiTheme } from './themes';
import './theme.css';

/** The look chosen last (the store reads and keeps it). */
export const rememberedTheme = (): UiTheme => {
  try {
    return getUiTheme(localStorage.getItem('ui-theme') || 'kraft');
  } catch {
    return getUiTheme('kraft');
  }
};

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

export function dress(theme: UiTheme): void {
  const root = document.documentElement;
  if (root.dataset.theme !== theme.id) root.dataset.theme = theme.id;
  root.style.colorScheme = theme.dark ? 'dark' : 'light';
  // (any change here makes the browser work out the style of the whole page anew)
  for (const [k, v] of Object.entries(cssVars(theme))) if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v);
}

/** Its papers. `off`: another look was chosen meanwhile. True: they are on the page. */
export async function dressPapers(theme: UiTheme, off: () => boolean = () => false): Promise<boolean> {
  const [paper, chip, desk, tape, mottle, notepad] = await Promise.all([
    getPaperTexture(theme.textures.paper),
    getPaperTexture(theme.textures.chip),
    getDeskTexture(theme.textures.desk),
    getTapeTexture(),
    getMottleTexture(theme.dark),
    getPaperTexture('notepad'),
  ]);
  if (off()) return false;
  const root = document.documentElement;
  root.style.setProperty('--tex-paper', `url("${paper}")`);
  root.style.setProperty('--tex-chip', `url("${chip}")`);
  root.style.setProperty('--tex-desk', `url("${desk.url}")`);
  root.style.setProperty('--tex-desk-size', `${desk.size}px ${desk.size}px`);
  root.style.setProperty('--tex-tape', `url("${tape}")`);
  root.style.setProperty('--tex-mottle', `url("${mottle}")`);
  root.style.setProperty('--tex-notepad', `url("${notepad}")`);
  root.dataset.textures = 'ready';
  return true;
}
