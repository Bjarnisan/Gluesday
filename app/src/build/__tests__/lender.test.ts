/** The small pictures of the pages are drawn from the pieces of the card on screen, where those are the same: they are not cut and held a second time (LayerBuilder.lender). */
import { expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Layer } from '../../model/types';
import { LayerBuilder } from '../builder';

const card = () => {
  const p = { ...createProject({ dpi: 60 }), id: 'one card' }, l = { ...createShapeLayer(p, 'rect', '#b03a2e'), width: 90, height: 60, id: 'l1', seed: 5 } as Layer;
  return { p: { ...p, layers: [l] }, l };
};
const other = (l: Layer): Layer => ({ ...l, seed: 6 });

it('the very build of the card on screen is used, also one from before; another state is built here', async () => {
  const main = new LayerBuilder({ workers: false, pastBytes: 1e8 }), small = new LayerBuilder({ workers: false }), { p, l } = card();
  small.borrowFrom(main);
  const first = await main.ensure(p, l);
  expect(await small.ensure(p, l)).toBe(first);
  const second = await main.ensure(p, other(l));
  expect(second).not.toBe(first);
  expect(await small.ensure(p, other(l))).toBe(second);
  expect(await small.ensure(p, l), 'undone: kept by the other one').toBe(first);
  // (and it stays there for the undo of the card itself)
  expect(await main.ensure(p, l)).toBe(first);
  const own = await small.ensure(p, { ...l, seed: 7 } as Layer);
  expect(own).toBeTruthy();
  expect(main.latest('l1')).toBe(first);
});

it('what is borrowed is what it would have built', async () => {
  const main = new LayerBuilder({ workers: false }), small = new LayerBuilder({ workers: false }), alone = new LayerBuilder({ workers: false }), { p, l } = card();
  small.borrowFrom(main);
  await main.ensure(p, l);
  const [a, b] = [await small.ensure(p, l), await alone.ensure(p, l)];
  expect(a!.pieces.map((q) => q.fields)).toEqual(b!.pieces.map((q) => q.fields));
  expect(a!.pieces.map((q) => q.albedo)).toEqual(b!.pieces.map((q) => q.albedo));
});

it('asked while the card on screen is still being cut: it is waited for; given up there, it is cut here', async () => {
  const main = new LayerBuilder({ workers: false }), small = new LayerBuilder({ workers: false }), { p, l } = card();
  small.borrowFrom(main);
  const a = main.ensure(p, l), b = small.ensure(p, l);
  expect(await b).toBe(await a);
  const c = main.ensure(p, other(l)), d = small.ensure(p, other(l));
  main.prune(new Set());
  await c;
  expect(await d).toBeTruthy();
});

it('the card on screen takes what the small one has finished, and does not wait for it; both at once end with one build', async () => {
  const main = new LayerBuilder({ workers: false }), small = new LayerBuilder({ workers: false }), { p, l } = card();
  small.borrowFrom(main);
  const first = await small.ensure(p, l);
  expect(await main.ensure(p, l)).toBe(first);
  // (the small one begins, the other begins beside it)
  const b = small.ensure(p, other(l)), a = main.ensure(p, other(l));
  await Promise.all([a, b]);
  expect(main.latest('l1')).toBe(small.latest('l1'));
  small.borrowFrom(null);
  const own = await small.ensure(p, { ...l, seed: 9 } as Layer);
  expect(await main.ensure(p, { ...l, seed: 9 } as Layer)).not.toBe(own);
});
