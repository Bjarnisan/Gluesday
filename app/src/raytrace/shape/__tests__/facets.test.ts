import { describe, expect, it } from 'vitest';
import { finish } from '../../../util/steps';
import { mulberry32 } from '../../../util/random';
import { facetsOf, refolded } from '../facets';

describe('the folds of a crumpled sheet', () => {
  // cloth: a ridge that runs in a bow across a sheet of 48 x 36 mm, with a crack in the print along a straight one, and a low corner on the table
  const W = 160, H = 120, mm = 0.3, n = W * H;
  const z = new Float32Array(n), crack = new Float32Array(n).fill(4);
  const bow = (x: number): number => 18 + 5 * Math.sin((Math.PI * x) / 48);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) * mm, y = (j + 0.5) * mm;
    z[j * W + i] = Math.max(0, 6 - 0.5 * Math.abs(y - bow(x)));
    if (Math.abs(y - bow(x)) < 0.5 && x > 12 && x < 36) crack[j * W + i] = Math.abs(y - bow(x));
  }
  const run = () => finish(refolded(z, crack, W, H, mm, () => 0, mulberry32(7)));
  const made = run();

  it('are straight from one corner point to the next, with flat paper between', () => {
    const at = (x: number, y: number): number => z[Math.min(H - 1, Math.max(0, Math.round(y / mm - 0.5))) * W + Math.min(W - 1, Math.max(0, Math.round(x / mm - 0.5)))];
    const f = finish(facetsOf(at, W * mm, H * mm, 1, 0.16, 40));
    expect(f.x.length).toBeLessThan(400); // (the lattice it starts from has 1813)
    expect(f.x.length).toBeGreaterThanOrEqual(40);
    for (let v = 0; v < f.x.length; v++) expect(Math.abs(f.z[v] - at(f.x[v], f.y[v]))).toBeLessThan(1.2);
  });
  it('leave the sheet as high as it was, and never under the table', () => {
    let far = 0, low = Infinity, sum = 0;
    for (let k = 0; k < n; k++) { far = Math.max(far, Math.abs(made.z[k] - z[k])); low = Math.min(low, made.z[k]); sum += made.z[k] - z[k]; }
    expect(low).toBeGreaterThanOrEqual(0);
    expect(far).toBeLessThan(2);
    expect(Math.abs(sum / n)).toBeLessThan(0.15);
  });
  it('come down on the table and never through it, also where the heights they are made from dip under it', () => {
    // (heights are fitted to slopes: seen in real ones, dips of 0.2 mm on 1 % of a card. The table lies 0.05 mm below 0)
    const dips = z.map((v, k) => v - 0.25 * Math.exp(-(((k % W) - 30) ** 2 + (Math.floor(k / W) - 20) ** 2) / 60) - 0.2 * Math.exp(-(((k % W) - 120) ** 2 + (Math.floor(k / W) - 100) ** 2) / 90));
    expect(Math.min(...dips)).toBeLessThan(-0.2);
    const down = finish(refolded(dips, crack, W, H, mm, () => 0, mulberry32(7))).z;
    expect(Math.min(...down)).toBeGreaterThanOrEqual(0);
    // (and away from the dips the sheet is where it was: its folds may fall a little differently, its height does not)
    let sum = 0, count = 0;
    for (let k = 0; k < n; k++) if (z[k] > 1) { sum += down[k] - made.z[k]; count++; }
    expect(Math.abs(sum / count)).toBeLessThan(0.03);
  });
  it('take the crack in the print along', () => {
    let near = 0, away = 0;
    for (let k = 0; k < n; k++) if (made.crack[k] < 0.3) { near++; if (Math.abs((Math.floor(k / W) + 0.5) * mm - bow(((k % W) + 0.5) * mm)) > 2) away++; }
    expect(near).toBeGreaterThan(20);
    expect(away).toBe(0);
  });
  it('are the same every time', () => {
    const again = run();
    expect(again.z).toEqual(made.z);
    expect(again.crack).toEqual(made.crack);
  });
});
