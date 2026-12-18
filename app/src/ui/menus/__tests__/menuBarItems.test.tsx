/**
 * The menu bar's drop-downs:
 * - View: Render view and Show cut lines first (they change the picture), then Fit card, the zooms and Print size;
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
import * as A from '../actions';

const st = () => useStore.getState();

/**
 * Opens a menu for the next render. Server rendering reads a store's initial state, not its current one, so the
 * open menu is written into the initial state (put back in beforeEach).
 */
function openMenu(id: string | null): void {
  useMenuUi.getInitialState().openMenu = id;
}

/** The open drop-down as a list: each item's label (with its shortcut after " | "), "—" for a separator. */
function dropdown(id: string): string[] {
  openMenu(id);
  const html = renderToStaticMarkup(<MenuBar />);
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
  openMenu(null);
});

describe('View menu', () => {
  it('Render view and Show cut lines first, then Fit card, the zooms and Print size', () => {
    expect(dropdown('view')).toEqual([
      'Render view | R',
      'Show cut lines',
      '—',
      'Fit card | Ctrl+0',
      'Zoom in | Ctrl++',
      'Zoom out | Ctrl+−',
      'Actual pixels (100%) | Ctrl+1',
      'Print size',
    ]);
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
