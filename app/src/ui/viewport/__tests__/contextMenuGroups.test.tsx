/**
 * The right-click menu and layer groups (ui/viewport/ContextMenu.tsx): the item lists per state, read from the pure builders
 * `pieceItems` / `cardItems`, and what the items DO on the real store:
 *  - Group (two or more units) and Ungroup (a group, or a piece of one), `Pick just this piece`, `Pick the whole group`,
 *    `Take out of “Snowman”`, `Flip group` (no Straighten on a group);
 *  - a piece locked or hidden only by its group reads `Unlock “Snowman”` / `Show “Snowman”` and acts on the group (no layer object changes);
 *  - `Show hidden pieces (n)` counts pieces hidden through a group and shows them in one step; Select all skips them;
 *  - a flat card keeps today's list word for word; no direct read of a piece's own eye or lock is left in the file.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => undefined }));
// the middle of the picked box comes from the canvas geometry: a fixed one here (the box centre x is 500)
vi.mock('../../panels/groupBox', () => ({ atPickedCentre: (act: (c: number[]) => void) => act([500, 400]) }));

import { endCoalesce, useStore } from '../../../state/store';
import { mk, type MkOpts, type Spec } from '../../../model/__tests__/groupsKit';
import { groupIndex, validateGroups } from '../../../model/groups';
import type { Project } from '../../../model/types';
import type { MenuItem } from '../../menus/NotepadMenu';
import { ContextMenu, GROUP_MENU, cardItems, pieceItems } from '../ContextMenu';
import { readSrc } from '../../level/__tests__/nodeFs';

const st = () => useStore.getState();
const rows = (items: MenuItem[]) => items.filter((i) => !i.separator && !i.heading);
const labels = (items: MenuItem[]) => rows(items).map((i) => i.label);
const accels = (items: MenuItem[]) => rows(items).flatMap((i) => (i.accel ? [i.accel] : []));
const byId = (items: MenuItem[], id: string): MenuItem => {
  const it = items.find((i) => i.id === id);
  expect(it, `an item "${id}" in ${labels(items).join(' | ')}`).toBeDefined();
  return it!;
};
const heading = (items: MenuItem[]) => items.find((i) => i.heading)!.label;

function open(spec: readonly Spec[], opts?: MkOpts): Project {
  const p = mk(spec, opts);
  st().setProject(p, { savedName: 'Menu', resetHistory: true });
  endCoalesce();
  st().setUi({ status: 'Ready' });
  return p;
}
/** star, then the group G "Snowman" holding a b c, then moon. */
const snow = (opts: MkOpts = {}) => open(['star', ['G', 'a', 'b', 'c'], 'moon'], { ...opts, groups: { G: { name: 'Snowman', ...opts.groups?.G } } });
const items = (sel: string[], hit: string | null = null): MenuItem[] => {
  st().select(sel);
  return pieceItems(st().project, st().selection, hit);
};
const layer = (id: string) => st().project.layers.find((l) => l.id === id)!;
const lastLabel = () => st().past[st().past.length - 1]?.label;

beforeEach(() => {
  st().setUi({ status: 'Ready' });
});

const TODAY = ['New wobble', 'Duplicate', 'Duplicate exactly', 'Copy', 'Cut', 'Bring to front', 'Bring forward', 'Send backward', 'Send to back', 'Make it move', 'Flip (mirror)', 'Straighten', 'Make loose', 'Lock in place', 'Hide', 'Delete'];

describe('a flat card keeps today\'s menu', () => {
  it('one piece: the same items, in the same order, with the same keys', () => {
    open(['a', 'b', 'c']);
    const it = items(['b']);
    expect(heading(it)).toBe('b');
    expect(labels(it)).toEqual(TODAY);
    expect(accels(it)).toEqual(['Ctrl+D', 'Ctrl+Shift+D', 'Ctrl+C', 'Ctrl+X', 'Shift+]', ']', '[', 'Shift+[', 'Del']);
  });

  it('two pieces: the same plus Group (Ctrl+G) after the restack items; no Ungroup, no pick items', () => {
    open(['a', 'b', 'c']);
    const it = items(['a', 'b']);
    expect(heading(it)).toBe('2 pieces');
    expect(labels(it)).toEqual(['New wobble', 'Duplicate', 'Duplicate exactly', 'Copy', 'Cut', 'Bring to front', 'Bring forward', 'Send backward', 'Send to back', 'Group', 'Make it move', 'Flip (mirror)', 'Straighten', 'Make loose', 'Lock in place', 'Hide', 'Delete']);
    expect(byId(it, 'group')).toMatchObject({ accel: 'Ctrl+G', hint: 'Keep the picked pieces together so they move as one' });
  });

  it('the old lock and hide still work on one flat piece (labels Lock and Hide, the piece\'s own flag)', () => {
    open(['a', 'b']);
    byId(items(['a']), 'lock').action!();
    expect(layer('a').locked).toBe(true);
    expect(lastLabel()).toBe('Lock');
    expect(byId(items(['a']), 'lock').label).toBe('Unlock');
    byId(items(['a']), 'lock').action!();
    expect(layer('a').locked).toBe(false);
    expect(lastLabel()).toBe('Unlock');
    byId(items(['b']), 'hide').action!();
    expect(layer('b').visible).toBe(false);
    expect(lastLabel()).toBe('Hide');
    expect(st().selection).toEqual([]);
  });
});

describe('Group, Ungroup and the picks', () => {
  it('a whole group picked: Ungroup (Ctrl+Shift+G), Flip group, the heading; no Group, no Straighten, no Take out', () => {
    snow();
    const it = items(['a', 'b', 'c']);
    expect(heading(it)).toBe('Snowman · 3 pieces');
    expect(labels(it)).toEqual(['New wobble', 'Duplicate', 'Duplicate exactly', 'Copy', 'Cut', 'Bring to front', 'Bring forward', 'Send backward', 'Send to back', 'Ungroup', 'Flip group', 'Lock in place', 'Hide', 'Delete']);
    expect(byId(it, 'ungroup')).toMatchObject({ accel: 'Ctrl+Shift+G', hint: 'Let the pieces in this group go their own ways again' });
  });

  it('a whole group, and the pointer over one of its pieces: Pick just this piece (it picks that piece)', () => {
    snow();
    const it = items(['a', 'b', 'c'], 'b');
    expect(labels(it)).toContain('Pick just this piece');
    expect(labels(it)).not.toContain('Pick the whole group');
    byId(it, 'pick-piece').action!();
    expect(st().selection).toEqual(['b']);
  });

  it('the pointer over nothing of the pick: no Pick just this piece', () => {
    snow();
    expect(labels(items(['a', 'b', 'c'], null))).not.toContain('Pick just this piece');
    expect(labels(items(['a', 'b', 'c'], 'star'))).not.toContain('Pick just this piece');
  });

  it('one piece of a group: Take out of “Snowman”, Pick the whole group, Ungroup; the one-piece Flip and Straighten stay', () => {
    snow();
    const it = items(['b']);
    expect(labels(it)).toEqual(['New wobble', 'Duplicate', 'Duplicate exactly', 'Copy', 'Cut', 'Bring to front', 'Bring forward', 'Send backward', 'Send to back', 'Ungroup', 'Take out of “Snowman”', 'Pick the whole group', 'Flip (mirror)', 'Straighten', 'Lock in place', 'Hide', 'Delete']);
    byId(it, 'pick-group').action!();
    expect(st().selection).toEqual(['a', 'b', 'c']);
  });

  it('Take out takes the piece out of its group (Alt+Shift+Left): one step, the group stays with the rest', () => {
    snow();
    byId(items(['a']), 'take-out').action!();
    expect(groupIndex(st().project).parentOf('a')).toBeUndefined();
    expect(groupIndex(st().project).parentOf('b')).toBe('G');
    expect(lastLabel()).toBe('Take “a” out of “Snowman”');
    expect(validateGroups(st().project)).toBeNull();
  });

  it('Group makes one step "Group 2 pieces"; Ungroup of a picked piece frees its group (the freed pieces stay picked)', () => {
    open(['a', 'b', 'c']);
    byId(items(['a', 'b']), 'group').action!();
    expect(lastLabel()).toBe('Group 2 pieces');
    expect(groupIndex(st().project).parentOf('a')).toBe('g_1');
    byId(items(['a']), 'ungroup').action!();
    expect(lastLabel()).toBe('Ungroup “Group 1”');
    expect(st().project.groups).toBeUndefined();
    expect(st().selection).toEqual(['a', 'b']);
  });

  it('a partial pick of two pieces of a group: Group (them), Ungroup, Pick the whole group, Take out', () => {
    snow();
    const it = items(['a', 'b']);
    expect(labels(it)).toEqual(expect.arrayContaining(['Group', 'Ungroup', 'Take out of “Snowman”', 'Pick the whole group']));
  });

  it('the names are cut to 24 characters', () => {
    snow({ groups: { G: { name: 'The very long name of a group of paper' } } });
    expect(heading(items(['a', 'b', 'c']))).toBe('The very long name of a… · 3 pieces');
    expect(labels(items(['b']))).toContain('Take out of “The very long name of a…”');
  });

  it('the words are exactly section 8\'s', () => {
    expect(GROUP_MENU.group).toBe('Group');
    expect(GROUP_MENU.ungroup).toBe('Ungroup');
    expect(GROUP_MENU.pickJust).toBe('Pick just this piece');
    expect(GROUP_MENU.pickWhole).toBe('Pick the whole group');
    expect(GROUP_MENU.flipGroup).toBe('Flip group');
    expect(GROUP_MENU.takeOut('Snowman')).toBe('Take out of “Snowman”');
    expect(GROUP_MENU.unlock('Snowman')).toBe('Unlock “Snowman”');
    expect(GROUP_MENU.show('Snowman')).toBe('Show “Snowman”');
  });
});

describe('Flip group', () => {
  it('mirrors every piece about the box middle in one step "Flip group “Snowman”"; the loose pieces stay', () => {
    snow({ layers: { a: { transform: { x: 100, y: 100, rotation: 0.3, scale: 1, flipX: false } } } });
    byId(items(['a', 'b', 'c']), 'flip').action!();
    expect(lastLabel()).toBe('Flip group “Snowman”');
    expect(layer('a').transform).toMatchObject({ x: 900, rotation: -0.3, flipX: true });
    expect(layer('b').transform.flipX).toBe(true);
    expect(layer('star').transform.flipX).toBe(false);
    expect(st().ui.status).toBe('Flipped “Snowman”');
  });

  it('disabled when every piece is locked (the group is locked)', () => {
    snow({ groups: { G: { locked: true } } });
    expect(byId(items(['a', 'b', 'c']), 'flip').disabled).toBe(true);
  });
});

describe('a piece held only by its group: Lock and Hide act on the group', () => {
  it('locked through its group: "Unlock “Snowman”" clears the group\'s lock and touches no layer', () => {
    snow({ groups: { G: { locked: true } } });
    const before = st().project.layers;
    const it = items(['b']);
    expect(byId(it, 'lock')).toMatchObject({ label: 'Unlock “Snowman”', icon: 'unlock' });
    expect(byId(it, 'del').disabled).toBe(true);
    expect(byId(it, 'cut').disabled).toBe(true);
    byId(it, 'lock').action!();
    expect(lastLabel()).toBe('Unlock group “Snowman”');
    expect(groupIndex(st().project).group('G')!.locked).toBe(false);
    expect(st().project.layers).toBe(before);
    expect(byId(items(['b']), 'lock').label).toBe('Lock in place');
  });

  it('a locked group picked as a whole reads the same', () => {
    snow({ groups: { G: { locked: true } } });
    expect(byId(items(['a', 'b', 'c']), 'lock').label).toBe('Unlock “Snowman”');
  });

  it('Lock in place on a picked group sets the group\'s own lock (one step "Lock group “Snowman”"), no piece is touched', () => {
    snow();
    const before = st().project.layers;
    byId(items(['a', 'b', 'c']), 'lock').action!();
    expect(lastLabel()).toBe('Lock group “Snowman”');
    expect(groupIndex(st().project).group('G')!.locked).toBe(true);
    expect(st().project.layers).toBe(before);
  });

  it('a piece that is also locked by hand: the group alone cannot free it, so the item names no group', () => {
    snow({ groups: { G: { locked: true } }, layers: { b: { locked: true } } });
    const lock = byId(items(['b']), 'lock');
    expect(lock.label).toBe('Unlock');
    lock.action!();
    expect(groupIndex(st().project).group('G')!.locked).toBe(false);
    expect(layer('b').locked).toBe(false);
    expect(lastLabel()).toBe('Unlock');
  });

  it('hidden through its group: "Show “Snowman”" shows the group; what was hidden by hand stays hidden', () => {
    snow({ groups: { G: { visible: false } }, layers: { a: { visible: false } } });
    // b is hidden only by the group
    const it = items(['b']);
    expect(byId(it, 'hide')).toMatchObject({ label: 'Show “Snowman”', icon: 'eye' });
    byId(it, 'hide').action!();
    expect(lastLabel()).toBe('Show group “Snowman”');
    expect(groupIndex(st().project).group('G')!.visible).toBe(true);
    expect(layer('a').visible).toBe(false);
    expect(layer('b').visible).toBe(true);
    expect(st().selection).toEqual(['b']);
  });

  it('Hide on a picked group hides the group (its own eye), drops the pick, and a hidden group reads "Show “Snowman”"', () => {
    snow();
    const before = st().project.layers;
    byId(items(['a', 'b', 'c']), 'hide').action!();
    expect(lastLabel()).toBe('Hide group “Snowman”');
    expect(groupIndex(st().project).group('G')!.visible).toBe(false);
    expect(st().project.layers).toBe(before);
    expect(st().selection).toEqual([]);
    expect(byId(items(['a', 'b', 'c']), 'hide').label).toBe('Show “Snowman”');
  });

  it('a piece hidden by hand inside a visible group reads "Show" and sets its own eye', () => {
    snow({ layers: { b: { visible: false } } });
    const hide = byId(items(['b']), 'hide');
    expect(hide.label).toBe('Show');
    hide.action!();
    expect(layer('b').visible).toBe(true);
    expect(lastLabel()).toBe('Show');
  });
});

describe('Delete, copy and paste read the pick through its groups', () => {
  it('Delete on a picked group removes the group and its pieces in one step "Delete group “Snowman”"', () => {
    snow();
    byId(items(['a', 'b', 'c']), 'del').action!();
    expect(lastLabel()).toBe('Delete group “Snowman”');
    expect(st().project.layers.map((l) => l.id)).toEqual(['star', 'moon']);
    expect(st().project.groups).toBeUndefined();
  });
});

describe('the menu of the empty card', () => {
  it('Show hidden pieces counts the pieces a hidden group hides, and shows them all in one step', () => {
    snow({ groups: { G: { visible: false } }, layers: { moon: { visible: false } } });
    const it = cardItems(st().project, [10, 10]);
    expect(byId(it, 'unhide').label).toBe('Show hidden pieces (4)');
    byId(it, 'unhide').action!();
    expect(lastLabel()).toBe('Show all');
    expect(groupIndex(st().project).group('G')!.visible).toBe(true);
    expect(layer('moon').visible).toBe(true);
    expect(cardItems(st().project, [10, 10]).some((i) => i.id === 'unhide')).toBe(false);
  });

  it('only a group hides pieces: the one step shows the group', () => {
    snow({ groups: { G: { visible: false } } });
    byId(cardItems(st().project, [10, 10]), 'unhide').action!();
    expect(lastLabel()).toBe('Show group “Snowman”');
  });

  it('Select all skips pieces hidden or locked through a group; it is off when none is left', () => {
    snow({ groups: { G: { visible: false } } });
    byId(cardItems(st().project, [0, 0]), 'all').action!();
    expect(st().selection).toEqual(['star', 'moon']);
    snow({ groups: { G: { locked: true } } });
    byId(cardItems(st().project, [0, 0]), 'all').action!();
    expect(st().selection).toEqual(['star', 'moon']);
    open([['G', 'a', 'b']], { groups: { G: { locked: true } } });
    expect(byId(cardItems(st().project, [0, 0]), 'all').disabled).toBe(true);
  });

  it('a flat card: no "Show hidden pieces" unless something is hidden, and the old label and step', () => {
    open(['a', 'b']);
    expect(cardItems(st().project, [0, 0]).some((i) => i.id === 'unhide')).toBe(false);
    st().updateProject((d) => void (d.layers[0].visible = false), { label: 'Hide' });
    const it = cardItems(st().project, [0, 0]);
    expect(byId(it, 'unhide').label).toBe('Show hidden pieces (1)');
    byId(it, 'unhide').action!();
    expect(lastLabel()).toBe('Show all');
    expect(layer('a').visible).toBe(true);
  });
});

describe('the component', () => {
  const state = { x: 20, y: 20, at: [100, 100] as [number, number], viewW: 800, viewH: 600 };
  const labelsOf = (html: string) => [...html.matchAll(/class="pk-menu-label">([^<]*)</g)].map((m) => m[1]);

  it('a picked group: named "Piece menu", with Ungroup and Ctrl+Shift+G', () => {
    snow();
    st().select(['a', 'b', 'c']);
    const html = renderToStaticMarkup(<ContextMenu state={state} onClose={() => {}} />);
    expect(html).toMatch(/aria-label="Piece menu"/);
    expect(labelsOf(html)).toContain('Ungroup');
    expect(html).toContain('Ctrl+Shift+G');
    expect(labelsOf(html)).toContain('Flip group');
  });

  it('on a card with groups and nothing picked: the card menu', () => {
    snow();
    st().select([]);
    const html = renderToStaticMarkup(<ContextMenu state={state} onClose={() => {}} />);
    expect(html).toMatch(/aria-label="Card menu"/);
  });
});

describe('no direct read of a piece\'s eye or lock is left', () => {
  it('ContextMenu.tsx and shortcuts.ts read pieces only through the group index (own flags only in ownFlag)', async () => {
    for (const f of ['ui/viewport/ContextMenu.tsx', 'ui/viewport/shortcuts.ts']) {
      const src = (await readSrc(f)).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      const hits = [...src.matchAll(/\b(?:l|layer|x|d|single)\.(?:visible|locked)\b/g)].map((m) => m[0]);
      expect(hits, f).toEqual([]);
    }
  });
});
