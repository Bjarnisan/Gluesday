/** A piece that burnt before the two edges met (no `met` on its marks) is drawn as it was: the number is from the program before that. */
import { describe, expect, it } from 'vitest';
import { burnPieces } from '../../build/burnPiece';
import { rasterizePiece } from '../../build/rasterize';
import { cutPiece } from '../../cut';
import { treeSource, lookFor } from '../../cut/__tests__/fixtures';
import { emptyGrid, encodeBurn, type BurnMap } from '../../model/burn';

const MM = 4;
const sum = (d: ArrayLike<number>): number => { let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ Math.round(d[i] * 16), 16777619) >>> 0; return h; };

function burnt(mark: Partial<BurnMap>): ArrayLike<number> {
  const src = { ...treeSource(40, lookFor('scissors', 0.5)), seed: 5 }, p = rasterizePiece(src, cutPiece(src, MM), MM);
  const w = Math.ceil(p.width / MM), h = Math.ceil(p.height / MM), g = emptyGrid(p.x, p.y, MM, w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const far = Math.hypot(i - w / 2, j - h * 0.6);
    g.gone[j * w + i] = far < 5 ? 255 : 0;
    g.scorch[j * w + i] = Math.max(0, Math.min(255, 255 * (1 - (far - 5) / 6)));
  }
  return burnPieces([p], { map: { ...encodeBurn(g), ...mark }, buildScale: 1, pxPerMm: MM, tag: 'x' })[0].albedo.data;
}

describe('a piece burnt before the edges met', () => {
  it('keeps every colour it had; one burnt since is drawn anew', () => {
    const old = sum(burnt({}));
    expect(old).toBe(123156149);
    expect(sum(burnt({ met: 1 }))).not.toBe(old);
  });
});