/** What is left of the twisted ends of a pipe cleaner handle stands outwards, away from where one takes hold of it: only on one made since (PipeHandle.endsV). */
import { expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';
import { handleForm, type HandleLook } from '../handle';
import { createCraftLayer, newHandle } from '../model';

type V3 = readonly [number, number, number];
const look = (seed: number, slop: number, endsOut: boolean): HandleLook => ({ a: [0, 0], b: [52, 0], sizeMm: 6, seed, slop, heightMm: 37, lean: 45, ends: 'twisted', edge: [null, null], through: [true, true], ...(endsOut ? { endsOut: true } : {}) });
/** How far the point of each end stands outwards of the leg beside it, mm. */
const outwards = (o: HandleLook): number[] => {
  const [leg, ...ends] = handleForm(o).strands;
  return ends.map((e, which) => {
    const tip = e.at[e.at.length - 1] as V3, near = leg.at.reduce((m, p) => (Math.hypot(p[0] - tip[0], p[1] - tip[1], p[2] - tip[2]) < Math.hypot(m[0] - tip[0], m[1] - tip[1], m[2] - tip[2]) ? p : m));
    return (tip[0] - near[0]) * (which ? 1 : -1);
  });
};
const all = (endsOut: boolean): number[] => [0, 0.12, 0.3, 0.6, 1].flatMap((slop) => Array.from({ length: 24 }, (_, i) => outwards(look(77 * i + 5, slop, endsOut))).flat());

it('the ends stand outwards, whoever twisted them; before, about half stuck out into the handle', () => {
  expect(all(true).filter((d) => d < 0)).toEqual([]);
  expect(all(false).filter((d) => d < 0).length).toBeGreaterThan(40);
});

it('a saved handle keeps its ends until it is brought up to date', () => {
  const p = createProject(), k = p.canvas.dpi / 25.4, l = createCraftLayer('yarn', 60 * k, 60 * k, { yarn: 'pipe', path: [[-26 * k, 0], [26 * k, 0]] });
  l.handle = newHandle(p, l);
  p.layers = [l];
  expect(l.handle.endsV).toBe(1);
  expect(unpackProject(packProject(p, [])).project.layers).toEqual(p.layers);
  expect(olderLook(p).items).toEqual([]);
  const { endsV: _, ...had } = l.handle, old = { ...p, layers: [{ ...l, handle: had }] };
  expect(unpackProject(packProject(old, [])).project.layers).toEqual(old.layers);
  expect(olderLook(old).items.map((i) => i.text).join()).toMatch(/twisted ends of 1 pipe cleaner handle/);
  expect(toNewestLook(old).layers).toEqual(p.layers);
});
