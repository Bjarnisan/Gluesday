/**
 * How far every point of a piece is from its cut edge: each cell takes over the nearest place that one beside it knows (edt.ts propagateClosestPoints). Where those places are is
 * carried along from cell to cell and not fetched anew; each cell still ends with the very place that plain asking gives it.
 */
import { expect, it } from 'vitest';
import { mulberry32 } from '../../util/random';
import { propagateClosestPoints } from '../edt';

/** The same rule, written down plainly: two passes, each row there and back, every neighbour asked by its number. */
function plain(slot: Int32Array, qx: Float32Array, qy: Float32Array, w: number, h: number, cell: number): Int32Array {
  const far = (s: number, i: number, j: number): number => { const dx = (i + 0.5) * cell - qx[s], dy = (j + 0.5) * cell - qy[s]; return dx * dx + dy * dy; };
  const d2 = Float32Array.from(slot, (s, c) => (s < 0 ? Infinity : far(s, c % w, Math.floor(c / w))));
  const ask = (i: number, j: number, from: readonly (readonly [number, number])[]): void => {
    const c = j * w + i;
    let best = d2[c], is = slot[c];
    for (const [a, b] of from) {
      if (i + a < 0 || i + a >= w || j + b < 0 || j + b >= h) continue;
      const s = slot[(j + b) * w + i + a];
      if (s >= 0 && far(s, i, j) < best) (best = far(s, i, j)), (is = s);
    }
    d2[c] = best;
    slot[c] = is;
  };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) ask(i, j, [[-1, -1], [0, -1], [1, -1], [-1, 0]]);
    for (let i = w - 2; i >= 0; i--) ask(i, j, [[1, 0]]);
  }
  for (let j = h - 1; j >= 0; j--) {
    for (let i = w - 1; i >= 0; i--) ask(i, j, [[1, 1], [0, 1], [-1, 1], [1, 0]]);
    for (let i = 1; i < w; i++) ask(i, j, [[-1, 0]]);
  }
  return slot;
}

it('every cell knows the place that plain asking gives it: few places and many, in lines, and in pictures one cell wide', () => {
  const r = mulberry32(12);
  for (let k = 0; k < 160; k++) {
    const w = k % 10 ? 1 + Math.floor(70 * r()) : 1, h = k % 10 === 1 ? 1 : 1 + Math.floor(60 * r()), cell = k % 3 ? 1 : 2, n = 1 + Math.floor((k % 4 ? 90 : 4) * r());
    const qx = new Float32Array(n), qy = new Float32Array(n), slot = new Int32Array(w * h).fill(-1);
    for (let q = 0; q < n; q++) {
      // (every other time along a line, as an edge is)
      const t = q / n, x = k % 2 ? (0.1 + 0.7 * t) * w : r() * w, y = k % 2 ? (0.2 + 0.5 * t) * h : r() * h;
      qx[q] = x * cell;
      qy[q] = y * cell;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1]]) { const i = Math.floor(x) + a, j = Math.floor(y) + b; if (i < w && j < h && (!a || q % 3)) slot[j * w + i] = q; }
    }
    expect(Array.from(propagateClosestPoints(slot.slice(), qx, qy, w, h, cell)), `${k}: ${w} x ${h}`).toEqual(Array.from(plain(slot.slice(), qx, qy, w, h, cell)));
  }
});
