/**
 * For every test (vitest.config.ts): two long rows of numbers that are the same, number for number, are found the same at once. `toEqual` looks
 * at each place of a row with all it knows of objects, which took seconds for a picture or a map of heights. Only a yes is given here: rows that
 * differ, are short or hold anything but numbers go to vitest as ever, so what passes, what fails and what is said about it stay as they were.
 */
import { expect } from 'vitest';

const LONG = 64;
type Row = ArrayLike<number> & object;
const kindOf = (v: unknown): object | null => (Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView)) ? Object.getPrototypeOf(v) : null);

/** true: the same numbers in the same kind of row (NaN is NaN, 0 is not -0, as `toEqual` has it). undefined: not for here to say. */
export function sameNumbers(a: unknown, b: unknown): true | undefined {
  const kind = kindOf(a);
  if (!kind || kind !== kindOf(b)) return undefined;
  const x = a as Row, y = b as Row, n = x.length;
  if (n < LONG || n !== y.length) return undefined;
  for (let i = 0; i < n; i++) if (typeof x[i] !== 'number' || !Object.is(x[i], y[i])) return undefined;
  return true;
}

expect.addEqualityTesters([sameNumbers]);
