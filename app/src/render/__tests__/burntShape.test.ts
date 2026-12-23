/** A card with a shape whose edge burnt away: no ghost of the old edge on the table (CUT-190). */
import { describe, expect, it } from 'vitest';
import { bakeCardBurn } from '../../build/burnPiece';
import { cardOutline } from '../../cut/cardOutline';
import { rasterizeCoverage } from '../../geometry/raster';
import { pointInRings } from '../../geometry/polygon';
import { decodeBurn, emptyGrid, encodeBurn, sampleBurn, type BurnMap } from '../../model/burn';
import { createProject } from '../../model/factory';
import { afterFire, pastTheEdge } from '../burntShape';

function heart(): { o: NonNullable<ReturnType<typeof cardOutline>>; map: BurnMap; cut: number; mm: number } {
  const p = createProject({ dpi: 100 }), { widthPx: W, heightPx: H } = p.canvas, mm = 100 / 25.4;
  p.background = { ...p.background, shape: { v: 1, kind: 'heart' }, edge: 'scissors' };
  const o = cardOutline(p)!, g = emptyGrid(0, 0, mm, Math.ceil(W / mm), Math.ceil(H / mm)), cut = 0.7 * W;
  // everything right of a line is gone, as the fire writes it: only where there is paper
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if ((x + 0.5) * mm > cut && pointInRings((x + 0.5) * mm, (y + 0.5) * mm, o.rings)) g.gone[y * g.w + x] = 255;
  return { o, map: encodeBurn(g), cut, mm };
}

describe('the edge of a shape that burnt away', () => {
  it('is gone beside the paper too, as far as a fibre stands out, and nowhere else', () => {
    const { o, map, cut, mm } = heart(), g = decodeBurn(pastTheEdge(map, o));
    let beside = 0, whole = 0;
    for (const [x, y] of o.rings[0]) {
      // a step of 2 mm outwards, from the middle of the heart
      const dx = x - o.widthPx / 2, dy = y - o.heightPx * 0.4, l = Math.hypot(dx, dy), X = x + (dx / l) * 2 * mm, Y = y + (dy / l) * 2 * mm;
      if (X < mm || Y < mm || X > o.widthPx - mm || Y > o.heightPx - mm || pointInRings(X, Y, o.rings)) continue;
      const gone = sampleBurn(g, g.gone, X, Y);
      if (x > cut + 5 * mm) beside++, expect(gone).toBeGreaterThan(0.9);
      if (x < cut - 5 * mm) whole++, expect(gone).toBe(0);
    }
    expect(beside).toBeGreaterThan(20);
    expect(whole).toBeGreaterThan(20);
    // (one burn, one map: the renderer knows it by that)
    expect(pastTheEdge(map, o)).toBe(pastTheEdge(map, o));
  });

  it('browns the paper, not the table beside it', () => {
    const { o, map, mm } = heart(), k = 0.5, w = Math.round(o.widthPx * k), h = Math.round(o.heightPx * k);
    const paper = rasterizeCoverage(o.rings.map((r) => r.map(([x, y]) => [x * k, y * k] as [number, number])), w, h);
    const { mul, add } = bakeCardBurn(pastTheEdge(map, o), w, h, k, mm * k, false, paper), whole = bakeCardBurn(map, w, h, k, mm * k, false).add;
    let brown = 0, table = 0;
    for (let i = 0; i < w * h; i++) {
      if (mul[i * 4] > 200 && add[i * 4] < 20) continue;
      if (paper[i] === 1) brown++, expect(add[i * 4 + 3]).toBe(255);
      if (paper[i] === 0) table++, expect(add[i * 4 + 3]).toBe(0);
    }
    // (there is something to keep off the table: the rim of the hole goes on beside the paper)
    expect(brown).toBeGreaterThan(50);
    expect(table).toBeGreaterThan(10);
    // a rectangle is paper all over
    for (let i = 3; i < whole.length; i += 4) if (whole[i] !== 255) throw new Error('a rectangle must stay as it was');
  });

  it('throws no shadow: the outline ends where the fire stopped', () => {
    const { o, map, cut, mm } = heart(), { rings, key } = afterFire(map, o);
    expect(key).not.toBe(o.key);
    let far = 0;
    for (const r of rings) for (const [x] of r) far = Math.max(far, x);
    expect(Math.abs(far - cut)).toBeLessThan(1 * mm);
    expect(Math.min(...rings.flat().map(([x]) => x))).toBeCloseTo(Math.min(...o.rings.flat().map(([x]) => x)), -1);
  });
});
