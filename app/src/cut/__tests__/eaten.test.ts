/**
 * The Burned edge eats in unevenly, as a burnt hole does, on cards made since (Project.burnedAs). Cards saved before keep their edges.
 */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { cardOutline, cardOutlineKey } from '../cardOutline';
import { unevenness } from '../eaten';
import type { Project } from '../../model/types';

const card = (skill: number, over: Partial<Project> = {}): Project => {
  const p = createProject({ dpi: 150 });
  return { ...p, id: 'p_eaten', background: { ...p.background, edge: 'burned' }, pieceDefaults: { skill }, ...over };
};
/** How far in from each side of the card the outline lies, mm, sampled along the four sides away from the corners. */
function insets(p: Project): number[] {
  const o = cardOutline(p)!, mm = o.pxPerMm, W = o.widthPx, H = o.heightPx, pts = o.rings[0];
  const out: number[] = [];
  for (const [along, across, far] of [[0, 1, false], [0, 1, true], [1, 0, false], [1, 0, true]] as const) {
    const len = along === 0 ? W : H, wide = across === 0 ? W : H, bins = new Map<number, number>();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / mm) + 1;
      for (let k = 0; k < n; k++) {
        const q = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        const t = q[along], d = far ? wide - q[across] : q[across];
        if (t < 0.12 * len || t > 0.88 * len || d > 0.25 * wide) continue;
        const bin = Math.floor(t / (2 * mm));
        bins.set(bin, Math.min(bins.get(bin) ?? Infinity, d / mm));
      }
    }
    out.push(...bins.values());
  }
  return out;
}
const spread = (v: number[]): number => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
};

describe('a card whose own edge was burnt', () => {
  it('has an uneven outline of its own, inside the card', () => {
    const p = card(0.75), v = insets(p);
    expect(v.length).toBeGreaterThan(150);
    expect(Math.min(...v)).toBeGreaterThan(-0.01);
    expect(spread(v)).toBeGreaterThan(0.45);
    expect(Math.max(...v)).toBeLessThan(10);
    // (the fire came in from the edge: no slits along it, further in than it reached)
    expect(cardOutline(p)!.rings.length).toBe(1);
  });
  it('is bitten more by a child than by a master, and a God-like hand keeps the line', () => {
    expect(spread(insets(card(0)))).toBeGreaterThan(1.3 * spread(insets(card(0.75))));
    expect(spread(insets(card(1)))).toBeLessThan(0.3);
    expect(unevenness(1)).toBe(0);
  });
  it('a card saved before this has none: it is drawn as it was', () => {
    const old = card(0.75, { burnedAs: undefined });
    expect(cardOutlineKey(old)).toBeNull();
    expect(cardOutline(old)).toBeNull();
  });
  it('the mark is on new cards, and on the Burned pieces of such a card only', () => {
    const p = createProject();
    expect(p.burnedAs).toBe(3);
    const layer = { kind: 'shape' as const, seed: 3, look: { cut: { tool: 'burned' as const } } };
    expect(resolveLook(p, layer).cut.eaten).toBe(true);
    expect(resolveLook({ ...p, burnedAs: undefined }, layer).cut.eaten).toBeUndefined();
    expect(resolveLook(p, { ...layer, look: { cut: { tool: 'knife' as const } } }).cut.eaten).toBeUndefined();
  });
});
