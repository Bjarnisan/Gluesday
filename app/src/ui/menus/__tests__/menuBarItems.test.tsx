/**
 * The menu bar's drop-downs:
 * - View: Render view and Show cut lines first (they change the picture), then All settings (Simple / All settings, key M),
 *   then Fit card, the zooms and Print size;
 * - the "All settings" switch sits in the right cluster, left of undo / redo / save / export, and the menus have no level;
 * - AI: "Make a picture with AI…" (the same words as everywhere else);
 * - every drop-down has a name for screen readers (its menu's name);
 * - Help > Reference library opens the full-screen library.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data };
});

const lib = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('../../references/ReferenceLibrary', () => ({ openReferenceLibrary: lib.open }));
vi.mock('../../ai/useAiStatus', () => ({ useAiStatus: () => ({ state: 'offline', health: null, checkedAt: 0, message: '' }) }));
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { MenuBar } from '../MenuBar';
import { useMenuUi } from '../menuStore';
import type { MenuItem } from '../NotepadMenu';
import * as A from '../actions';
import { useRenderMode } from '../../../state/renderMode';
import { LevelOverride } from '../../level/useInterfaceLevel';
import { useLevel } from '../../level/levelStore';
import { useToolPrefs } from '../../panels/toolPrefs';
import { LEVEL_KEY, LEVEL_MENU_HINT } from '../../level/wording';
import { readSrc } from '../../level/__tests__/nodeFs';

const st = () => useStore.getState();

/**
 * Opens a menu for the next render. Server rendering reads a store's initial state, not its current one, so the
 * open menu is written into the initial state (put back in beforeEach).
 */
function openMenu(id: string | null): void {
  useMenuUi.getInitialState().openMenu = id;
}

/** The open drop-down as a list: each item's label (with its shortcut after " | "), "—" for a separator. */
function dropdown(id: string, level?: 'simple' | 'all'): string[] {
  openMenu(id);
  const html = renderToStaticMarkup(level ? <LevelOverride level={level}><MenuBar /></LevelOverride> : <MenuBar />);
  const sheet = html.slice(html.indexOf('pk-dropdown'));
  const out: string[] = [];
  for (const m of sheet.matchAll(/class="pk-menu-sep"|class="pk-menu-label">([^<]*)<[\s\S]*?(?=<\/button>)/g)) {
    if (m[1] === undefined) {
      out.push('—');
      continue;
    }
    const accel = /class="pk-menu-accel">([^<]*)</.exec(m[0]);
    out.push(accel ? `${m[1]} | ${accel[1]}` : m[1]);
  }
  return out;
}

beforeEach(() => {
  storage.data.clear();
  lib.open.mockClear();
  st().setProject(createProject(), { resetHistory: true });
  st().setUi({ status: 'Ready', dialog: null });
  useLevel.setState({ level: 'simple', peeked: new Set<string>() });
  openMenu(null);
});

describe('View menu', () => {
  it('Render view and Show cut lines first, then All settings, Fit card, the whole desk, the zooms and Print size', () => {
    expect(dropdown('view')).toEqual([
      'Render view | R',
      'Show cut lines',
      'All settings | M',
      'Hand cursors',
      'App look',
      'Animate removing pieces', // DOC-163
      'Lively paper', // DOC-161
      'Show hands', // UI-123
      '—',
      'Standard',
      '3D paper',
      'Ray traced',
      'Tilt the card',
      'Take a photo…', // RND-178
      '—',
      'Fit card | Ctrl+0',
      'Show the whole desk',
      'Zoom in | Ctrl++',
      'Zoom out | Ctrl+−',
      'Actual pixels (100%) | Ctrl+1',
      'Print size',
      '—',
      'Your card in fifty years…',
      '—',
      'Paper cat', // the visitors' own submenus, last
      'Card comes alive',
      'Little sibling',
    ]);
  });
});

describe('View menu: from the quick Ray traced view to a better picture (RND-186)', () => {
  it('Better quality stands under Ray traced, and only when that is chosen', () => {
    const labels = (wanted: 'standard' | 'three' | 'raytrace') => A.rendererMenuItems({ wanted, canOrbit: true, tilted: false, problems: {} }).map((i) => i.label);
    for (const other of ['standard', 'three'] as const) expect(labels(other)).not.toContain('Better quality\u2026');
    const items = labels('raytrace');
    expect(items[items.indexOf('Ray traced') + 1]).toBe('Better quality\u2026');
  });
  it('opens the photo window at Very best: only the card from straight above, on the table when tilted', async () => {
    const { usePhoto } = await import('../../../raytrace/photo/job');
    try {
      await A.betterQuality();
      expect(st().ui.dialog).toBe('take-photo');
      expect(usePhoto.getState()).toMatchObject({ angle: 'card', quality: 'best' });
      useRenderMode.setState({ orbit: { yawDeg: 0, tiltDeg: 40, zoom: 1 } });
      await A.betterQuality();
      expect(usePhoto.getState()).toMatchObject({ angle: 'table', quality: 'best' });
      // a photo that was just taken is not thrown away
      usePhoto.setState({ phase: 'done', angle: 'close', quality: 'good' });
      await A.betterQuality();
      expect(usePhoto.getState()).toMatchObject({ angle: 'close', quality: 'good' });
    } finally {
      usePhoto.setState({ phase: 'closed' });
      useRenderMode.setState({ orbit: null });
    }
  });
});
describe('View menu: Hand cursors', () => {
  const itemHtml = (): string => {
    openMenu('view');
    return renderToStaticMarkup(<MenuBar />).split('<button').find((c) => c.includes('class="pk-menu-label">Hand cursors<')) ?? '';
  };
  beforeEach(() => {
    useToolPrefs.getInitialState().handCursors = true; // server rendering reads the initial state
    useToolPrefs.getState().set({ handCursors: true });
  });

  it('is a check item that follows the pref', () => {
    expect(itemHtml()).toContain('role="menuitemcheckbox" aria-checked="true"');
    useToolPrefs.getInitialState().handCursors = false;
    expect(itemHtml()).toContain('aria-checked="false"');
  });

  it('toggles the shared pref and says so on the status line, with no undo step', () => {
    const past = st().past.length;
    A.handCursorsMenuItem(true).action?.();
    expect(useToolPrefs.getState().handCursors).toBe(false);
    expect(st().ui.status).toBe('Hand cursors off');
    A.handCursorsMenuItem(false).action?.();
    expect(useToolPrefs.getState().handCursors).toBe(true);
    expect(st().ui.status).toBe('Hand cursors on');
    expect(st().past.length).toBe(past);
  });

  it('the lasso flyout toggle writes the same pref (both stay in sync)', async () => {
    expect(await readSrc('ui/panels/Toolbar.tsx')).toContain('set({ handCursors: v })');
  });
});

describe('View menu: All settings (Simple / All settings)', () => {
  /** The markup of the "All settings" item of the open View menu. */
  const itemHtml = (level: 'simple' | 'all'): string => {
    openMenu('view');
    const html = renderToStaticMarkup(
      <LevelOverride level={level}>
        <MenuBar />
      </LevelOverride>,
    );
    return html.split('<button').find((c) => c.includes('class="pk-menu-label">All settings<')) ?? '';
  };

  it('is unchecked in Simple and checked in All settings (checked follows the level)', () => {
    expect(itemHtml('simple')).toContain('role="menuitemcheckbox" aria-checked="false"');
    expect(itemHtml('all')).toContain('role="menuitemcheckbox" aria-checked="true"');
    expect(dropdown('view', 'all')).toContain('All settings | M');
  });

  it('carries the key M (one constant for the menu, the switch and the key handler) and the hint of the design', () => {
    const h = itemHtml('simple');
    expect(LEVEL_KEY).toBe('M');
    expect(h).toContain(`<span class="pk-menu-accel">${LEVEL_KEY}</span>`);
    expect(LEVEL_MENU_HINT).toBe('Show every setting in the panels. Off shows the main settings (Simple).');
    expect(h).toContain(`title="${LEVEL_MENU_HINT}"`);
  });

  it('is built like the Render view item: levelMenuItem(level) with id, label, checked, accel, hint and the shared action', () => {
    const on = A.levelMenuItem('all');
    const off = A.levelMenuItem('simple');
    expect(on).toMatchObject({ id: 'level', label: 'All settings', checked: true, accel: 'M', hint: LEVEL_MENU_HINT });
    expect(off.checked).toBe(false);
    expect(on.action).toBe(A.toggleInterfaceLevel);
    expect(Object.keys(on).sort()).toEqual(['accel', 'action', 'checked', 'hint', 'id', 'label']);
  });

  it('choosing it flips the level, says so on the status line, and adds no undo step, no unsaved mark and no project change', () => {
    const project = st().project;
    A.levelMenuItem('simple').action?.();
    expect(useLevel.getState().level).toBe('all');
    expect(st().ui.status).toBe('All settings: showing every setting.');
    A.levelMenuItem('all').action?.();
    expect(useLevel.getState().level).toBe('simple');
    expect(st().ui.status).toBe('Simple: showing the main settings.');
    expect(st().past).toHaveLength(0);
    expect(st().future).toHaveLength(0);
    expect(st().dirty).toBe(false);
    expect(st().project).toBe(project);
    // it is a preference like the theme: the one key it writes is gluesday.ui.level
    expect([...storage.data.keys()].filter((k) => /level/.test(k))).toEqual(['gluesday.ui.level']);
  });
});

describe('the "All settings" switch in the menu bar', () => {
  const bar = (level: 'simple' | 'all') =>
    renderToStaticMarkup(
      <LevelOverride level={level}>
        <MenuBar />
      </LevelOverride>,
    );

  it('sits in the right cluster: after the card name, before undo, redo, save and export (and inside the cluster that never shrinks)', () => {
    const html = bar('simple');
    const quick = html.indexOf('class="pk-quick"');
    const at = html.indexOf('lv-switch');
    expect(html.indexOf('pk-projname')).toBeGreaterThan(-1);
    expect(html.indexOf('pk-projname')).toBeLessThan(quick);
    expect(quick).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(quick);
    const rest = ['Undo (Ctrl+Z)', 'Redo (Ctrl+Y)', 'Save (Ctrl+S)', 'Save or send (Ctrl+E)'].map((n) => html.indexOf(`aria-label="${n}"`));
    expect(rest.every((i) => i > at)).toBe(true);
    expect([...rest].sort((a, b) => a - b)).toEqual(rest);
    // exactly one switch in the whole bar
    expect(html.match(/role="switch"/g)).toHaveLength(1);
  });

  it('is off in Simple, on in All settings, named "All settings", key M', () => {
    const off = bar('simple');
    const on = bar('all');
    expect(off).toContain('role="switch" aria-checked="false" aria-label="All settings" aria-keyshortcuts="M"');
    expect(on).toContain('role="switch" aria-checked="true" aria-label="All settings" aria-keyshortcuts="M"');
  });

  it('the top menus keep their own order: File, Edit, Style, AI, View, Help, then the card name, then the switch', () => {
    const html = bar('simple');
    const order = ['data-menu="file"', 'data-menu="edit"', 'data-menu="style"', 'data-menu="ai"', 'data-menu="view"', 'data-menu="help"', 'pk-projname', 'lv-switch'].map((s) => html.indexOf(s));
    expect(order.every((i) => i > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe('menus never follow the level (A7, section 10): no level field on a menu item', () => {
  it('MenuItem has no level field (the compiler refuses one)', () => {
    const fine: MenuItem = { id: 'x', label: 'Fine' };
    // @ts-expect-error a MenuItem has no `level`: menus and context menus are the complete safety net at both levels
    const refused: MenuItem = { id: 'x', label: 'Not allowed', level: 'more' };
    expect(fine.label).toBe('Fine');
    expect(refused.label).toBe('Not allowed');
  });

  it('the MenuItem interface in NotepadMenu.tsx does not mention a level', async () => {
    const src = await readSrc('ui/menus/NotepadMenu.tsx');
    const start = src.indexOf('export interface MenuItem');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    expect(body).not.toMatch(/level/i);
  });

  it('the View menu shows the same rows at both levels (apart from the check mark)', () => {
    expect(dropdown('view', 'simple')).toEqual(dropdown('view', 'all'));
    for (const id of ['file', 'edit', 'style', 'ai', 'help']) expect(dropdown(id, 'simple')).toEqual(dropdown(id, 'all'));
  });
});

describe('AI menu', () => {
  it('says "Make a picture with AI…", not "Generate asset…"', () => {
    const items = dropdown('ai');
    expect(items).toEqual(['Cut out a photo…', 'Make a picture with AI…', '—', 'AI server status']);
  });
});

describe('every drop-down has a name', () => {
  it.each([
    ['file', 'File'],
    ['edit', 'Edit'],
    ['style', 'Style'],
    ['ai', 'AI'],
    ['view', 'View'],
    ['help', 'Help'],
  ])('%s', (id, name) => {
    openMenu(id);
    const html = renderToStaticMarkup(<MenuBar />);
    expect(html).toMatch(new RegExp(`class="pk-menu [^"]*pk-dropdown" role="menu" tabindex="-1" aria-label="${name}"`));
    expect(html.match(/role="menu"/g)).toHaveLength(1);
  });
});

describe('Help > Reference library', () => {
  it('opens the full-screen library (not just the side panel)', async () => {
    st().setUi({ rightTab: 'layers' });
    await A.openReferences();
    expect(lib.open).toHaveBeenCalledTimes(1);
    expect(st().ui.rightTab).toBe('layers');
  });

  it('the Help menu item is the one that calls it', () => {
    expect(dropdown('help')).toContain('Reference library');
  });
});
