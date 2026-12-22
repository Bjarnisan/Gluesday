/**
 * The Properties card of layer groups (ui/panels/GroupCard.tsx, groupCardText.ts), read from static markup (react-dom/server, no DOM
 * library) and by calling the buttons' handlers on the unrendered element tree:
 *  - one group picked: the note card with the exact strings of docs/LAYER_GROUPS.md section 8, the composition line, the name box, Ungroup,
 *    the "Changes below apply to all ..." line, the panels below (Paper, Cut, Position, ...), and the group Position part;
 *  - two or more units: today's note (word for word on a flat card) plus the 44 px "Group them" button, the group + pieces note;
 *  - one piece of a group: "In “Snowman” — Pick the whole group"; nothing picked: today's text plus the Ctrl+G line;
 *  - a flat card renders what it always did; every control is declared in groupLevels.ts; no blur, 13 px text, 44 px buttons.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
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

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, engine: { builder: { latest: () => undefined, onBuilt: () => () => {} } } }));
vi.mock('../../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
// the middle of the picked box comes from the canvas geometry: a fixed one here
vi.mock('../groupBox', () => ({ atPickedCentre: (act: (c: number[]) => void) => act([500, 400]) }));
// zustand renders the store's INITIAL state on the server (getServerSnapshot): read the current state instead
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { createImageLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import { groupIndex, validateGroups } from '../../../model/groups';
import { mk, mkLayer, type MkOpts, type Spec } from '../../../model/__tests__/groupsKit';
import type { Layer, Project } from '../../../model/types';
import { GroupCard, GroupPosition } from '../GroupCard';
import { PropertiesPanel } from '../PropertiesPanel';
import { GROUP_CARD_TEXT as T, compositionLine, pickState } from '../groupCardText';
import { GROUP_LEVELS, groupControlLevel } from '../groupLevels';
import { LevelOverride } from '../../level/useInterfaceLevel';
import { endCoalesce } from '../../../state/store';
import { readSrc } from '../../level/__tests__/nodeFs';

const st = () => useStore.getState();
const html = (el: ReactElement) => renderToStaticMarkup(el);
/** The text of static markup, tags removed (a link inside a line reads as one sentence). */
const text = (h: string) => h.replace(/<[^>]*>/g, '');

function open(spec: readonly Spec[], opts?: MkOpts): Project {
  const p = mk(spec, opts);
  st().setProject(p, { savedName: 'Group card', resetHistory: true });
  endCoalesce();
  st().setUi({ status: 'Ready' });
  return p;
}

/** A snowman: two photo cut-outs, lettering and tape, in one group `G`, with a loose star below and a loose moon above. */
function snowman(over: { hideBody?: boolean; lock?: boolean; name?: string } = {}): Project {
  const base = mk(['star', ['G', 'img1', 'img2', 'txt', 'tape'], 'moon'], { groups: { G: { name: over.name ?? 'Snowman', locked: !!over.lock } } });
  const img = (id: string) => {
    const l = createImageLayer(base, { sourceAssetId: 'a_src', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 800, h: 600 }, name: id }) as Layer;
    l.id = id;
    return l;
  };
  const txt = createTextLayer(base, 'NOEL') as Layer;
  txt.id = 'txt';
  const tape = createTapeLayer(base, 300, 300) as Layer;
  tape.id = 'tape';
  const by: Record<string, Layer> = { img1: img('img1'), img2: img('img2'), txt, tape };
  if (over.hideBody) by.img2.visible = false;
  const layers = base.layers.map((l) => by[l.id] ?? l);
  const p = { ...base, layers } as Project;
  st().setProject(p, { savedName: 'Group card', resetHistory: true });
  endCoalesce();
  st().setUi({ status: 'Ready' });
  return p;
}

beforeEach(() => {
  storage.data.clear();
});

const cardOf = (ids: string[]) => {
  st().select(ids);
  return html(<GroupCard project={st().project} selection={st().selection} />);
};
const panelOf = (ids: string[]) => {
  st().select(ids);
  return html(<PropertiesPanel />);
};

/** Walks the unrendered element tree (props.children only) for the first element that has an onClick and this label. */
function findButton(node: ReactNode, label: string): ReactElement<{ onClick?: () => void; disabled?: boolean; title?: string; className?: string }> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findButton(n, label);
      if (f) return f;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const props = node.props as { children?: ReactNode; onClick?: () => void };
  const childText = typeof props.children === 'string' ? props.children : null;
  if (props.onClick && childText === label) return node as ReactElement<{ onClick?: () => void; disabled?: boolean; title?: string; className?: string }>;
  return findButton(props.children, label);
}
const clickIn = (el: ReactElement, label: string): void => {
  const b = findButton(el, label);
  expect(b, `a button "${label}"`).not.toBeNull();
  b!.props.onClick!();
};

describe('the words (docs/LAYER_GROUPS.md section 8, exact)', () => {
  it('heading, applies line, name and button words', () => {
    expect(T.heading('Snowman', 4)).toBe('Group “Snowman” — 4 pieces');
    expect(T.heading('Snowman', 1)).toBe('Group “Snowman” — 1 piece');
    expect(T.applies('Snowman', 4, 1)).toBe('Changes below apply to all 4 pieces in “Snowman”, including the 1 hidden.');
    expect(T.applies('Snowman', 4, 0)).toBe('Changes below apply to all 4 pieces in “Snowman”.');
    expect(T.applies('Snowman', 4, 2)).toBe('Changes below apply to all 4 pieces in “Snowman”, including the 2 hidden.');
    expect(T.nameLabel).toBe('Group name');
    expect(T.ungroup).toBe('Ungroup');
    expect(T.groupThem).toBe('Group them');
    expect(T.groupThemTitle).toBe('Keep them together (Ctrl+G)');
    expect(T.positionNote).toBe('Moves, sizes and turns the whole group. Each piece goes along.');
    expect([T.turnLeft, T.turnRight, T.flip]).toEqual(['Turn left 15', 'Turn right 15', 'Flip (mirror)']);
    expect(T.hint).toBe('Pick two or more pieces and press Ctrl+G to keep them together.');
    expect(T.inGroup('Snowman') + T.pickWhole).toBe('In “Snowman” — Pick the whole group');
  });

  it('names inside a line are cut to 24 characters', () => {
    const long = 'The very long name of a group of paper';
    expect(T.heading(long, 3)).toBe('Group “The very long name of a…” — 3 pieces');
    expect(T.inGroup(long)).toBe('In “The very long name of a…” — ');
    expect(T.lockedGroup(long)).toBe('“The very long name of a…” is locked — unlock it to move it');
  });

  it('the composition line: kinds in a fixed order, singular and plural, lettering and tape do not take an s', () => {
    expect(compositionLine([{ kind: 'image' }, { kind: 'image' }, { kind: 'text' }, { kind: 'tape' }])).toBe('2 photo cut-outs, 1 lettering, 1 tape');
    expect(compositionLine([{ kind: 'tape' }, { kind: 'image' }])).toBe('1 photo cut-out, 1 tape');
    expect(compositionLine([{ kind: 'shape' }, { kind: 'shape' }, { kind: 'glue' }, { kind: 'glue' }, { kind: 'text' }, { kind: 'text' }])).toBe('2 lettering, 2 paper shapes, 2 glue smears');
    expect(compositionLine([{ kind: 'tape' }, { kind: 'tape' }])).toBe('2 tape');
  });

  it('the note of several units: today\'s line for pieces, "A group and 2 pieces — 6 pieces in all" with a group', () => {
    expect(T.multiNote({ groups: 0, loose: 3, pieces: 3 }, true)).toBe('3 pieces selected — paper, cut and glue changes apply to all of them.');
    expect(T.multiNote({ groups: 0, loose: 2, pieces: 2 }, false)).toBe('2 pieces selected — drag them on the card to move them together.');
    expect(T.multiNote({ groups: 1, loose: 2, pieces: 6 }, true)).toBe('A group and 2 pieces — 6 pieces in all');
    expect(T.multiNote({ groups: 1, loose: 1, pieces: 5 }, true)).toBe('A group and 1 piece — 5 pieces in all');
    expect(T.multiNote({ groups: 2, loose: 0, pieces: 6 }, true)).toBe('2 groups — 6 pieces in all');
    expect(T.multiNote({ groups: 2, loose: 1, pieces: 7 }, true)).toBe('2 groups and 1 piece — 7 pieces in all');
  });
});

describe('what is picked (pickState)', () => {
  it('none, one piece, one group, several units', () => {
    snowman();
    expect(pickState(st().project, []).kind).toBe('none');
    expect(pickState(st().project, ['star']).kind).toBe('piece');
    expect(pickState(st().project, ['img1', 'img2', 'txt', 'tape']).kind).toBe('group');
    expect(pickState(st().project, ['star', 'moon']).kind).toBe('units');
    // part of a group is not a group
    expect(pickState(st().project, ['img1', 'img2']).kind).toBe('units');
    // a group and loose pieces
    const s = pickState(st().project, ['star', 'img1', 'img2', 'txt', 'tape', 'moon']);
    expect(s).toMatchObject({ kind: 'units', groups: 1, loose: 2, pieces: 6 });
  });

  it('a group of one piece is a group; a piece of a group knows its group and how many pieces it holds', () => {
    open([['G', 'a'], 'b']);
    expect(pickState(st().project, ['a'])).toMatchObject({ kind: 'group' });
    snowman();
    expect(pickState(st().project, ['img1'])).toMatchObject({ kind: 'piece', groupPieces: 4 });
    expect((pickState(st().project, ['img1']) as { group: { name: string } }).group.name).toBe('Snowman');
    expect(pickState(st().project, ['star'])).toMatchObject({ kind: 'piece', group: null, groupPieces: 1 });
  });

  it('a hidden piece counts as hidden: its own eye, or the eye of a group', () => {
    snowman({ hideBody: true });
    expect(pickState(st().project, ['img1', 'img2', 'txt', 'tape'])).toMatchObject({ kind: 'group', hidden: 1 });
    st().updateProject((d) => void (d.groups!.list[0].visible = false), { label: 'Hide group' });
    expect(pickState(st().project, ['img1', 'img2', 'txt', 'tape'])).toMatchObject({ kind: 'group', hidden: 4 });
  });
});

describe('one group picked: the note card', () => {
  it('shows the heading, what is in it, the name box, Ungroup and the line about the panels below', () => {
    snowman({ hideBody: true });
    const h = cardOf(['img1', 'img2', 'txt', 'tape']);
    expect(text(h)).toContain('Group “Snowman” — 4 pieces');
    expect(text(h)).toContain('2 photo cut-outs, 1 lettering, 1 tape');
    expect(h).toContain('>Group name<');
    expect(h).toMatch(/<input[^>]*aria-label="Group name"[^>]*value="Snowman"/);
    expect(h).toContain('>Ungroup<');
    expect(text(h)).toContain('Changes below apply to all 4 pieces in “Snowman”, including the 1 hidden.');
    // it is the note card (the paper note tone of the kit)
    expect(h).toContain('pp-group-card');
    expect(h).toContain('pk-tone-note');
  });

  it('the name input is limited to 80 characters (a group name is never longer)', () => {
    snowman();
    expect(cardOf(['img1', 'img2', 'txt', 'tape'])).toMatch(/<input[^>]*maxLength="80"|<input[^>]*maxlength="80"/i);
  });

  it('nothing hidden: no "including" clause; a name of 40 characters is cut with an ellipsis', () => {
    snowman({ name: 'The very long name of a group of paper' });
    const h = text(cardOf(['img1', 'img2', 'txt', 'tape']));
    expect(h).toContain('Group “The very long name of a…” — 4 pieces');
    expect(h).toContain('Changes below apply to all 4 pieces in “The very long name of a…”.');
    expect(h).not.toContain('including');
  });

  it('Ungroup dissolves the group in one step and keeps the pieces picked', () => {
    snowman();
    st().select(['img1', 'img2', 'txt', 'tape']);
    const card = GroupCard({ project: st().project, selection: st().selection }) as ReactElement;
    clickIn(card, 'Ungroup');
    expect(st().project.groups).toBeUndefined();
    expect(st().past[st().past.length - 1].label).toBe('Ungroup “Snowman”');
    expect(st().selection).toEqual(['img1', 'img2', 'txt', 'tape']);
    expect(validateGroups(st().project)).toBeNull();
  });
});

describe('one group picked: the whole Properties panel', () => {
  it('order: the card, Paper, Cut, the group Position, Glue, Height; the panels act on every piece', () => {
    snowman();
    const h = panelOf(['img1', 'img2', 'txt', 'tape']);
    const at = (s: string) => h.indexOf(s);
    const order = ['pp-group-card', 'pp-group-applies', 'pp-section pp-paper', 'pp-section pp-cut', 'pp-section pp-transform pp-group-pos', 'pp-section pp-glue', 'pp-section pp-height'].map(at);
    expect(order.every((i) => i >= 0), JSON.stringify(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // not the one-piece Position (Size, Rotation sliders) nor the "N pieces selected" note
    expect(h).not.toContain('>Rotation<');
    expect(h).not.toContain('pieces selected');
  });

  it('the Position part: the note and the three buttons, 44 px high chips', () => {
    snowman();
    const h = panelOf(['img1', 'img2', 'txt', 'tape']);
    expect(text(h)).toContain('Moves, sizes and turns the whole group. Each piece goes along.');
    for (const label of ['Turn left 15', 'Turn right 15', 'Flip (mirror)']) expect(h).toContain(`>${label}<`);
    expect(h.match(/pp-group-btn/g)!.length).toBeGreaterThanOrEqual(4); // Ungroup + the three
    // no numeric fields yet (the second step): Width, Height (mm), X, Y, Turn by
    expect(h).not.toContain('>Turn by<');
    expect(h).not.toContain('>Width<');
  });

  it('Turn right 15, Turn left 15 and Flip each make one undo step, baked per piece', () => {
    snowman();
    st().select(['img1', 'img2', 'txt', 'tape']);
    const pos = () => GroupPosition({ project: st().project, selection: st().selection }) as ReactElement;
    const before = st().past.length;
    const r0 = st().project.layers.find((l) => l.id === 'img1')!.transform.rotation;
    clickIn(pos(), 'Turn right 15');
    expect(st().past.length).toBe(before + 1);
    expect(st().past[st().past.length - 1].label).toBe('Turn group “Snowman”');
    const r = st().project.layers.find((l) => l.id === 'img1')!.transform.rotation;
    expect(r - r0).toBeCloseTo((15 * Math.PI) / 180, 9);
    clickIn(pos(), 'Turn left 15');
    expect(st().past.length).toBe(before + 2);
    expect(st().project.layers.find((l) => l.id === 'img1')!.transform.rotation).toBeCloseTo(r0, 9);
    clickIn(pos(), 'Flip (mirror)');
    expect(st().past.length).toBe(before + 3);
    expect(st().past[st().past.length - 1].label).toBe('Flip group “Snowman”');
    expect(st().project.layers.find((l) => l.id === 'img1')!.transform.flipX).toBe(true);
    // the loose pieces never moved
    expect(st().project.layers.find((l) => l.id === 'star')!.transform.rotation).toBe(0);
  });

  it('a locked group: the three buttons are off, with the plain line as the tooltip', () => {
    snowman({ lock: true });
    st().select(['img1', 'img2', 'txt', 'tape']);
    const pos = GroupPosition({ project: st().project, selection: st().selection }) as ReactElement;
    for (const label of ['Turn left 15', 'Turn right 15', 'Flip (mirror)']) {
      const b = findButton(pos, label)!;
      expect(b.props.disabled, label).toBe(true);
      expect(b.props.title, label).toBe('“Snowman” is locked — unlock it to move it');
    }
  });

  it('a group of one piece: the card above the piece\'s own panel (its own Position, no group Position)', () => {
    open([['G', 'a'], 'b']);
    const h = panelOf(['a']);
    expect(text(h)).toContain('Group “G” — 1 piece');
    expect(text(h)).toContain('Changes below apply to the piece in “G”.');
    expect(h).toContain('>Rotation<');
    expect(h).not.toContain('pp-group-pos');
  });
});

describe('two or more units picked', () => {
  it('a flat card: today\'s note word for word, then the 44 px "Group them" button with its tooltip', () => {
    open(['a', 'b', 'c']);
    const h = cardOf(['a', 'b']);
    expect(h).toContain('<div class="pp-multi">2 pieces selected — paper, cut and glue changes apply to all of them.</div>');
    expect(h).toContain('>Group them<');
    expect(h).toContain('title="Keep them together (Ctrl+G)"');
    expect(h).toContain('pp-group-btn');
  });

  it('Group them groups the pick in one step "Group 2 pieces" and says what happened', () => {
    open(['a', 'b', 'c']);
    st().select(['a', 'b']);
    const card = GroupCard({ project: st().project, selection: st().selection }) as ReactElement;
    clickIn(card, 'Group them');
    expect(groupIndex(st().project).group('g_1')?.name).toBe('Group 1');
    expect(st().past[st().past.length - 1].label).toBe('Group 2 pieces');
    expect(st().ui.status).toBe('Grouped 2 pieces as “Group 1” — press F2 to name it');
    expect(st().selection).toEqual(['a', 'b']);
  });

  it('a group and 2 pieces: "A group and 2 pieces — 6 pieces in all"', () => {
    snowman();
    const h = cardOf(['star', 'img1', 'img2', 'txt', 'tape', 'moon']);
    expect(text(h)).toContain('A group and 2 pieces — 6 pieces in all');
    expect(h).toContain('>Group them<');
    expect(h).not.toContain('Group name');
  });

  it('part of a group picked with another piece: the plain note (the group is not whole)', () => {
    snowman();
    expect(text(cardOf(['star', 'img1']))).toContain('2 pieces selected —');
  });

  it('the whole panel of a flat multi-pick keeps its note and its panels (and adds only the button)', () => {
    open(['a', 'b']);
    const h = panelOf(['a', 'b']);
    expect(h).toContain('pp-multi');
    expect(h).toContain('pp-section pp-paper');
    expect(h).toContain('>Group them<');
    expect(h).not.toContain('pp-group-card');
    expect(h).not.toContain('pp-group-pos');
  });
});

describe('one piece, and nothing', () => {
  it('a piece of a group with more pieces: "In “Snowman” — Pick the whole group", and the link picks the group', () => {
    snowman();
    const h = cardOf(['img1']);
    expect(text(h)).toBe('In “Snowman” — Pick the whole group');
    expect(h).toContain('class="pp-ingroup-link"');
    const el = GroupCard({ project: st().project, selection: st().selection }) as ReactElement;
    clickIn(el, 'Pick the whole group');
    // (the link is a plain button: find it by its label in the tree)
  });

  it('the link picks every piece of the group (hidden ones too)', () => {
    snowman({ hideBody: true });
    st().select(['img1']);
    const el = GroupCard({ project: st().project, selection: st().selection }) as ReactElement;
    const link = findButton(el, 'Pick the whole group');
    expect(link).not.toBeNull();
    link!.props.onClick!();
    expect(st().selection).toEqual(['img1', 'img2', 'txt', 'tape']);
  });

  it('a loose piece shows nothing from the groups; a lonely group member (a group of one) is a group', () => {
    snowman();
    expect(cardOf(['star'])).toBe('');
    expect(cardOf(['moon'])).toBe('');
  });

  it('nothing picked: today\'s two lines, then the Ctrl+G line', () => {
    open(['a', 'b']);
    const h = panelOf([]);
    expect(text(h)).toContain('Click a piece on the card (or in the list) to change how it is cut, printed and glued.');
    expect(text(h)).toContain('Shift-click picks several — changes then apply to all of them.');
    expect(text(h)).toContain('Pick two or more pieces and press Ctrl+G to keep them together.');
    const ctrlG = h.indexOf('Ctrl+G');
    expect(ctrlG).toBeGreaterThan(h.indexOf('Right-click a piece for more.'));
  });

  it('one flat piece: the panel is the one it always was (no group part at all)', () => {
    open(['a', 'b']);
    const h = panelOf(['a']);
    expect(h).not.toContain('pp-group');
    expect(h).not.toContain('pp-ingroup');
    expect(h).not.toContain('Group them');
  });
});

describe('Simple and All: every control is declared (UI-92, GRP-35)', () => {
  it('every id the card reads from groupLevels.ts is in the table, basic', async () => {
    const src = await readSrc('ui/panels/GroupCard.tsx');
    const used = [...src.matchAll(/groupControlLevel\('([^']+)'\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThanOrEqual(6);
    for (const id of used) {
      expect(Object.keys(GROUP_LEVELS), id).toContain(id);
      expect(GROUP_LEVELS[id as keyof typeof GROUP_LEVELS], id).toBe('basic');
      expect(groupControlLevel(id as keyof typeof GROUP_LEVELS), id).toBe('simple');
    }
    // (no level literal of its own)
    expect(src).not.toMatch(/<Setting level="/);
  });

  it('the card shows the same controls at Simple and at All settings (all of them basic)', () => {
    snowman();
    st().select(['img1', 'img2', 'txt', 'tape']);
    const at = (level: 'simple' | 'all') =>
      html(
        <LevelOverride level={level}>
          <GroupCard project={st().project} selection={st().selection} />
          <GroupPosition project={st().project} selection={st().selection} />
        </LevelOverride>,
      );
    for (const level of ['simple', 'all'] as const) {
      const h = at(level);
      for (const label of ['Group name', 'Ungroup', 'Turn left 15', 'Turn right 15', 'Flip (mirror)']) expect(h, `${level}: ${label}`).toContain(`>${label}<`);
    }
    st().select(['star', 'moon']);
    for (const level of ['simple', 'all'] as const) {
      expect(html(<LevelOverride level={level}><GroupCard project={st().project} selection={st().selection} /></LevelOverride>)).toContain('>Group them<');
    }
  });
});

describe('the style: tokens, 44 px, 13 px, no blur', () => {
  it('groupCard.css: no blur, no hard colours outside a var() fallback, no text under 13 px, buttons and the link 44 px high', async () => {
    const css = (await readSrc('ui/panels/groupCard.css')).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/blur|backdrop-filter|filter:|box-shadow|text-shadow|transition|animation/);
    // every colour is a theme token (a hex may only be the fallback inside var())
    const withoutVars = css.replace(/var\([^)]*\)/g, '');
    expect(withoutVars).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const m of css.matchAll(/font-size:\s*(\d+)px/g)) expect(Number(m[1]), m[0]).toBeGreaterThanOrEqual(13);
    expect(css).toMatch(/\.pp-group-btn\.pk-btn\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.pp-ingroup-link\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.pp-group-name-row \.pk-input\s*\{[^}]*min-height:\s*44px/);
  });
});

describe('the pick still means pieces', () => {
  it('the card reads the pick without changing the project or the selection', () => {
    snowman();
    st().select(['img1', 'img2', 'txt', 'tape']);
    const project = st().project;
    const sel = st().selection;
    html(<GroupCard project={project} selection={sel} />);
    html(<GroupPosition project={project} selection={sel} />);
    expect(st().project).toBe(project);
    expect(st().selection).toBe(sel);
    expect(st().past).toHaveLength(0);
    expect(mkLayer('x').id).toBe('x'); // (kit sanity)
  });
});
