/** Grids that are seldom looked at are put away packed (../lean.ts): there again at once, the same to the bit. */
import { describe, expect, it } from 'vitest';
import { finish } from '../../../util/steps';
import { Lean } from '../lean';

const grid = (n: number): Float32Array => Float32Array.from({ length: n }, (_, k) => (k % 500 < 460 ? -1 : Math.sin(k)));
const make = () => {
  const z = grid(70001), mask = Uint8Array.from({ length: 5003 }, (_, k) => (k % 700 < 300 ? 1 : 0)), clamped = new Uint8ClampedArray(z.buffer, 4, 4096), few = Float32Array.from([1, NaN, -0]);
  const shape = { height: z, bubbles: [[1, 2]] };
  return { a: { z, d: z, few }, list: [shape, { mask }], again: shape, clamped, name: 'x', none: undefined, nil: null };
};

describe('grids put away', () => {
  it('come back the same to the bit, one array as one array, one object as one object', () => {
    const was = make(), held = new Lean(make());
    finish(held.pack());
    // (nobody has it any more)
    (held as unknown as { seen: null }).seen = null;
    const now = held.value;
    expect(now).toEqual(was);
    expect(new Uint32Array(now.a.z.buffer)).toEqual(new Uint32Array(was.a.z.buffer));
    expect(now.a.z).toBe(now.a.d);
    expect(now.again).toBe(now.list[0]);
    expect(now.list[1]).not.toBe(now.again);
    expect(Object.keys(now)).toEqual(Object.keys(was));
  });
  it('are the ones somebody still has, for as long as he has them; and small', () => {
    const value = make(), held = new Lean(value);
    expect(held.value).toBe(value);
    const steps = [...held.pack()].length;
    expect(steps, 'in steps').toBeGreaterThan(2);
    expect(held.value).toBe(value);
    const { grids } = (held as unknown as { packed: { grids: { parts: Uint32Array[] }[] } }).packed;
    expect(grids.length, 'each array once').toBe(3);
    expect(grids[0].parts.reduce((n, p) => n + p.byteLength, 0)).toBeLessThan(value.a.z.byteLength / 5);
  });
  it('a value without any is left as it is', () => {
    const value = { a: [1, 2, 3], b: new Float32Array(10) }, held = new Lean(value);
    finish(held.pack());
    expect(held.value).toBe(value);
    expect((held as unknown as { packed: unknown }).packed).toBe(null);
  });
});
