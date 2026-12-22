import { describe, expect, it } from 'vitest';
import { createImageLayer, createProject, createShapeLayer } from '../../model/factory';
import { decide, newMind, PROUD_AT, remember } from '../mind';

const card = () => {
  const p = createProject({ styleId: 'cutglue' });
  p.layers.push(createImageLayer(p, { sourceAssetId: 'a', maskAssetId: null, crop: { x: 0, y: 0, w: 600, h: 800 } }));
  return p;
};
const never = () => 0.9;

describe('little sibling: what it wants', () => {
  it('does one thing on the first visit and copies what you made since it looked', () => {
    const p = card();
    const m = newMind(p);
    expect(decide(m, p, [], never).map((w) => w.kind)).toEqual(['sun']);
    const tree = createShapeLayer(p, 'tree');
    p.layers.push(tree);
    expect(decide(m, p, [], never)).toEqual([{ kind: 'copy', of: tree.id }]);
  });

  it('borrows a coloured shape of yours once, never a photo, a picked piece or its own', () => {
    const p = card();
    const mine = createShapeLayer(p, 'star');
    mine.width = mine.height = 100;
    const its = createShapeLayer(p, 'circle');
    its.sibling = 1;
    p.layers.push(mine, its);
    let m = { ...newMind(p), visits: 2 };
    expect(decide(m, p, [], never).find((w) => w.kind === 'take')).toEqual({ kind: 'take', of: mine.id });
    expect(decide(m, p, [mine.id], never).some((w) => w.kind === 'take')).toBe(false);
    m = remember(m, { kind: 'take', of: mine.id });
    expect(decide(m, p, [], never).some((w) => w.kind === 'take')).toBe(false);
  });

  it('never more than two things a visit, signs once when proud and then leaves the card alone', () => {
    const p = card();
    let m = newMind(p);
    const kinds: string[] = [];
    for (let visit = 0; visit < 20; visit++) {
      const wishes = decide(m, p, [], never);
      expect(wishes.length).toBeLessThanOrEqual(2);
      if (!wishes.length) break;
      m.visits++;
      for (const w of wishes) {
        kinds.push(w.kind);
        const made = createShapeLayer(p, 'circle');
        made.sibling = 1;
        p.layers.push(made);
        m = remember(m, w);
      }
    }
    expect(kinds.at(-1)).toBe('sign');
    expect(kinds.filter((k) => k === 'sign')).toHaveLength(1);
    expect(kinds.length).toBeLessThanOrEqual(PROUD_AT + 2);
  });
});
