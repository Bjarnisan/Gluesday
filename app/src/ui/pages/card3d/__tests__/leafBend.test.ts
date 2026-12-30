import { describe, expect, it } from 'vitest';
import { createProject } from '../../../../model/factory';
import type { Scene3D } from '../../../../three/scene3d';
import { leafBend } from '../leafBend';

const scene = { sheets: [{}] } as unknown as Scene3D;
const card = { fold: 'side' as 'side' | 'top', W: 105, H: 148, t: 0.3 };
const bent = (id: string, more: Partial<typeof card> & { skill?: number } = {}) =>
  leafBend({ ...createProject(), id, pieceDefaults: { skill: more.skill ?? 0.5 } } as ReturnType<typeof createProject>, { ...card, ...more }, scene);
const most = (f: ReturnType<typeof bent>): number => Math.abs(f('front', card.W / 2, -card.H / 2));

describe('the bend of a standing card', () => {
  it('leaves the fold where it is, and the middle of the free edge near where it was', () => {
    const f = bent('a');
    for (const y of [0, -40, -148]) expect(Math.abs(f('front', 0, y))).toBe(0);
    expect(Math.abs(f('front', card.W, -card.H / 2))).toBeLessThan(0.8 * most(f));
  });
  it('can be seen at once and is still a card, and no two cards alike', () => {
    // (the more bent of the two leaves: on some cards one has stayed nearly flat)
    const all = Array.from({ length: 40 }, (_, i) => { const f = bent(`card ${i}`); return Math.max(most(f), Math.abs(f('back', card.W / 2, -card.H / 2))); });
    expect(Math.min(...all)).toBeGreaterThan(1.7);
    expect(Math.max(...all)).toBeLessThan(7);
    expect(Math.max(...all)).toBeGreaterThan(1.3 * Math.min(...all));
    expect(new Set(all.map((x) => x.toFixed(3))).size).toBeGreaterThan(30);
  });
  it('is more in thin paper than in thick card, and least from the best hands', () => {
    expect(most(bent('b', { t: 0.12 }))).toBeGreaterThan(1.3 * most(bent('b', { t: 0.6 })));
    const god = most(bent('b', { skill: 1 }));
    expect(god).toBeGreaterThan(0.1);
    expect(god).toBeLessThan(0.4 * most(bent('b')));
  });
  it('tells its own slope', () => {
    for (const fold of ['side', 'top'] as const) {
      const f = bent('c', { fold }), s: [number, number] = [0, 0], E = 1e-4;
      for (const page of ['front', 'inside-left', 'inside-right', 'back'] as const) for (const [x, y] of [[20, -30], [70, -110], [100, -5]]) {
        f(page, x, y, s);
        expect(s[0]).toBeCloseTo((f(page, x + E, y) - f(page, x - E, y)) / (2 * E), 5);
        expect(s[1]).toBeCloseTo((f(page, x, y + E) - f(page, x, y - E)) / (2 * E), 5);
      }
    }
  });
});
