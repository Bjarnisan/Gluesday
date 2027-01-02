/** Clear tape that hangs in the air over a cord: in a photo what is under it is lit where and as it lies itself (body.ts aloft). How much light comes from there is measured in a photo: tests/photo/cleartape.mjs. */
import { expect, it } from 'vitest';
import { traceWgsl } from '../../shaders';
import { CLEAR } from '../table';

const code = traceWgsl('photo', new Set(['clear'])), lines = code.split('\n').filter((l) => !l.trim().startsWith('//'));
const where = (word: string): string[] => lines.filter((l) => l.includes(word));

it('light leaves from the top of the tape, and as the tape leans, only where it does not hang free', () => {
  const top = where('up = over.p');
  expect(top).toHaveLength(3);
  expect(top.filter((l) => l.includes('!aloft'))).toHaveLength(2);
  // (the third, and the slope of the tape as that of the paper, stand in one block that asks it)
  const at = code.indexOf('over.n, over.film)'), head = code.lastIndexOf('if (over.on != 0u && over.ior > 1.0', at);
  expect(at).toBeGreaterThan(0);
  expect(code.slice(head, code.indexOf('{', head))).toContain('!aloft');
  expect(code.indexOf(top.find((l) => !l.includes('!aloft'))!)).toBeGreaterThan(head);
  expect(code.indexOf(top.find((l) => !l.includes('!aloft'))!)).toBeLessThan(at);
  // the noise filter too goes by what is under it
  expect(where('over.n - ns').every((l) => l.includes('!aloft'))).toBe(true);
});

it('so it is for clear tape only, and every other photo has the very same dice', () => {
  // (paper tape scatters, glue wets: of the films only the clear ones have neither milk nor spread)
  const clear = Object.entries(CLEAR).filter(([, c]) => c.kind === 'film' && !c.milk && !c.spread).map(([k]) => k);
  expect(clear.filter((k) => k.startsWith('tape-')).sort()).toEqual(['tape-clear', 'tape-flat']);
  expect(where('sheer = true')).toHaveLength(1);
  expect(where('sheer = true')[0]).toContain('M.kind < 3.5 && M.free == 0.0 && M.wall == 0.0');
  expect(where('sheer = false')).toHaveLength(1);
  // (no die is thrown unless it is such a tape)
  expect(where('let aloft')[0]).toMatch(/let aloft = sheer && .*walkRand\(\)/);
});
