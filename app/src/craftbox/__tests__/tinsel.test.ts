/** A tinsel pipe cleaner: a kind of yarn that is saved, keeps the pipe cleaner's thickness, and is flat strips on two wires. */
import { describe, expect, it } from 'vitest';
import { createCraftLayer, isPipe, sizeKey, sizeRange } from '../model';
import { buildSprite, yarnLines } from '../sprites';
import { tinselStrips } from '../tinsel';
import { tinselMeshes } from '../../raytrace/shape/tinsel';
import { createProject } from '../../model/factory';
import { normalizeProject } from '../../project/zip';

const PPM = 12;
const spec = (yarn: 'pipe' | 'tinsel', skill: number) => ({ kind: 'yarn' as const, x: 0, y: 0, sizeMm: 6, color: '#1f8a45', seed: 7, skill, yarn, path: [[-30 * PPM, 0], [30 * PPM, 0]] as [number, number][] });

describe('a tinsel pipe cleaner', () => {
  it('is a pipe cleaner by name and thickness', () => {
    const l = createCraftLayer('yarn', 0, 0, { yarn: 'tinsel' });
    expect([l.name, l.sizeMm, sizeKey('yarn', 'tinsel'), sizeRange('yarn', 'tinsel'), isPipe('tinsel'), isPipe('wool')]).toEqual(['Pipe cleaner', 6, 'pipe', [4, 8], true, false]);
  });

  it('is still tinsel after the card is saved and opened', () => {
    const project = createProject({ styleId: 'cutglue' });
    project.layers.push(createCraftLayer('yarn', 0, 0, { yarn: 'tinsel', color: '#c3c6cb' }));
    const back = normalizeProject(JSON.parse(JSON.stringify(project))).layers;
    expect(back.map((l) => (l.kind === 'craft' ? [l.yarn, l.sizeMm, l.color] : null))).toEqual([['tinsel', 6, '#c3c6cb']]);
  });

  it('has strips on all sides, some bent and missing with a poor hand, the same every time', () => {
    const neat = tinselStrips(100, 6, 7, 0), poor = tinselStrips(100, 6, 7, 1);
    expect(neat).toEqual(tinselStrips(100, 6, 7, 0));
    expect(neat.length).toBeGreaterThan(900);
    expect(poor.length).toBeLessThan(neat.length);
    const ends = neat.map((s) => s.line[3]);
    expect([ends.some((e) => e[1] > 2), ends.some((e) => e[1] < -2), ends.some((e) => e[2] > 2), ends.some((e) => e[2] < -2)]).toEqual([true, true, true, true]);
    // (flat strips, 0.3 to 1 mm wide)
    expect(neat.every((s) => s.wide >= 0.3 && s.wide <= 1)).toBe(true);
  });

  it('is painted otherwise than the fuzzy one, and seen through between its strips', () => {
    const a = buildSprite(spec('tinsel', 0.75), PPM), b = buildSprite(spec('pipe', 0.75), PPM);
    const covered = (s: typeof a): number => s.alb.reduce((n, v, i) => n + (i % 4 === 3 && v > 128 ? 1 : 0), 0);
    expect(covered(a)).toBeGreaterThan(0.3 * covered(b));
    expect(covered(a)).toBeLessThan(covered(b));
  });

  it('is shapes on the card in a photo: strips in two lots and two wires', () => {
    const m = tinselMeshes(yarnLines(spec('tinsel', 1), PPM), { sizeMm: 6, seed: 7 }, 0, () => 0, 0);
    expect([m.body.material, m.hairs.material, m.wire.material]).toEqual([0, 1, 2]);
    for (const q of [m.body, m.hairs, m.wire]) expect(q.indices.length).toBeGreaterThan(300);
    const z = (p: Float32Array): number[] => Array.from(p).filter((_, i) => i % 3 === 2);
    expect(Math.min(...z(m.body.positions))).toBeGreaterThan(0);
    expect(Math.max(...z(m.body.positions))).toBeLessThan(8);
  });
});
