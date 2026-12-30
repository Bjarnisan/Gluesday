import { describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { createProject } from '../../../model/factory';
import { packProject, unpackProject } from '../../../project/zip';
import { hashSeed } from '../../../util/random';
import type { RtMesh } from '../../scene';
import { yarnMeshes, type YarnLook } from '../yarn';

const line = { pts: Array.from({ length: 41 }, (_, i): [number, number] => [0.5 * i, 2 * Math.sin(i / 6)]), lift: Array.from({ length: 41 }, () => 0), thin: 1 };
const to = (x: number, y: number): [number, number] => [x, y];
const make = (look: YarnLook) => yarnMeshes([line], look, to, () => 0, 3);
/** Both bodies, to a thousandth of a millimetre, in one number. */
const print = (m: { body: RtMesh; hairs: RtMesh }): number => hashSeed([m.body, m.hairs].map((q) => Array.from(q.positions, (v) => Math.round(v * 1000)).join(',')).join('|'));

describe('yarn and thread of their own kinds (version 2)', () => {
  it('leaves a yarn saved before exactly as it was', () => {
    // (the two numbers were compared with the code before the change)
    expect(print(make({ sizeMm: 3, soft: true, seed: 5 }))).toMatchInlineSnapshot(`3032623209`);
    expect(print(make({ sizeMm: 3, soft: false, seed: 5 }))).toMatchInlineSnapshot(`3973768805`);
  });

  it('new cord is cotton string: of another make, furrier, and marked in the file', () => {
    const was = make({ sizeMm: 3, soft: false, seed: 5 }), now = make({ sizeMm: 3, soft: false, seed: 5, cotton: true });
    expect(now.hairs.indices.length).toBeGreaterThan(1.3 * was.hairs.indices.length);
    expect(createCraftLayer('yarn', 0, 0, { yarn: 'cord' }).cordV).toBe(2);
    const project = createProject();
    project.layers.push(createCraftLayer('yarn', 10, 10, { yarn: 'cord' }), { ...createCraftLayer('yarn', 20, 20, { yarn: 'cord' }), cordV: 7 as unknown as 2 });
    const back = unpackProject(packProject(project, [])).project.layers.slice(-2);
    expect(back.map((l) => (l.kind === 'craft' ? l.cordV : 'x'))).toEqual([2, undefined]);
  });

  it('new yarn is furrier, and a poor one of another make again', () => {
    const was = make({ sizeMm: 3, soft: true, seed: 5 }), now = make({ sizeMm: 3, soft: true, seed: 5, v: 2 });
    expect(now.hairs.indices.length).toBeGreaterThan(1.4 * was.hairs.indices.length);
    expect(print(make({ sizeMm: 3, soft: true, seed: 5, v: 2, poor: 1 }))).not.toBe(print(now));
  });

  it('a small child laces with furry wool, a good hand keeps its smooth sewing thread', () => {
    const sewn = (sizeMm: number) => yarnMeshes([line], { sizeMm, soft: false, seed: 5, thread: [0.1, 0.1, 0.4] }, to, () => 0, 3);
    expect(sewn(2).hairs.indices.length).toBeGreaterThan(5 * sewn(1).hairs.indices.length);
  });

  it('new yarn keeps its mark in the file; a made-up mark is dropped', () => {
    const yarn = createCraftLayer('yarn', 10, 10);
    expect(yarn.sewV).toBe(2);
    const project = createProject();
    project.layers.push(yarn, { ...createCraftLayer('yarn', 20, 20), sewV: 7 as unknown as 2 });
    const back = unpackProject(packProject(project, [])).project.layers.slice(-2);
    expect(back.map((l) => (l.kind === 'craft' ? l.sewV : 'x'))).toEqual([2, undefined]);
  });
});
