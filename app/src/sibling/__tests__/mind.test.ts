import { describe, expect, it } from 'vitest';
import { createImageLayer, createProject, createShapeLayer } from '../../model/factory';
import { decide, newMind, remember } from '../mind';

const card = () => {
  const p = createProject({ styleId: 'cutglue' });
  p.layers.push(createImageLayer(p, { sourceAssetId: 'a', maskAssetId: null, crop: { x: 0, y: 0, w: 600, h: 800 } }));
  return p;
};

describe('little sibling: what it wants', () => {
  it('copies what you just made, and only new things', () => {
    const p = card();
    const m = newMind(p, 1);
    expect(decide(m, p, [])?.kind).toBe('sun');
    const tree = createShapeLayer(p, 'tree');
    tree.transform = { ...tree.transform, x: 100, y: 100 };
    p.layers.push(tree);
    expect(decide(m, p, [])).toEqual({ kind: 'copy', of: tree.id });
    expect(decide(remember(m, { kind: 'copy', of: tree.id }, p, []), p, [])?.kind).not.toBe('copy');
  });

  it('works on a nice thing put in its corner instead', () => {
    const p = card();
    const m = newMind(p, 1);
    const treat = createShapeLayer(p, 'star');
    treat.transform = { ...treat.transform, x: p.canvas.widthPx * 0.85, y: p.canvas.heightPx * 0.85 };
    p.layers.push(treat);
    expect(decide(m, p, [])).toEqual({ kind: 'treat', of: treat.id });
  });

  it('takes what you picked up once, never its own things, and ends with a signature', () => {
    const p = card();
    let m = newMind(p, 1);
    const photo = p.layers[0];
    expect(decide(m, p, [photo.id])).toEqual({ kind: 'take', of: photo.id });
    m = remember(m, { kind: 'take', of: photo.id }, p, []);
    const kinds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const w = decide(m, p, [photo.id]);
      if (!w) break;
      kinds.push(w.kind);
      const made = createShapeLayer(p, 'circle');
      p.layers.push(made);
      m = remember(m, w, p, [made.id]);
    }
    expect(kinds).not.toContain('take');
    expect(kinds.at(-1)).toBe('sign');
    expect(kinds.filter((k) => k === 'sign')).toHaveLength(1);
    expect(kinds.some((k, i) => k === kinds[i - 1])).toBe(false);
  });
});
