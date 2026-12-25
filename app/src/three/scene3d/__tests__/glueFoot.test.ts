/**
 * One line of hot glue that goes up a slanted cut side: the foot of new glue (GlueMesh.set) climbs it as a skin, that of glue laid before
 * goes from node to node, as it was saved.
 */
import { describe, expect, it } from 'vitest';
import type { HeightField } from '../glueField';
import { groundUnder, meshGlue, planGlue, type GlueMesh } from '../glueMesh';

const HIGH = 2;
const step = (x: number, y: number): number => (x + 0.5 * y > 11 ? HIGH : 0);

/** A bead 4 mm wide and 2 mm high along y = 5 mm, over a piece 2 mm high whose side runs aslant. */
function bead(set: boolean): GlueMesh {
  const w = 100, h = 50, n = w * h, mm = 0.2;
  const f: HeightField = { w, h, x0: 0, y0: 0, step: mm, d: new Float32Array(n), z: new Float32Array(n), extra: new Float32Array(n), true_: true, over: { top: new Float32Array(n), base: new Float32Array(n), ground: new Float32Array(n) } };
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const x = i * mm, y = j * mm, d = Math.min(2 - Math.abs(y - 5), x - 2, 18 - x), z = d > 0 ? 2 * Math.sqrt(1 - (1 - Math.min(d, 2) / 2) ** 2) : d;
    f.d[k] = d; f.z[k] = z;
    f.over!.ground[k] = f.over!.base[k] = step(x, y);
    f.over!.top[k] = step(x, y) + Math.max(0, z);
  }
  const p = planGlue(f, { at: [1, 0, 0, -1, 0, 0], W: 20, H: 10, spacingMm: 0.2, maxCells: 1e6, fine: true })!;
  return meshGlue(p, groundUnder(p, (X, Y) => step(X, -Y)), { look: 'hot', opacity: 1, seed: 1, origin: [0, 0], ...(set ? { set: true } : {}) })!;
}

/** The highest step from one point of the outline to the next (mm), and the lowest the underside lies over the paper. */
function outline(m: GlueMesh): { jump: number; low: number } {
  const seen = new Map<string, [number, number]>();
  for (let t = 0; t < m.topCount; t += 3) for (let q = 0; q < 3; q++) {
    const a = m.index[t + q], b = m.index[t + ((q + 1) % 3)], key = `${Math.min(a, b)},${Math.max(a, b)}`;
    if (seen.has(key)) seen.delete(key); else seen.set(key, [a, b]);
  }
  let jump = 0, low = Infinity;
  for (const [a, b] of seen.values()) jump = Math.max(jump, Math.abs(m.position[3 * a + 2] - m.position[3 * b + 2]));
  for (let v = m.position.length / 6; v < m.position.length / 3; v++) low = Math.min(low, m.position[3 * v + 2] - step(m.position[3 * v], -m.position[3 * v + 1]));
  return { jump, low };
}

describe('the foot of hot glue on a slanted cut side', () => {
  const old = outline(bead(false)), now = outline(bead(true));
  it('climbs it evenly when the glue is new, and never goes lower than before', () => {
    expect(old.jump).toBeGreaterThan(0.8 * HIGH);
    expect(now.jump).toBeLessThan(0.75 * old.jump);
    expect(now.low).toBeGreaterThanOrEqual(old.low - 1e-6);
  });
  it('leaves glue that was laid before as it was', () => {
    expect(bead(false).set).toBeUndefined();
    expect(bead(true).set).toBe(true);
  });
});
