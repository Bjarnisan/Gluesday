/**
 * Layer groups in the menus (ui/menus/groupMenu.ts, docs/LAYER_GROUPS.md sections 6.8 and 8): the Edit menu's group rows, "Put in a
 * group" and its list, "Take out of", "Select group members", the undo and redo words as the steps wrote them (no lower-casing),
 * and the status bar's words for a pick that holds a group.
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

vi.mock('../../ai/useAiStatus', () => ({ useAiStatus: () => ({ state: 'offline', health: null, checkedAt: 0, message: '' }) }));
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { endCoalesce, useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { mk, type MkOpts, type Spec } from '../../../model/__tests__/groupsKit';
import { validateGroups } from '../../../model/groups';
import { MenuBar } from '../MenuBar';
import { StatusBar } from '../StatusBar';
import { useMenuUi } from '../menuStore';
import { GROUP_WORDS, groupEditItems, groupMenuItems, groupMenuState, pickSummary, putInTargets, selectGroupMembers } from '../groupMenu';
import type { MenuItem } from '../NotepadMenu';

const st = () => useStore.getState();

function open(spec: readonly Spec[], opts?: MkOpts) {
  st().setProject(mk(spec, opts), { savedName: 'Menus', resetHistory: true });
  endCoalesce();
  st().select([]);
}

/** Two groups, a loose piece on each side: star, [Snow: a b c], moon, [Sleigh: d e], tree. */
const card = (opts: MkOpts = {}) => open(['star', ['Snow', 'a', 'b', 'c'], 'moon', ['Sleigh', 'd', 'e'], 'tree'], { ...opts, groups: { Snow: { name: 'Snowman' }, Sleigh: { name: 'Sleigh' }, ...opts.groups } });

const labels = (items: MenuItem[]) => items.map((i) => i.label);

beforeEach(() => {
  storage.data.clear();
  st().setProject(createProject(), { resetHistory: true });
  st().setUi({ status: 'Ready', dialog: null });
});

describe('groupMenuState', () => {
  it('two loose pieces can be grouped; one cannot, and a whole group says it is one already', () => {
    card();
    expect(groupMenuState(st().project, ['star', 'moon'])).toMatchObject({ canGroup: true, groupWhy: null, canUngroup: false });
    expect(groupMenuState(st().project, ['star'])).toMatchObject({ canGroup: false, groupWhy: GROUP_WORDS.needTwo });
    expect(groupMenuState(st().project, ['a', 'b', 'c'])).toMatchObject({ canGroup: false, groupWhy: GROUP_WORDS.alreadyGroup, canUngroup: true });
    expect(groupMenuState(st().project, [])).toMatchObject({ canGroup: false, canUngroup: false, takeOutOf: null });
  });

  it('Take out names the group the topmost picked unit is in', () => {
    card();
    expect(groupMenuState(st().project, ['b'])).toMatchObject({ takeOutOf: { id: 'Snow', name: 'Snowman' } });
    expect(groupMenuState(st().project, ['star']).takeOutOf).toBeNull();
  });

  it('Select group members lists what is missing from the groups the pick sits in', () => {
    card();
    expect(groupMenuState(st().project, ['b']).memberPieces).toEqual(['a', 'c']);
    expect(groupMenuState(st().project, ['a', 'b', 'c']).memberPieces).toEqual([]);
    expect(groupMenuState(st().project, ['a', 'b', 'c']).inAGroup).toBe(true);
    expect(groupMenuState(st().project, ['star']).inAGroup).toBe(false);
  });
});

describe('putInTargets', () => {
  it('lists the groups that can take the pick, nearest first; never the group it is already in', () => {
    card();
    // moon sits between the two groups: Snowman (z 1-3) is nearer than Sleigh (z 5-6)
    expect(putInTargets(st().project, ['moon']).map((g) => g.name)).toEqual(['Snowman', 'Sleigh']);
    expect(putInTargets(st().project, ['tree']).map((g) => g.name)).toEqual(['Sleigh', 'Snowman']);
    expect(putInTargets(st().project, ['a']).map((g) => g.name)).toEqual(['Sleigh']);
  });

  it('a whole group is not offered itself, and one level deep means no group goes into another', () => {
    card();
    expect(putInTargets(st().project, ['a', 'b', 'c'])).toEqual([]);
  });

  it('a card without groups, or an empty pick, has none', () => {
    open(['x', 'y']);
    expect(putInTargets(st().project, ['x'])).toEqual([]);
    card();
    expect(putInTargets(st().project, [])).toEqual([]);
  });
});

describe('groupMenuItems / groupEditItems', () => {
  it('the right-click set only offers what applies, with icons', () => {
    card();
    const items = groupMenuItems(groupMenuState(st().project, ['star', 'moon']));
    expect(labels(items)).toEqual(['Group', 'Put in a group']);
    expect(items[0]).toMatchObject({ icon: 'group', accel: 'Ctrl+G', hint: GROUP_WORDS.groupHint });
    expect(labels(items[1].submenu!)).toEqual(['Snowman', 'Sleigh']);
  });

  it('a piece inside a group: Ungroup (its group), Put in a group, and Take out of “Snowman”', () => {
    card();
    expect(labels(groupMenuItems(groupMenuState(st().project, ['b'])))).toEqual(['Ungroup', 'Put in a group', 'Take out of “Snowman”']);
  });

  it('the Edit set always shows Group and Ungroup, greyed with the reason', () => {
    card();
    const rows = groupEditItems(groupMenuState(st().project, ['star']));
    expect(labels(rows).slice(0, 2)).toEqual(['Group', 'Ungroup']);
    expect(rows[0]).toMatchObject({ disabled: true, hint: GROUP_WORDS.needTwo });
    expect(rows[1]).toMatchObject({ disabled: true, icon: 'ungroup', hint: GROUP_WORDS.noGroupPicked });
    expect(labels(rows)).not.toContain('Select group members');
  });

  it('Select group members shows for a pick in a group, and is greyed when every member is picked', () => {
    card();
    const some = groupEditItems(groupMenuState(st().project, ['b'])).find((i) => i.id === 'select-members')!;
    expect(some).toMatchObject({ label: 'Select group members', disabled: false });
    const all = groupEditItems(groupMenuState(st().project, ['a', 'b', 'c'])).find((i) => i.id === 'select-members')!;
    expect(all.disabled).toBe(true);
  });

  it('every group row is a 44 px row (`tall`), the submenu rows too', () => {
    card();
    const rows = [...groupEditItems(groupMenuState(st().project, ['b'])), ...groupMenuItems(groupMenuState(st().project, ['star', 'moon']))];
    const tall = rows.filter((i) => /^(Group|Ungroup|Put in a group|Take out of|Select group members)/.test(i.label));
    expect(tall.length).toBeGreaterThanOrEqual(5);
    expect(tall.every((i) => i.tall === true)).toBe(true);
    const put = groupMenuItems(groupMenuState(st().project, ['star', 'moon'])).find((i) => i.id === 'put-in')!;
    expect(put.submenu!.every((i) => i.tall === true)).toBe(true);
  });

  it('nothing while the menu is closed', () => {
    expect(groupEditItems(null)).toEqual([]);
  });

  it('the actions are the group operations: Group is one undo step with the plain label, Put in moves into the chosen group', () => {
    card();
    st().select(['star', 'moon']);
    const rows = groupMenuItems(groupMenuState(st().project, st().selection));
    rows[0].action!();
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Group 2 pieces');
    expect(validateGroups(st().project)).toBeNull();
    // put the tree into Sleigh through the submenu
    card();
    st().select(['tree']);
    const put = groupMenuItems(groupMenuState(st().project, ['tree'])).find((i) => i.id === 'put-in')!;
    put.submenu!.find((i) => i.label === 'Sleigh')!.action!();
    expect(st().project.groups!.parent['tree']).toBe('Sleigh');
    expect(st().past).toHaveLength(1);
    expect(validateGroups(st().project)).toBeNull();
  });

  it('selectGroupMembers picks the rest of the group and leaves the pick alone when there is nothing to add', () => {
    card();
    st().select(['b']);
    expect(selectGroupMembers()).toBe(true);
    expect([...st().selection].sort()).toEqual(['a', 'b', 'c']);
    expect(selectGroupMembers()).toBe(false);
    expect(st().past).toHaveLength(0);
  });
});

describe('the Edit menu on screen', () => {
  const edit = (): string[] => {
    useMenuUi.getInitialState().openMenu = 'edit';
    const html = renderToStaticMarkup(<MenuBar />);
    const sheet = html.slice(html.indexOf('pk-dropdown'));
    return [...sheet.matchAll(/class="pk-menu-sep"|class="pk-menu-label">([^<]*)</g)].map((m) => (m[1] === undefined ? '—' : m[1]));
  };
  const initial = () => useStore.getInitialState();

  beforeEach(() => {
    initial().past = [];
    initial().future = [];
    initial().selection = [];
    useMenuUi.getInitialState().openMenu = null;
  });

  it('undo and redo say the step as it was written: a quoted group name keeps its capitals', () => {
    initial().past = [{ label: 'Hide group “Sleigh”' } as never];
    initial().future = [{ label: 'Group 3 pieces' } as never];
    const rows = edit();
    expect(rows[0]).toBe('Undo Hide group “Sleigh”');
    expect(rows[1]).toBe('Redo Group 3 pieces');
  });

  it('with nothing in the history they say Undo and Redo', () => {
    expect(edit().slice(0, 2)).toEqual(['Undo', 'Redo']);
  });

  it('has Group and Ungroup between Delete and Select all, and the group name in Take out', () => {
    card();
    initial().project = st().project;
    initial().selection = ['b'];
    const rows = edit();
    expect(rows.slice(0, 6)).toEqual(['Undo', 'Redo', '—', 'Paste photo from clipboard', 'Duplicate', 'Delete']);
    expect(rows).toContain('Group');
    expect(rows).toContain('Ungroup');
    expect(rows).toContain('Put in a group');
    expect(rows).toContain('Take out of “Snowman”');
    expect(rows).toContain('Select group members');
    expect(rows.indexOf('Group')).toBeGreaterThan(rows.indexOf('Delete'));
    expect(rows.indexOf('Select all')).toBeGreaterThan(rows.indexOf('Select group members'));
    // (then the editing-mode radio group, DOC-092)
    expect(rows.slice(rows.indexOf('Select all'), rows.indexOf('Select none') + 1)).toEqual(['Select all', 'Select none']);
    expect(rows.slice(-3)).toEqual(['Leaves no mark', 'Leaves a mark', 'Not allowed']);
  });

  it('a closed menu builds no group rows', () => {
    card();
    initial().project = st().project;
    initial().selection = ['b'];
    useMenuUi.getInitialState().openMenu = null;
    const html = renderToStaticMarkup(<MenuBar />);
    expect(html).not.toContain('Select group members');
  });
});

describe('pickSummary and the status bar', () => {
  it('no group: today\'s words and count', () => {
    card();
    expect(pickSummary(st().project, ['star', 'moon'])).toEqual({ units: 2, text: '2 selected' });
    expect(pickSummary(st().project, [])).toEqual({ units: 0, text: '' });
  });

  it('a whole group counts once and is named', () => {
    card();
    expect(pickSummary(st().project, ['a', 'b', 'c'])).toEqual({ units: 1, text: 'Snowman (group of 3) picked' });
  });

  it('a piece inside a group is a piece', () => {
    card();
    expect(pickSummary(st().project, ['b'])).toEqual({ units: 1, text: '1 selected' });
  });

  it('several units say groups and pieces', () => {
    card();
    expect(pickSummary(st().project, ['a', 'b', 'c', 'd', 'e', 'star'])).toEqual({ units: 3, text: '2 groups and 1 piece picked' });
    expect(pickSummary(st().project, ['a', 'b', 'c', 'd', 'e'])).toEqual({ units: 2, text: '2 groups picked' });
  });

  it('the status bar tooltip carries the words', () => {
    card();
    useStore.getInitialState().project = st().project;
    useStore.getInitialState().selection = ['a', 'b', 'c'];
    const html = renderToStaticMarkup(<StatusBar />).replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
    expect(html).toContain('Snowman (group of 3) picked');
    useStore.getInitialState().selection = [];
  });
});
