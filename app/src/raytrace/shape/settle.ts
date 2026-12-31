/**
 * The steps in which a sheet comes to rest (plate.ts says what the sum is). They are most of the time a photo of a crowded card needs before there
 * is anything to draw: hundreds of times over every point of every sheet that lies on something.
 *
 * One step is: what the bends pull with at each point, the new heights, and from those the new bends. It is not done as three walks over the whole
 * sheet but as one, row by row, the bends a row behind the heights: what a row needs is still at hand then. And each point fetches what its eight
 * neighbours pull with, where every point used to hand its pull out to them, nine times to memory and back. The sums are the same ones in the same
 * order, each rounded where it was (`round`), so a sheet lies as it did to the last bit.
 */
export interface Resting {
  w: number;
  h: number;
  z: Float32Array;
  low: Float32Array;
  limit: Float32Array;
  /** What the bends pull with, xx, yy, xy of every point. */
  Y: Float32Array;
  /** Of every point: what presses on it, what holds it (its hold times where to), and what is divided by. */
  press: Float64Array;
  held: Float64Array;
  by: Float64Array;
  /** 1 / cell^2, and how far a step goes in height and in what pulls. */
  c2: number;
  tau: number;
  sig: number;
}

const round = Math.fround;

/**
 * What row j + 1 pulls with, handed to itself (`two`: two rows have pulled), to the row below it (`one`) and to row j, which then has all of its pull:
 * its new heights, and in `was` where they are heading. Three short sums side by side and not one of nine: each rounding waits for the one before.
 */
function heights(p: Resting, j: number, one: Float64Array, two: Float64Array, was: Float64Array): void {
  const { w, h, Y, c2, z, low, press, held, by, tau } = p, q = 0.25 * c2, bent = j >= 0 && j + 2 < h; // (at the rim of the sheet nothing bends)
  let y = 3 * ((j + 1) * w + 1), a0 = 0, a = 0, b = 0, c0 = 0, c = 0, a1 = 0, b1 = 0, c1 = 0;
  for (let i = 0, k = j * w; i < w; i++, k++, y += 3) {
    if (bent && i + 2 < w) { a1 = Y[y] * c2; b1 = Y[y + 1] * c2; c1 = 2 * Y[y + 2] * q; } else a1 = b1 = c1 = 0;
    const pull = round(round(round(two[i] - c0) + b) + c1), old = z[k], v = Math.max(low[k], (old - tau * (pull + press[k]) + held[k]) / by[k]);
    two[i] = round(round(round(one[i] + a0) - 2 * (a + b)) + a1);
    one[i] = round(round(round(0 + c0) + b) - c1);
    z[k] = v;
    was[i] = round(2 * v - old);
    a0 = a; a = a1; b = b1; c0 = c; c = c1;
  }
}

/** The new bends of row j, from where the rows about it are heading. */
function bends(p: Resting, j: number, up: Float64Array, at: Float64Array, down: Float64Array): void {
  const { w, Y, limit, c2, sig } = p, s2 = sig * c2, sq = sig * (0.25 * c2), soft = 1 / (1 + sig);
  let u0 = up[0], u = up[1], m0 = at[0], m = at[1], d0 = down[0], e = down[1];
  for (let i = 1, k = j * w + 1, y = 3 * k; i + 1 < w; i++, k++, y += 3) {
    const u1 = up[i + 1], m1 = at[i + 1], d1 = down[i + 1], twice = 2 * m;
    const xx = Y[y] + s2 * (m0 + m1 - twice), yy = Y[y + 1] + s2 * (u + e - twice), xy = Y[y + 2] + sq * (d1 + u0 - d0 - u1);
    u0 = u; u = u1; m0 = m; m = m1; d0 = e; e = d1;
    // along the two ways it bends: weaker by what is elastic, and never more than the paper can stand
    const mid = 0.5 * (xx + yy), d = 0.5 * (xx - yy), s = Math.sqrt(d * d + xy * xy), top = limit[k];
    // (which of these it is changes from point to point: no question the processor could guess the answer to)
    const e1 = Math.max(-top, Math.min(top, (mid + s) * soft)), e2 = Math.max(-top, Math.min(top, (mid - s) * soft));
    const nm = 0.5 * (e1 + e2), f = s > 1e-12 ? (0.5 * (e1 - e2)) / s : 0;
    Y[y] = nm + d * f;
    Y[y + 1] = nm - d * f;
    Y[y + 2] = xy * f;
  }
}

/** `rounds` steps; lets go every twelfth. */
export function* settle(p: Resting, rounds: number): Generator<void, void> {
  const { w, h } = p, row = (): Float64Array => new Float64Array(w), one = row(), two = row(), was = [row(), row(), row()];
  for (let n = 0; n < rounds; n++) {
    one.fill(0);
    two.fill(0);
    for (let j = 0; j < h; j++) {
      heights(p, j, one, two, was[j % 3]);
      if (j > 1) bends(p, j - 1, was[(j + 1) % 3], was[(j + 2) % 3], was[j % 3]);
    }
    if (n % 12 === 11) yield;
  }
}
