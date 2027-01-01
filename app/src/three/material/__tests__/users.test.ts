/** The shared paper textures stay while any renderer is there that draws with them. */
import { expect, it } from 'vitest';
import { usePaperTextures } from '../index';
import { paperTextures } from '../textures';

it('the paper textures go with the last renderer, not with the first that goes', () => {
  const none = new Uint8Array(4), data = { fibre: none, tooth: none, form: none, crumple: none }, screen = usePaperTextures(), small = usePaperTextures(), set = paperTextures(data);
  small();
  small();
  expect(paperTextures(data)).toBe(set);
  screen();
  expect(paperTextures(data)).not.toBe(set);
});
