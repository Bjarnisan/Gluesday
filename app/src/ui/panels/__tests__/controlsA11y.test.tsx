/**
 * Keyboard and screen-reader basics of the panel controls, read
 * from static markup.
 * - a collapsible section's caret is a real button with aria-expanded; `defaultCollapsed` folds it until the user
 *   clicks the caret (the stored choice wins);
 * - the override mark (↺) is in the Tab order and named; a NumField is named "X (mm)";
 * - the layer list is a tree (flat treeitem rows with levels) with one tabbable row; the Card row is a button outside it;
 * - the toolbar's "?" is a button; a capture control with a `disabled` reason is greyed out with the reason as hint.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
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

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {} } }));
vi.mock('../../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
// zustand renders the store's INITIAL state on the server (getServerSnapshot): read the current state instead
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import { Slider } from '../../kit';
import { NumField, OvrLabel, Section, numFieldName, storedCollapse } from '../controls';
import { LayersPanel } from '../LayersPanel';
import { groupUnits } from '../../../state/groupOps';
import { setGroupClosed } from '../../../state/groupUi';
import { LevelOverride } from '../../level/useInterfaceLevel';
import { Toolbar } from '../Toolbar';
import { CaptureControl, disabledReason } from '../scene/CaptureControls';
import type { CameraLayout, CapControl } from '../scene/captureUi';

const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => {};

beforeEach(() => storage.data.clear());

describe('Section caret (P19)', () => {
  it('is a real button with aria-expanded', () => {
    const h = html(
      <Section level="simple" title="Cut" id="cut" collapsible>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('<button type="button" class="pp-sec-toggle" aria-expanded="true"');
    expect(h).toContain('<p>body</p>');
  });

  it('defaultCollapsed folds it while nothing is stored; a stored choice wins', () => {
    let h = html(
      <Section level="simple" title="Glue" id="glue" collapsible defaultCollapsed>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain('is-collapsed');
    expect(h).not.toContain('<p>body</p>');
    storage.data.set('pp-collapsed:glue', '0');
    h = html(
      <Section level="simple" title="Glue" id="glue" collapsible defaultCollapsed>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('aria-expanded="true"');
    expect(h).toContain('<p>body</p>');
    storage.data.set('pp-collapsed:cut', '1');
    h = html(
      <Section level="simple" title="Cut" id="cut" collapsible>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('aria-expanded="false"');
  });
});

describe('Section fold that follows its default', () => {
  it('storedCollapse: the user\'s fold (1 folded, 0 open), null while they have not chosen', () => {
    expect(storedCollapse('pp-collapsed:height')).toBeNull();
    storage.data.set('pp-collapsed:height', '1');
    expect(storedCollapse('pp-collapsed:height')).toBe(true);
    storage.data.set('pp-collapsed:height', '0');
    expect(storedCollapse('pp-collapsed:height')).toBe(false);
    storage.data.set('pp-collapsed:height', 'x');
    expect(storedCollapse('pp-collapsed:height')).toBeNull();
  });

  it('storedCollapse is null where storage cannot be read', () => {
    const real = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: () => {
          throw new Error('denied');
        },
      },
      configurable: true,
      writable: true,
    });
    try {
      expect(storedCollapse('pp-collapsed:height')).toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true, writable: true });
    }
  });
});

describe('override mark and NumField (P20, P21)', () => {
  it('the ↺ mark is in the Tab order and named', () => {
    const h = html(<OvrLabel text="Skill" overridden onReset={noop} />);
    expect(h).toContain('tabindex="0"');
    expect(h).toContain('aria-label="Follow the style again"');
    expect(h).toContain('role="button"');
    expect(html(<OvrLabel text="Skill" />)).not.toContain('pp-ovr-dot');
  });

  it('a slider labelled with an OvrLabel element is named by its text, with or without the mark', () => {
    const slider = (label: ReactElement) => html(<Slider label={label} fx="skill" value={0.5} min={0} max={1} onChange={noop} />);
    expect(slider(<OvrLabel text="Skill" overridden onReset={noop} />)).toContain('aria-label="Skill"');
    expect(slider(<OvrLabel text="Skill" />)).toContain('aria-label="Skill"');
  });

  it('NumField is named by its label and unit', () => {
    expect(html(<NumField label="X" suffix="mm" value={12.5} onChange={noop} />)).toContain('aria-label="X (mm)"');
    expect(html(<NumField label="Direction" value={45} onChange={noop} ariaLabel="Light direction (degrees)" />)).toContain('aria-label="Light direction (degrees)"');
    expect(numFieldName('W')).toBe('W');
    expect(numFieldName(<b>W</b>, 'mm')).toBeUndefined();
  });
});

/** The opening tags of the tree's rows, and one attribute of a tag. */
const rowTags = (h: string): string[] => h.match(/<div[^>]*role="treeitem"[^>]*>/g) ?? [];
const attr = (tag: string, name: string): string | null => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;

describe('Layers tree (P39, P40, P42; LAYER_GROUPS 6.1)', () => {
  const flatCard = () => {
    const p = createProject();
    const layers = [createShapeLayer(p, 'star'), createTextLayer(p, 'NOEL'), createTapeLayer(p, 200, 200)];
    useStore.getState().setProject({ ...p, layers }, { resetHistory: true });
    return layers;
  };

  it('a tree of treeitem rows with exactly one tabbable row; the Card row is a button outside it', () => {
    const layers = flatCard();
    useStore.getState().select([layers[1].id]);
    const h = html(<LayersPanel />);
    expect(h).toContain('role="tree"');
    expect(h).not.toContain('role="listbox"');
    expect(h).not.toContain('role="option"');
    expect(h).toContain('aria-label="Pieces and groups on the card"');
    expect(h).toContain('aria-multiselectable="true"');
    const rows = rowTags(h);
    expect(rows).toHaveLength(3);
    expect(rows.filter((t) => attr(t, 'tabindex') === '0')).toHaveLength(1);
    // the tabbable row is the picked one
    const tab = rows.find((t) => attr(t, 'tabindex') === '0')!;
    expect(attr(tab, 'data-layer-id')).toBe(layers[1].id);
    expect(attr(tab, 'aria-selected')).toBe('true');
    expect(h).toMatch(/class="lp-card-row[^"]*" role="button" tabindex="0"/);
    // the card row is not inside the tree
    expect(h.indexOf('lp-card-row')).toBeGreaterThan(h.lastIndexOf('role="treeitem"'));
    expect(h).toContain('title="The card itself: open the Style tab"');
  });

  it('a flat card: one level, positions in the set, no aria-expanded, no caret column', () => {
    flatCard();
    useStore.getState().select([]);
    const h = html(<LayersPanel />);
    const rows = rowTags(h);
    rows.forEach((t, i) => {
      expect(attr(t, 'aria-level')).toBe('1');
      expect(attr(t, 'aria-posinset')).toBe(String(i + 1));
      expect(attr(t, 'aria-setsize')).toBe('3');
      expect(t).not.toContain('aria-expanded');
      expect(attr(t, 'data-group-id')).toBeNull();
    });
    expect(h).not.toContain('lp-cell-caret');
    expect(h).not.toContain('has-groups');
    // (a flat card is as it was: the header counts the pieces)
    expect(h).toContain('Layers (3)');
  });

  it('every row is named by what it is: name, kind, and what is on or off', () => {
    const layers = flatCard();
    layers[2].visible = false;
    layers[0].locked = true;
    useStore.getState().setProject({ ...useStore.getState().project, layers }, { resetHistory: true });
    useStore.getState().select([]);
    const names = rowTags(html(<LayersPanel />)).map((t) => attr(t, 'aria-label'));
    // top of the stack first: tape, lettering, star
    expect(names[0]).toMatch(/, tape, hidden$/);
    expect(names[1]).toMatch(/, lettering$/i);
    expect(names[2]).toMatch(/, locked$/);
  });

  it('the eye and the lock are named by the ACTION, out of the Tab order, and carry no aria-pressed', () => {
    const layers = flatCard();
    useStore.getState().select([layers[1].id]);
    const h = html(<LayersPanel />);
    const eyes = h.match(/<button[^>]*aria-label="(?:Hide|Show) [^"]+"[^>]*>/g) ?? [];
    // (a piece row's lock is an All settings control: at Simple only a locked row shows one)
    const all = html(
      <LevelOverride level="all">
        <LayersPanel />
      </LevelOverride>,
    );
    const locks = all.match(/<button[^>]*aria-label="(?:Lock|Unlock) [^"]+"[^>]*>/g) ?? [];
    expect(eyes).toHaveLength(3);
    expect(locks).toHaveLength(3);
    for (const b of [...eyes, ...locks]) {
      expect(b).toContain('tabindex="-1"');
      expect(b).not.toContain('aria-pressed');
    }
    // the tooltip keeps the plain words of before (and the old names are gone)
    expect(h).toContain('title="Hide"');
    expect(all).toContain('title="Lock (stops accidental moves)"');
    expect(h).not.toMatch(/aria-label="(?:Hide|Show|Unlock|Lock \(stops accidental moves\))"/);
    // the ▲ / ▼ buttons are out of the Tab order; one shortcut style; the panel's own action buttons stay in it
    expect(all).toContain('tabindex="-1" aria-label="Raise piece"');
    expect(h).toContain('aria-label="Duplicate (Ctrl+D)"');
    // (CUT-110: its tooltip says that a copy is cut again)
    expect(h).toContain('title="Duplicate (Ctrl+D): the copy is cut again by hand, so it is not an exact twin"');
    expect(h).toContain('aria-label="Bring forward (])"');
    expect(h).not.toMatch(/aria-label="Duplicate \(Ctrl\+D\)"[^>]*tabindex/);
  });

  it('nothing picked: the top row is the tabbable one', () => {
    const layers = flatCard();
    useStore.getState().select([]);
    const rows = rowTags(html(<LayersPanel />));
    const tab = rows.filter((t) => attr(t, 'tabindex') === '0');
    expect(tab).toHaveLength(1);
    expect(attr(tab[0], 'data-layer-id')).toBe(layers[layers.length - 1].id);
  });

  describe('a card with a group', () => {
    const grouped = () => {
      const p = createProject();
      const layers = [createShapeLayer(p, 'star'), createTextLayer(p, 'NOEL'), createShapeLayer(p, 'moon'), createShapeLayer(p, 'heart')];
      useStore.getState().setProject({ ...p, layers }, { resetHistory: true });
      const r = groupUnits([layers[1].id, layers[2].id]);
      expect(r.ok && r.changed).toBe(true);
      useStore.getState().select([]);
      return { layers, groupId: r.groupId! };
    };

    it('the group row is a treeitem with aria-expanded; its pieces sit one level in with their own positions', () => {
      const { layers, groupId } = grouped();
      const h = html(<LayersPanel />);
      const rows = rowTags(h);
      expect(rows).toHaveLength(5);
      const g = rows.find((t) => attr(t, 'data-group-id') === groupId)!;
      expect(attr(g, 'aria-level')).toBe('1');
      expect(attr(g, 'aria-expanded')).toBe('true');
      expect(attr(g, 'aria-label')).toMatch(/^Group 1, group of 2 pieces/);
      expect(attr(g, 'data-layer-id')).toBeNull();
      // the top level holds three nodes: the group and the two loose pieces
      for (const t of rows.filter((x) => attr(x, 'aria-level') === '1')) expect(attr(t, 'aria-setsize')).toBe('3');
      const kids = rows.filter((t) => attr(t, 'aria-level') === '2');
      expect(kids).toHaveLength(2);
      expect(kids.map((t) => attr(t, 'aria-posinset'))).toEqual(['1', '2']);
      for (const t of kids) {
        expect(attr(t, 'aria-setsize')).toBe('2');
        expect(attr(t, 'data-parent-id')).toBe(groupId);
        expect(t).not.toContain('aria-expanded');
      }
      // pieces only have aria-expanded on groups
      expect(rows.filter((t) => t.includes('aria-expanded'))).toHaveLength(1);
      // the header counts pieces, not rows
      expect(h).toContain(`Layers (${layers.length})`);
      // the card has a group, so the pieces keep a caret column and the names line up
      expect(h).toContain('has-groups');
    });

    it('a closed group hides its pieces from the tree and says so', () => {
      const { groupId } = grouped();
      setGroupClosed(groupId, true);
      try {
        const rows = rowTags(html(<LayersPanel />));
        expect(rows).toHaveLength(3);
        expect(attr(rows.find((t) => attr(t, 'data-group-id') === groupId)!, 'aria-expanded')).toBe('false');
        expect(rows.some((t) => attr(t, 'aria-level') === '2')).toBe(false);
      } finally {
        setGroupClosed(groupId, false);
      }
    });

    it('the group row has a caret, an eye and a lock (named by the action, out of the Tab order) and no height stepper', () => {
      const { groupId } = grouped();
      const h = html(<LayersPanel />);
      const start = h.indexOf(`data-group-id="${groupId}"`);
      const row = h.slice(start, h.indexOf('role="treeitem"', start + 10));
      expect(row).toMatch(/<button[^>]*aria-label="Close “Group 1”"[^>]*tabindex="-1"/);
      expect(row).toMatch(/<button[^>]*aria-label="Hide Group 1"[^>]*tabindex="-1"/);
      expect(row).toMatch(/<button[^>]*aria-label="Lock Group 1"[^>]*tabindex="-1"/);
      expect(row).not.toContain('Raise piece');
      expect(row).not.toContain('lp-kind');
      expect(row).toContain('Group of 2 pieces');
    });

    it('picking the group: its row is picked, its pieces are inside it, and the group row is the one Tab stop', () => {
      const { layers, groupId } = grouped();
      useStore.getState().select([layers[1].id, layers[2].id]);
      const rows = rowTags(html(<LayersPanel />));
      const g = rows.find((t) => attr(t, 'data-group-id') === groupId)!;
      expect(attr(g, 'aria-selected')).toBe('true');
      expect(g).toContain('is-selected');
      expect(g).toContain('tabindex="0"');
      const kids = rows.filter((t) => attr(t, 'aria-level') === '2');
      for (const t of kids) {
        expect(attr(t, 'aria-selected')).toBe('true');
        expect(t).toContain('is-inside');
        expect(t).not.toContain('is-selected');
        expect(attr(t, 'tabindex')).toBe('-1');
      }
      expect(rows.filter((t) => attr(t, 'tabindex') === '0')).toHaveLength(1);
    });

    it('one piece of the group picked: the piece is the row, the group row only says "some inside" when it is closed', () => {
      const { layers, groupId } = grouped();
      useStore.getState().select([layers[2].id]);
      let rows = rowTags(html(<LayersPanel />));
      const open = rows.find((t) => attr(t, 'data-group-id') === groupId)!;
      expect(attr(open, 'aria-selected')).toBe('false');
      expect(open).not.toContain('has-pick-inside');
      expect(attr(rows.find((t) => attr(t, 'data-layer-id') === layers[2].id)!, 'tabindex')).toBe('0');
      setGroupClosed(groupId, true);
      try {
        // (the card opens a group around a picked piece; here the list is read as it stands, before that effect runs)
        rows = rowTags(html(<LayersPanel />));
        const closed = rows.find((t) => attr(t, 'data-group-id') === groupId)!;
        expect(closed).toContain('has-pick-inside');
        expect(attr(closed, 'aria-selected')).toBe('false');
        expect(attr(closed, 'tabindex')).toBe('0');
      } finally {
        setGroupClosed(groupId, false);
      }
    });
  });
});

describe('Layers tree levels (UI-92)', () => {
  const grouped = () => {
    const p = createProject();
    const layers = [createShapeLayer(p, 'star'), createTextLayer(p, 'NOEL'), createShapeLayer(p, 'moon')];
    useStore.getState().setProject({ ...p, layers }, { resetHistory: true });
    groupUnits([layers[0].id, layers[1].id]);
    useStore.getState().select([]);
  };

  it('the caret, eye and lock of a group row are basic: each sits in a Setting that shows at Simple and at All, and the columns stay', () => {
    grouped();
    for (const level of ['simple', 'all'] as const) {
      const h = html(
        <LevelOverride level={level}>
          <LayersPanel />
        </LevelOverride>,
      );
      expect(h, level).toContain('aria-label="Close “Group 1”"');
      expect(h, level).toContain('aria-label="Hide Group 1"');
      expect(h, level).toContain('aria-label="Lock Group 1"');
      // one level wrapper for each of the three controls of the one group row
      const groupRow = h.slice(h.indexOf('aria-label="Close “Group 1”"') - 400, h.indexOf('aria-label="Lock Group 1"'));
      expect(groupRow.match(/class="lv-setting" data-level="simple"/g) ?? [], level).toHaveLength(3);
      // a piece row: its lock and the raise and lower buttons are All settings only; at Simple they are in the right-click menu and in Height
      expect(/aria-label="Lock (?!Group)/.test(h), level).toBe(level === 'all');
      expect(h.includes('aria-label="Raise piece"'), level).toBe(level === 'all');
      // the fixed columns are always there, whatever a Setting does
      for (const col of ['lp-cell-caret', 'lp-cell-eye', 'lp-cell-lock']) expect(h, `${level} ${col}`).toContain(col);
    }
  });

  it('Simple: a locked piece shows its lock, and so does a piece whose group is locked', () => {
    grouped();
    const p = useStore.getState().project;
    useStore.getState().setProject({ ...p, layers: p.layers.map((l, i) => (i === 2 ? { ...l, locked: true } : l)) }, { resetHistory: true });
    const h = html(
      <LevelOverride level="simple">
        <LayersPanel />
      </LevelOverride>,
    );
    expect(h.match(/aria-label="Unlock [^"]+"/g) ?? []).toHaveLength(1);
  });

  it('the tree is one quiet scope (no "more settings" chip on a list)', () => {
    grouped();
    const h = html(
      <LevelOverride level="simple">
        <LayersPanel />
      </LevelOverride>,
    );
    expect(h).not.toMatch(/lv-more|more settings/i);
  });
});

describe('Toolbar help mark (P45)', () => {
  it('is a button named after the tool hint', () => {
    useStore.getState().setUi({ tool: 'select' });
    const h = html(<Toolbar />);
    expect(h).toMatch(/<button type="button" class="tb-help" title="[^"]+" aria-label="Help: [^"]+">\?<\/button>/);
  });
});

describe('capture controls with a reason to be off (P49)', () => {
  const L = {} as CameraLayout;
  const slider = { kind: 'slider', id: 'focus', label: 'Focus', value: 0.5, min: 0, max: 1, step: 0.01, hint: 'Where it is sharp', patch: () => ({}) };

  it('disabledReason reads a non-empty string only', () => {
    expect(disabledReason({ disabled: 'Make Depth of field shallower first' })).toBe('Make Depth of field shallower first');
    expect(disabledReason({ disabled: '' })).toBeUndefined();
    expect(disabledReason({ disabled: true })).toBeUndefined();
    expect(disabledReason({})).toBeUndefined();
  });

  it('a slider with a reason is disabled and says why; without one it is as before', () => {
    const off = html(<CaptureControl L={L} ctl={{ ...slider, disabled: 'Make Depth of field shallower first' } as unknown as CapControl} />);
    expect(off).toContain('is-disabled');
    expect(off).toContain('title="Make Depth of field shallower first"');
    expect(off).toMatch(/<input type="range"[^>]*disabled=""/);
    const on = html(<CaptureControl L={L} ctl={slider as unknown as CapControl} />);
    expect(on).not.toContain('is-disabled');
    expect(on).toContain('title="Where it is sharp"');
  });

  it('chips with a reason: every option is off and carries the reason', () => {
    const chips = { kind: 'chips', id: 'lid', label: 'Lid', value: 'open', columns: 2, hint: 'h', options: [{ value: 'open', label: 'Open', hint: 'a' }, { value: 'closed', label: 'Closed', hint: 'b' }], patch: () => ({}), disabled: 'Show the scanner bed first' };
    const h = html(<CaptureControl L={L} ctl={chips as unknown as CapControl} />);
    expect(h.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(h.match(/title="Show the scanner bed first"/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
