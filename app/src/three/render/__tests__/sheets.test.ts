import { describe, expect, it } from 'vitest';
import { openIn } from '../sheets';

describe('shadow of thin paper', () => {
  it('is open in its share of the passes, for every sheet, already after a few', () => {
    for (const T of [0.05, 0.12, 0.45, 0.8])
      for (const id of ['a/0', 'b/0', 'moon/3'])
        for (const n of [16, 64, 96]) {
          let open = 0;
          for (let i = 0; i < n; i++) if (openIn(i, T, id)) open++;
          expect(Math.abs(open - T * n), `${T} ${id} ${n}`).toBeLessThanOrEqual(1.5);
        }
  });

  it('two sheets are not open in the same passes', () => {
    let both = 0;
    for (let i = 0; i < 64; i++) if (openIn(i, 0.5, 'a/0') && openIn(i, 0.5, 'b/0')) both++;
    expect(both).toBeLessThan(31);
  });
});
