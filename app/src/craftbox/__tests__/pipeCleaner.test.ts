import { describe, expect, it } from 'vitest';
import { createCraftLayer, newSizeMm, sizeKey, sizeRange } from '../model';
import { createProject } from '../../model/factory';
import { packProject, unpackProject } from '../../project/zip';
import { tufted, wireStub } from '../pipe';
import { buildSprite, yarnLines } from '../sprites';
import { pipeMeshes } from '../../raytrace/shape/pipe';

const PPM = 8;
const spec = (yarn: 'wool' | 'pipe', skill: number) => ({ kind: 'yarn' as const, x: 0, y: 0, sizeMm: 6, color: '#b3262c', seed: 7, skill, yarn, path: [[-30 * PPM, 0], [30 * PPM, 0]] as [number, number][] });

/** How far its line strays from the straight line it was drawn along, mm. */
const stray = (skill: number): number => Math.max(...yarnLines(spec('pipe', skill), PPM)[0].pts.map(([, y]) => Math.abs(y)));

describe('a pipe cleaner', () => {
  it('is a kind of yarn with a thickness of its own', () => {
    const l = createCraftLayer('yarn', 0, 0, { yarn: 'pipe' });
    expect([l.name, l.sizeMm, sizeKey('yarn', 'pipe'), sizeRange('yarn', 'pipe')]).toEqual(['Pipe cleaner', 6, 'pipe', [4, 8]]);
    expect([newSizeMm('yarn', 'wool'), sizeKey('yarn', 'wool'), createCraftLayer('yarn', 0, 0).name]).toEqual([3, 'yarn', 'Yarn']);
  });

  it('is still a pipe cleaner after the card is saved and opened', () => {
    const project = createProject();
    project.layers.push(createCraftLayer('yarn', 0, 0, { yarn: 'pipe' }), { ...createCraftLayer('yarn', 9, 9), yarn: 'ribbon' as unknown as 'wool' });
    const back = unpackProject(packProject(project, [])).project.layers.slice(-2);
    expect(back.map((l) => (l.kind === 'craft' ? [l.yarn, l.sizeMm] : null))).toEqual([['pipe', 6], ['wool', 3]]);
  });

  // (CUT-236)
  it('new, has its bundles clear of one another; saved before, it is made as it was', () => {
    const made = createCraftLayer('yarn', 0, 0, { yarn: 'pipe' }), old = { ...made };
    delete old.pipeV;
    expect([made.pipeV, createCraftLayer('yarn', 0, 0, { yarn: 'tinsel' }).pipeV, createCraftLayer('yarn', 0, 0).pipeV]).toEqual([2, 2, undefined]);
    const project = createProject();
    project.layers.push(old, { ...made, id: 'b' });
    expect(unpackProject(packProject(project, [])).project.layers.slice(-2).map((l) => (l.kind === 'craft' ? l.pipeV : null))).toEqual([undefined, 2]);
    const a = buildSprite(spec('pipe', 1), PPM), b = buildSprite({ ...spec('pipe', 1), pipeV: 2 }, PPM);
    expect(a.alb).not.toEqual(b.alb);
    // the screw: a place without hairs between one bundle and the next, a third of the pitch; before, a seventh
    const gap = (crisp: boolean): number => {
      const used = new Array<boolean>(100).fill(false);
      for (let i = 0; i < 4000; i++) { const q = tufted(i * 0.0137, 0, 1.14, 7, crisp), f = q.d / 1.14 - q.turn / (2 * Math.PI); used[Math.floor((f - Math.floor(f)) * 100)] = true; }
      return used.filter((u) => !u).length / 100;
    };
    expect(gap(true)).toBeGreaterThan(0.2);
    expect(gap(false)).toBeLessThan(0.1);
  });

  it('is bent true by a God-like hand and kinked by a poor one, whose wire sticks out further', () => {
    expect(stray(1)).toBeLessThan(0.05);
    expect(stray(0)).toBeGreaterThan(1);
    const long = (slop: number) => Math.hypot(...wireStub([0, 0], [-1, 0], 3, slop).at(-1)!);
    expect(long(1)).toBeGreaterThan(3 * long(0));
  });

  it('draws its own picture, not the yarn', () => {
    const a = buildSprite(spec('pipe', 0.75), PPM), b = buildSprite(spec('wool', 0.75), PPM);
    expect(a.alb).not.toEqual(b.alb);
  });

  it('in a photo has fur all round it, resting on the card and not under it', () => {
    const lines = yarnLines(spec('pipe', 1), PPM), m = pipeMeshes(lines, { sizeMm: 6, seed: 7 }, 0, () => 0, 0);
    const z: number[] = [], y: number[] = [];
    for (let i = 0; i < m.hairs.positions.length; i += 3) (y.push(m.hairs.positions[i + 1]), z.push(m.hairs.positions[i + 2]));
    const most = (v: number[]) => v.reduce((a, b) => Math.max(a, b)), least = (v: number[]) => v.reduce((a, b) => Math.min(a, b));
    expect(least(z)).toBeGreaterThanOrEqual(0.02);
    expect(least(z)).toBeLessThan(0.5);
    expect(most(z)).toBeGreaterThan(4.5);
    expect(most(y) - least(y)).toBeGreaterThan(4.5);
    expect(m.wire.indices.length).toBeGreaterThan(0);
  });
});
