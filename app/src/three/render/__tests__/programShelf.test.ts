/** A program stays when the last sheet that was drawn with it goes, and with it nothing of that sheet; no more than so many. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { ProgramShelf } from '../programShelf';

/** three's own books, as much of them as the shelf reads. */
function books() {
  const all = new WeakMap<object, Record<string, unknown>>(), freed: string[] = [];
  const make = (...keys: string[]) => {
    const m = new THREE.ShaderMaterial({ uniforms: { picture: { value: new Uint8Array(9) } } });
    m.userData = { big: new Uint8Array(9) };
    m.customProgramCacheKey = m.customProgramCacheKey.bind(m.userData);
    all.set(m, { programs: new Map(keys.map((k) => [k, {}])), uniforms: m.uniforms });
    m.addEventListener('dispose', () => freed.push(...keys));
    return m;
  };
  return { freed, make, shelf: new ProgramShelf({ get: (m) => all.get(m) ?? {} }), of: (m: object) => all.get(m)! };
}
const drop = (b: ReturnType<typeof books>, m: THREE.Material) => (b.shelf.keep(m), m.dispose());

it('one of each is kept, emptied; the next with the same program goes as ever', () => {
  const b = books(), one = b.make('a'), two = b.make('a');
  drop(b, one);
  expect(b.freed).toEqual([]);
  expect([one.userData, one.uniforms, Object.keys(b.of(one))]).toEqual([{}, {}, ['programs']]);
  expect(one.customProgramCacheKey()).toBe('');
  drop(b, two);
  expect(b.freed).toEqual(['a']);
  drop(b, one);
  expect(b.shelf.size).toBe(1);
  b.shelf.clear();
  expect(b.freed).toEqual(['a', 'a']);
});

it('the longest unused goes first, and one without a program is not kept', () => {
  const b = books();
  for (let i = 0; i < 96; i++) drop(b, b.make(`${i}`));
  expect(b.freed).toEqual([]);
  drop(b, b.make('0'));
  expect(b.freed).toEqual(['0']);
  drop(b, b.make('new'));
  expect(b.freed).toEqual(['0', '1']);
  const bare = b.make();
  drop(b, bare);
  expect(b.shelf.size).toBe(96);
});
