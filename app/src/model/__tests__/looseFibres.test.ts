/** The loose fibres of coloured paper (PAP-076): only cards with the mark fibredAs; fewer and fainter, uneven by sheet, none on smooth card. */
import { describe, expect, it } from 'vitest';
import { packProject, unpackProject } from '../../project/zip';
import { handled, natureRow } from '../../raytrace/matter/nature';
import { sheetNature } from '../../sheet/nature';
import { createProject } from '../factory';
import { looseOf, natureOf } from '../pulp';

const BLUE = [0.08, 0.19, 0.39] as const;
const seeds = Array.from({ length: 400 }, (_, i) => String(i));

describe('loose fibres on coloured paper', () => {
  it('a new card has the mark, it is saved and opened, and an old card stays without it', () => {
    const p = createProject();
    expect(p.fibredAs).toBe(1);
    expect(unpackProject(packProject(p, [])).project.fibredAs).toBe(1);
    delete p.fibredAs;
    expect('fibredAs' in unpackProject(packProject(p, [])).project).toBe(false);
  });
  it('an old card says of its sheets just what it said before, in every view', () => {
    const p = createProject();
    delete p.fibredAs;
    expect(handled(p).fibred).toBe(false);
    for (const id of seeds.slice(0, 20)) {
      const n = natureOf(id, 'construction', BLUE)!;
      expect(n).not.toHaveProperty('loose');
      // (the fourth number is what the shader reads: not below zero means drawn as before)
      expect(natureRow(n, [])[3]).toBe(n.hairs);
      expect(sheetNature({ ...p, id }, 'construction', BLUE)).not.toHaveProperty('loose');
    }
  });
  it('tells the shader how many lie on the sheet as a number of -1 and below', () => {
    const n = natureOf('a', 'construction', BLUE)!;
    expect(natureRow({ ...n, loose: 0 }, [])[3]).toBe(-1);
    expect(natureRow({ ...n, loose: 0.8 }, [])[3]).toBeCloseTo(-1.8, 6);
  });
  it('smooth card and coated paper have none, some sheets of the others hardly any, and no two the same', () => {
    for (const paper of ['cardstock', 'linen', 'glossy-photo', 'foil']) for (const id of seeds.slice(0, 40)) expect(looseOf(id, paper, BLUE), paper).toBe(0);
    const v = seeds.map((id) => looseOf(id, 'construction', BLUE)), bare = v.filter((x) => x < 0.15).length / v.length;
    expect(bare).toBeGreaterThan(0.18);
    expect(bare).toBeLessThan(0.33);
    expect(Math.max(...v)).toBeGreaterThan(1);
    expect(looseOf('7', 'construction', BLUE)).toBe(looseOf('7', 'construction', BLUE));
  });
});
