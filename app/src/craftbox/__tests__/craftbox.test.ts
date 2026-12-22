import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { packProject, unpackProject } from '../../project/zip';
import type { CraftLayer, Vec2 } from '../../model/types';
import { CRAFT_DEFAULTS, CRAFT_KINDS, createCraftLayer, craftLocalBox, craftSpec, eyePair, hitCraft } from '../model';
import { isDrawn, placeCraft } from '../place';
import { buildSprite } from '../sprites';
import { spriteTiles } from '../tiles';

const project = createProject();
const pick = (craft: CraftLayer['craft']) => ({ craft, sizeMm: CRAFT_DEFAULTS[craft].sizeMm, color: CRAFT_DEFAULTS[craft].color, yarn: 'wool' as const });
const line: Vec2[] = [[100, 100], [300, 140], [500, 100]];

describe('placing', () => {
  it('buttons and eyes go where the click is, however the pointer moved', () => {
    for (const craft of ['button', 'eyes'] as const) {
      const l = placeCraft(pick(craft), line, 10)!;
      expect([l.transform.x, l.transform.y]).toEqual([100, 100]);
      expect(l.path).toBeUndefined();
      expect(isDrawn(craft)).toBe(false);
    }
  });
  it('a drawn line is kept around its middle; a dab is a tuft of cotton and no yarn at all', () => {
    const l = placeCraft(pick('yarn'), line, 10)!;
    expect([l.transform.x, l.transform.y]).toEqual([300, 120]);
    expect(l.path![0]).toEqual([-200, -20]);
    expect(placeCraft(pick('yarn'), [[5, 5]], 10)).toBeNull();
    expect(placeCraft(pick('cotton'), [[5, 5]], 10)!.path).toBeUndefined();
  });
});

describe('picking', () => {
  it('a pair of eyes is picked between the two eyes as well', () => {
    const l = createCraftLayer('eyes', 0, 0, {});
    const sure = { ...project, pieceDefaults: { ...project.pieceDefaults, skill: 0.9 } };
    expect(hitCraft(sure, l, 10, 0, 0)).toBe(true);
    expect(hitCraft(sure, l, 10, 0, 500)).toBe(false);
  });
  it('a neat hand lines the pair up exactly', () => {
    const [a, b] = eyePair(10, 1, 7);
    expect(a.y).toBeCloseTo(b.y, 6);
    expect(a.r).toBe(b.r);
  });
});

describe('building', () => {
  it('every kind builds a sprite that holds something, inside its box', () => {
    for (const craft of CRAFT_KINDS) {
      const l = placeCraft(pick(craft), craft === 'yarn' ? line : [[0, 0]], 10)!;
      const s = buildSprite(craftSpec(project, l, 1), 4);
      const tiles = spriteTiles(s, 4);
      expect(tiles.length).toBeGreaterThan(0);
      const box = craftLocalBox(project, l, 4);
      expect(box.x1).toBeGreaterThan(box.x0);
    }
  });
  it('the coarse first look covers the same ground as the full build', () => {
    for (const craft of CRAFT_KINDS) {
      const l = placeCraft(pick(craft), craft === 'yarn' || craft === 'cotton' ? line : [[0, 0]], 10)!;
      // where the solid part lies, in mm around the layer's origin
      const solid = (scale: number) => {
        const ppm = 8 * scale;
        const s = buildSprite(craftSpec(project, l, scale), ppm, scale);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < s.w * s.h; i++) {
          if (s.alb[4 * i + 3] < 200) continue;
          const x = (s.x0 + (i % s.w)) / ppm, y = (s.y0 + Math.floor(i / s.w)) / ppm;
          x0 = Math.min(x0, x), y0 = Math.min(y0, y), x1 = Math.max(x1, x), y1 = Math.max(y1, y);
        }
        return [x0, y0, x1, y1];
      };
      const full = solid(1), coarse = solid(0.3);
      // (2 mm: the loose fibres at a yarn end fall differently on a coarser grid)
      full.forEach((v, k) => expect(Math.abs(v - coarse[k]), `${craft} edge ${k}`).toBeLessThan(2));
    }
  });
  it('moving a thing does not change what is built', () => {
    for (const craft of CRAFT_KINDS) {
      const a = createCraftLayer(craft, 10, 10, {});
      const b = { ...a, transform: { ...a.transform, x: 900, y: 700 } };
      expect(craftSpec(project, b, 1)).toEqual(craftSpec(project, a, 1));
    }
  });
});

describe('saving', () => {
  it('a craft layer comes back from the file as it went in', () => {
    const layers = CRAFT_KINDS.map((c) => placeCraft(pick(c), c === 'yarn' || c === 'cotton' ? line : [[40, 50]], 10)!);
    const back = unpackProject(packProject({ ...project, layers }, [])).project.layers as CraftLayer[];
    const seen = (l: CraftLayer) => [l.kind, l.craft, l.v, l.sizeMm, l.color, l.yarn, l.path?.length, l.seed];
    expect(back.map(seen)).toEqual(layers.map(seen));
  });
});
