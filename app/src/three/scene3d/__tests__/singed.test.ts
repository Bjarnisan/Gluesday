/** The brown and the char along a burnt edge: to the last bit what the first, slow way gave (was/singed.ts). */
import { expect, it } from 'vitest';
import { finish } from '../../../util/steps';
import { singeSteps } from '../singed';
import { singeSteps as was } from './was/singed';

const W = 260, H = 180, K = 5;
const picture = (): Uint8ClampedArray => Uint8ClampedArray.from({ length: 4 * W * H }, (_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 7 === 0 ? 255 : (i * 7919 + (i >> 9) * 31) % 256));
/** Burnt all round, one corner turned and far from the origin. */
const inMm = (i: number, j: number): number => Math.min(i, j, W - 1 - i, H - 1 - j) / K - 0.3, at = (i: number, j: number): [number, number] => [0.19 * i + 0.03 * j + 41, -0.03 * i + 0.19 * j - 12];
const made = (how: typeof singeSteps, paper?: [number, number, number]): Uint8ClampedArray => { const data = picture(); finish(how(data, W, H, inMm, at, paper)); return data; };

it('the same bits, of a piece and of the card', () => {
  expect(made(singeSteps)).toEqual(made(was));
  expect(made(singeSteps, [214, 180, 97])).toEqual(made(was, [214, 180, 97]));
  expect(made(singeSteps)).not.toEqual(picture());
});
