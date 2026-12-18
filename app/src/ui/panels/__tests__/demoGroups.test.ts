/**
 * `?groups=1` of the demo card (ui/panels/demo.ts): the tree and the bauble are wrapped in one group, the group id is the model's
 * counter (so `&ids=fixed` stays identical), the pieces keep their places in the stack, and the card is valid. (The demo card itself
 * needs a canvas to draw its photos, so this wraps a card of the same layer names; the page address is read by the e2e run.)
 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => undefined, openGenerate: () => undefined }));

import { groupIndex, validateGroups } from '../../../model/groups';
import { mk } from '../../../model/__tests__/groupsKit';
import { wrapDemoInGroup } from '../demo';

/** A card shaped like the demo: a title, the tree, a banner, the bauble, a tape. */
function demoLike() {
  const p = mk(['title', 'tree', 'banner', 'bauble', 'tape']);
  const names: Record<string, string> = { tree: 'Christmas tree', bauble: 'Bauble' };
  p.layers.forEach((l) => (l.name = names[l.id] ?? l.id));
  return p;
}

describe('the demo card with ?groups=1', () => {
  it('without the wrap the card has no groups (an ordinary flat card)', () => {
    expect(demoLike().groups).toBeUndefined();
  });

  it('wraps the tree and the bauble in one group; the stack is unchanged', () => {
    const p = demoLike();
    const before = p.layers.map((l) => l.id);
    wrapDemoInGroup(p);
    expect(p.layers.map((l) => l.id)).toEqual(before);
    expect(p.groups?.list).toHaveLength(1);
    const g = p.groups!.list[0];
    expect(g).toMatchObject({ id: 'g_1', name: 'Group 1', visible: true, locked: false });
    const gi = groupIndex(p);
    expect(gi.parentOf('tree')).toBe(g.id);
    expect(gi.parentOf('bauble')).toBe(g.id);
    expect(p.layers.filter((l) => gi.parentOf(l.id) === g.id)).toHaveLength(2);
    expect(gi.parentOf('banner')).toBeUndefined();
  });

  it('the same twice: deterministic (the id is the counter, never a random draw)', () => {
    const a = demoLike();
    const b = demoLike();
    wrapDemoInGroup(a);
    wrapDemoInGroup(b);
    expect(JSON.stringify(a.groups)).toBe(JSON.stringify(b.groups));
  });

  it('does nothing on a card without those pieces', () => {
    const p = demoLike();
    p.layers = p.layers.filter((l) => l.name !== 'Bauble');
    wrapDemoInGroup(p);
    expect(p.groups).toBeUndefined();
    expect(validateGroups(p)).toBeNull();
  });
});
