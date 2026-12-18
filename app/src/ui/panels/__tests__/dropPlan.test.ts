/**
 * Drag and drop in the Layers tree as a table (docs/LAYER_GROUPS.md 6.6, gate GRP-28): the zone under the pointer, then what a
 * drop would do for every zone, the chips, and the plain refusals. Pure: no store, no DOM.
 */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import { GROUP_MESSAGES, depthMessage } from '../../../model/groupsOps';
import type { ID, Project } from '../../../model/types';
import { dropPlan, dropZone } from '../dropPlan';

/** Four pieces a, b, c, d (bottom to top); "Snowman" holds b and c. List order, top first: d, Snowman (c, b), a. */
function card() {
  const p = createProject();
  const [a, b, c, d] = (['star', 'moon', 'heart', 'circle'] as const).map((s) => createShapeLayer(p, s));
  const project: Project = {
    ...p,
    layers: [a, b, c, d],
    groups: { v: 1, list: [{ id: 'g_1', name: 'Snowman', visible: true, locked: false }], parent: { [b.id]: 'g_1', [c.id]: 'g_1' } },
  };
  return { project, a: a.id, b: b.id, c: c.id, d: d.id, g: 'g_1' as ID };
}

describe('dropZone: the pointer height in a row', () => {
  it('a piece row: upper half above, lower half below', () => {
    const row = { kind: 'layer' } as const;
    expect(dropZone(row, 0)).toBe('above');
    expect(dropZone(row, 0.49)).toBe('above');
    expect(dropZone(row, 0.5)).toBe('below');
    expect(dropZone(row, 1)).toBe('below');
  });

  it('a closed group row: top 25 % above, the middle goes into the group, bottom 25 % below', () => {
    const row = { kind: 'group', expanded: false } as const;
    expect(dropZone(row, 0.1)).toBe('above');
    expect(dropZone(row, 0.25)).toBe('into');
    expect(dropZone(row, 0.5)).toBe('into');
    expect(dropZone(row, 0.75)).toBe('into');
    expect(dropZone(row, 0.76)).toBe('below');
  });

  it('an open group row: top 25 % above, the rest goes into the group (its lower edge is where its pieces start)', () => {
    const row = { kind: 'group', expanded: true } as const;
    expect(dropZone(row, 0.1)).toBe('above');
    expect(dropZone(row, 0.25)).toBe('into');
    expect(dropZone(row, 0.99)).toBe('into');
  });

  it('is safe with odd numbers', () => {
    expect(dropZone({ kind: 'layer' }, NaN)).toBe('above');
    expect(dropZone({ kind: 'layer' }, -3)).toBe('above');
    expect(dropZone({ kind: 'layer' }, 9)).toBe('below');
  });
});

describe('dropPlan: a flat card behaves as it always did', () => {
  it('above and below a piece reorder, with a line and no chip', () => {
    const p = createProject();
    const [a, b, c] = (['star', 'moon', 'heart'] as const).map((s) => createShapeLayer(p, s));
    const project: Project = { ...p, layers: [a, b, c] };
    const up = dropPlan(project, a.id, { kind: 'row', id: c.id }, 'above');
    expect(up).toMatchObject({ ok: true, noop: false, target: c.id, where: 'above', chip: null, mark: { rowId: c.id, edge: 'above', depth: 0 } });
    const down = dropPlan(project, c.id, { kind: 'row', id: a.id }, 'below');
    expect(down).toMatchObject({ ok: true, noop: false, chip: null, mark: { rowId: a.id, edge: 'below', depth: 0 } });
  });

  it('dropped on itself: a quiet no-op, nothing drawn', () => {
    const { project, a } = card();
    expect(dropPlan(project, a, { kind: 'row', id: a }, 'above')).toMatchObject({ ok: true, noop: true, mark: null, chip: null, reason: null });
  });

  it('dropped where it already is: ok, no change (the line is still drawn, as before)', () => {
    const p = createProject();
    const [x, y] = (['star', 'moon'] as const).map((s) => createShapeLayer(p, s));
    const flat: Project = { ...p, layers: [x, y] };
    const r = dropPlan(flat, y.id, { kind: 'row', id: x.id }, 'above');
    expect(r.ok).toBe(true);
    expect(r.noop).toBe(true);
    expect(r.chip).toBeNull();
    expect(r.mark).toEqual({ rowId: x.id, edge: 'above', depth: 0 });
  });

  it('the Card row means "Behind everything"', () => {
    const p = createProject();
    const [a, b, c] = (['star', 'moon', 'heart'] as const).map((s) => createShapeLayer(p, s));
    const project: Project = { ...p, layers: [a, b, c] };
    const r = dropPlan(project, c.id, { kind: 'card' }, 'above');
    expect(r).toMatchObject({ ok: true, noop: false, target: null, where: 'below', chip: 'Behind everything', mark: { rowId: 'card', edge: 'card', depth: 0 } });
    // already behind everything: still allowed, nothing changes
    expect(dropPlan(project, a.id, { kind: 'card' }, 'above')).toMatchObject({ ok: true, noop: true, chip: 'Behind everything' });
  });
});

describe('dropPlan: groups', () => {
  it('a loose piece above or below a group row stays at the top level: a line, no chip, depth 0', () => {
    const { project, a, g } = card();
    const above = dropPlan(project, a, { kind: 'row', id: g }, 'above');
    expect(above).toMatchObject({ ok: true, noop: false, target: g, where: 'above', chip: null, mark: { rowId: g, edge: 'above', depth: 0 } });
    const below = dropPlan(project, a, { kind: 'row', id: g }, 'below');
    expect(below).toMatchObject({ ok: true, chip: null, mark: { rowId: g, edge: 'below', depth: 0 } });
  });

  it('a loose piece into a group: "Put in", the dashed outline, the bead one level in', () => {
    const { project, a, g } = card();
    const r = dropPlan(project, a, { kind: 'row', id: g }, 'into');
    expect(r).toMatchObject({ ok: true, noop: false, target: g, where: 'into', chip: 'Put in “Snowman”', mark: { rowId: g, edge: 'into', depth: 1 } });
  });

  it('a loose piece above or below a piece of the group goes into that group: "Put in", depth 1', () => {
    const { project, a, b, c } = card();
    expect(dropPlan(project, a, { kind: 'row', id: c }, 'above')).toMatchObject({ ok: true, chip: 'Put in “Snowman”', mark: { rowId: c, edge: 'above', depth: 1 } });
    expect(dropPlan(project, a, { kind: 'row', id: b }, 'below')).toMatchObject({ ok: true, chip: 'Put in “Snowman”', mark: { rowId: b, edge: 'below', depth: 1 } });
  });

  it('a piece of the group above or below a loose piece leaves the group: "Take out of", depth 0', () => {
    const { project, b, d } = card();
    expect(dropPlan(project, b, { kind: 'row', id: d }, 'above')).toMatchObject({ ok: true, noop: false, chip: 'Take out of “Snowman”', mark: { rowId: d, edge: 'above', depth: 0 } });
  });

  it('a piece of the group dropped on the Card row leaves the group and goes behind everything', () => {
    const { project, c } = card();
    expect(dropPlan(project, c, { kind: 'card' }, 'below')).toMatchObject({ ok: true, noop: false, chip: 'Behind everything', mark: { rowId: 'card', edge: 'card' } });
  });

  it('a piece moving inside its own group is a plain reorder: no chip', () => {
    const { project, b, c } = card();
    const r = dropPlan(project, c, { kind: 'row', id: b }, 'below');
    expect(r.ok).toBe(true);
    expect(r.chip).toBeNull();
    expect(r.mark).toMatchObject({ depth: 1 });
  });

  it('a piece dropped into the group it is already in: nothing changes, no chip', () => {
    const { project, b, g } = card();
    const r = dropPlan(project, b, { kind: 'row', id: g }, 'into');
    expect(r.ok).toBe(true);
    expect(r.chip).toBeNull();
  });

  it('the chip names the group by its own name, cut to 24 characters', () => {
    const { project, a, g } = card();
    const named: Project = { ...project, groups: { ...project.groups!, list: [{ ...project.groups!.list[0], name: 'A very long name for a snowman group' }] } };
    const r = dropPlan(named, a, { kind: 'row', id: g }, 'into');
    expect(r.chip).toMatch(/^Put in “A very long name for a…”$/);
    expect([...r.chip!.slice('Put in “'.length, -1)].length).toBeLessThanOrEqual(24);
  });
});

describe('dropPlan: refusals say why, and draw nothing', () => {
  /** Two groups: Snowman (b, c) and "Gifts" (a, d is not contiguous, so Gifts = a alone is not a group: use e, f). */
  function twoGroups() {
    const p = createProject();
    const [a, b, c, d] = (['star', 'moon', 'heart', 'circle'] as const).map((s) => createShapeLayer(p, s));
    const project: Project = {
      ...p,
      layers: [a, b, c, d],
      groups: {
        v: 1,
        list: [
          { id: 'g_1', name: 'Snowman', visible: true, locked: false },
          { id: 'g_2', name: 'Gifts', visible: true, locked: false },
        ],
        parent: { [a.id]: 'g_2', [b.id]: 'g_2', [c.id]: 'g_1', [d.id]: 'g_1' },
      },
    };
    return { project, a: a.id, b: b.id, c: c.id, d: d.id };
  }

  it('a group into another group: not yet (groups are one level deep in this release)', () => {
    const { project } = twoGroups();
    const r = dropPlan(project, 'g_1', { kind: 'row', id: 'g_2' }, 'into');
    expect(r).toMatchObject({ ok: false, mark: null, chip: null, noop: false });
    expect(r.reason).toBe(depthMessage(1));
    expect(r.reason).toBe('Groups cannot go inside groups yet. Ungroup first.');
  });

  it('a group next to a piece that sits in another group: the same refusal', () => {
    const { project, a } = twoGroups();
    const r = dropPlan(project, 'g_1', { kind: 'row', id: a }, 'above');
    expect(r.ok).toBe(false);
    expect(r.reason).toBe(depthMessage(1));
  });

  it('a group over itself or over one of its own pieces is quiet: nothing to do, nothing said, nothing drawn', () => {
    const { project, c } = twoGroups();
    expect(dropPlan(project, 'g_1', { kind: 'row', id: 'g_1' }, 'into')).toMatchObject({ ok: true, noop: true, mark: null, reason: null });
    expect(dropPlan(project, 'g_1', { kind: 'row', id: c }, 'above')).toMatchObject({ ok: true, noop: true, mark: null, chip: null, reason: null });
  });

  it('into a piece (not a group) is refused', () => {
    const { project } = card();
    const d = project.layers[3].id;
    const r = dropPlan(project, project.layers[0].id, { kind: 'row', id: d }, 'into');
    expect(r.ok).toBe(false);
    expect(r.reason).toBeTruthy();
  });

  it('every refusal has a reason from the model, and none draws a mark', () => {
    const { project } = twoGroups();
    const plans = [
      dropPlan(project, 'g_1', { kind: 'row', id: 'g_2' }, 'into'),
      dropPlan(project, 'g_2', { kind: 'row', id: 'g_1' }, 'into'),
    ];
    for (const r of plans) {
      expect(r.ok).toBe(false);
      expect(r.mark).toBeNull();
      expect(r.reason).toBeTruthy();
    }
    expect(GROUP_MESSAGES.insideItself).toBe('A group cannot go inside itself');
  });
});

describe('dropPlan never writes to the project it is given', () => {
  it('the committed project is the same object with the same content after any plan', () => {
    const { project, a, b, g } = card();
    const before = JSON.stringify(project);
    for (const zone of ['above', 'into', 'below'] as const) {
      dropPlan(project, a, { kind: 'row', id: g }, zone);
      dropPlan(project, b, { kind: 'row', id: a }, zone);
    }
    dropPlan(project, a, { kind: 'card' }, 'below');
    expect(JSON.stringify(project)).toBe(before);
  });
});
