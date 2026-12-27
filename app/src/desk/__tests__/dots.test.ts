import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { mendHoles, makeHoles, pokeThrough } from '../../holes/make';
import { createProject } from '../../model/factory';
import type { PokeTool } from '../../model/pokes';
import type { Project } from '../../model/types';
import { mended, punched, hangs } from '../dots';
import { normalizeDesk, tidyDesk } from '../log';
import { deskScene } from '../scene';
import { startDesk, stopDesk } from '../session';

beforeAll(() => void startDesk());
afterAll(stopDesk);

const card = (): Project => createProject();
const whole = (p: Project) => [[[0, 0], [p.canvas.widthPx, 0], [p.canvas.widthPx, p.canvas.heightPx], [0, p.canvas.heightPx]] as [number, number][]];

function poke(p: Project, tool: PokeTool, count: number, seed = 1, step = 100): Project {
  const holes = makeHoles([[100, 100], [100 + step * (count - 1), 100]], { tool, mm: 6, gapMm: step * (25.4 / p.canvas.dpi) - 6, skill: 0.75, seed, dpi: p.canvas.dpi });
  const made = pokeThrough(p, holes, [], whole(p)).project;
  return produce(made, (d) => punched(d as Project, p, made));
}
const dots = (p: Project) => deskScene(p).scraps.filter((s) => s.kind === 'dot');

describe('the dots of the hole punch', () => {
  it('lies on the desk, one for each hole, in the paper of the card', () => {
    const p = poke(card(), 'punch', 5);
    expect(dots(p)).toHaveLength(p.pokes!.list.length);
    expect(dots(p)[0].paper.c).toBe(p.background.color);
    // beside the card
    const { card: c } = deskScene(p);
    for (const s of dots(p)) expect(s.x < 0 || s.x > c.w || s.y < 0 || s.y > c.h).toBe(true);
  });

  it('is left by the punch only', () => {
    for (const tool of ['pin', 'awl', 'pencil'] as const) expect(poke(card(), tool, 3).desk).toBeUndefined();
  });

  it('keeps one entry for a row of clicks, and the earlier dots stay where they were', () => {
    const a = poke(card(), 'punch', 3), b = poke(a, 'punch', 2, 9);
    expect(b.desk!.events).toHaveLength(1);
    const was = dots(a), now = dots(b);
    expect(now.length).toBeGreaterThan(was.length);
    was.forEach((s, i) => expect([now[i].x, now[i].y, now[i].rot]).toEqual([s.x, s.y, s.rot]));
  });

  it('no two are alike, and of thirty some lie on their face', () => {
    const all = dots(poke(card(), 'punch', 30, 1, 30));
    expect(all).toHaveLength(30);
    expect(new Set(all.map((s) => JSON.stringify(s.rings))).size).toBe(all.length);
    const back = all.filter((s) => s.faceDown).length;
    expect(back).toBeGreaterThan(1);
    expect(back).toBeLessThan(all.length / 2);
  });

  it('is not made for holes a saved card had already', () => {
    const p = card();
    const old = pokeThrough(p, makeHoles([[500, 500]], { tool: 'punch', mm: 6, gapMm: 2, skill: 0.5, seed: 3, dpi: p.canvas.dpi }), [], whole(p)).project;
    expect(deskScene(old).scraps).toHaveLength(0);
    const more = poke(old, 'punch', 1, 7);
    expect(dots(more)).toHaveLength(more.pokes!.list.length - old.pokes!.list.length);
  });

  it('is saved, tidied and taken away with its hole', () => {
    const p = poke(card(), 'punch', 4);
    expect(normalizeDesk(JSON.parse(JSON.stringify(p.desk)))).toEqual(p.desk);
    expect(dots({ ...p, desk: tidyDesk(p.desk) }).every((s) => s.tidied)).toBe(true);
    const q = p.pokes!.list[0];
    const gone = mendHoles(p, [[q.x, q.y]], 4, []).project;
    const after = produce(gone, (d) => mended(d as Project, p, gone));
    expect(dots(after)).toHaveLength(dots(p).length - 1);
  });
});

it('a dot that still hangs in its hole does not lie on the desk too', () => {
  const q = (n: number, s: number) => ({ x: 50, y: 50, d: 6, t: 'punch' as const, s, n });
  const clumsy = Array.from({ length: 200 }, (_, n) => hangs(q(n, 0))).filter(Boolean).length;
  expect(clumsy).toBeGreaterThan(20);
  expect(clumsy).toBeLessThan(150);
  for (let n = 0; n < 200; n++) expect(hangs(q(n, 1))).toBe(false);
});
