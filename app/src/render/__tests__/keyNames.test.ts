/** A kept key knows its objects by name: it tells them apart as before and holds none of them (Renderer.ts `named`), nor does 3D paper from the side hold an earlier card. */
import { expect, it } from 'vitest';
import { ThreeRenderer } from '../../three/render/ThreeRenderer';
import { named } from '../Renderer';

it('the same things give the same key, others another, and no object is in it', () => {
  const a = { pieces: [1] }, b = { pieces: [1] }, f = () => {};
  const key = [a, 1, 'x', null, undefined, false, f, b];
  expect(named(key)).toEqual(named([...key]));
  expect(named(key).filter((v) => (typeof v === 'object' && v !== null) || typeof v === 'function')).toEqual([]);
  expect(named([a])).not.toEqual(named([b]));
  expect(named(key).slice(1, 6)).toEqual(key.slice(1, 6));
});

it('from the side: an earlier card is let go and the straight picture drawn anew; the same card stays', () => {
  const drop = (ThreeRenderer.prototype as unknown as { dropEarlier(this: object, input: object): void }).dropEarlier;
  const built = {}, now = { layers: [{ built }] }, r = { heldInput: now as object | null, frames: [{ sceneKey: ['k'] as unknown, held: {} as unknown }], viewFrame: null };
  drop.call(r, { layers: [{ built }] });
  expect(r.heldInput).toBe(now);
  expect(r.frames[0].sceneKey).toEqual(['k']);
  drop.call(r, { layers: [{ built: {} }] });
  expect(r.heldInput).toBeNull();
  expect(r.frames[0].sceneKey).toBeNull();
});
