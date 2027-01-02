import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import { packProject, unpackProject } from '../../project/zip';
import type { CraftLayer, Vec2 } from '../../model/types';
import { tearAlong } from '../goldTear';
import { CRAFT_DEFAULTS, CRAFT_OFFERED, createCraftLayer, newSizeMm, craftLocalBox, craftSpec, eyePair, hitCraft } from '../model';
import { isDrawn, placeCraft } from '../place';
import { type Sprite } from '../canvas';
import { buildSprite } from '../sprites';
import { spriteTiles } from '../tiles';

// The form of a wad of cotton, its skin and its fibres are made in mm, whatever the picture's resolution: the full picture and the coarse one of the same
// wad ask for the very same. It is made once for the two.
vi.mock('../cotton', async (orig) => {
  const real = await orig<typeof import('../cotton')>();
  let of = '', last: ReturnType<typeof real.cottonRelief>;
  return { ...real, cottonRelief: (...a: Parameters<typeof real.cottonRelief>) => {
    const key = JSON.stringify(a);
    if (key !== of) (last = real.cottonRelief(...a)), (of = key);
    // (whoever asks puts the fibres in an order of its own)
    return { ...last, fibres: [...last.fibres] };
  } };
});

const project = createProject();
const pick = (craft: CraftLayer['craft']) => ({ craft, sizeMm: CRAFT_DEFAULTS[craft].sizeMm, color: CRAFT_DEFAULTS[craft].color, yarn: 'wool' as const });
const line: Vec2[] = [[100, 100], [300, 140], [500, 100]];
/** Pin holes are not laid down as one thing (the needle tool makes them), so a few are pricked here. */
const put = (craft: CraftLayer['craft'], points: Vec2[]): CraftLayer =>
  // (the gold lies on a tear; a fixed, short one, so that every run is the same)
  craft === 'gold' ? createCraftLayer('gold', 0, 0, { seed: 77, path: tearAlong(line, project.canvas.widthPx, project.canvas.heightPx, project.canvas.dpi / 25.4, 77) }) : craft === 'pins' ? createCraftLayer('pins', points[0][0], points[0][1], { holes: [0, 0, 6, 40, 8, 6, 80, 0, 6] }) : placeCraft(pick(craft), points, 10)!;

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
    // (real knitting wool on a card is thicker than string)
    expect([createCraftLayer('yarn', 0, 0).sizeMm, createCraftLayer('yarn', 0, 0, { yarn: 'cord' }).sizeMm, newSizeMm('yarn', 'cord')]).toEqual([3, 2.4, 2.4]);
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

/**
 * Where something can be seen, in mm around the layer's origin: the coverage is averaged over 0.5 mm squares (the same
 * squares whatever the build size), and a square counts from 15 % covered (below the faintest thing there is, the glue at
 * about 22 %: a limit right on it would count the puddle in one build and not in the other). A limit per px would lose a
 * strand one coarse px wide that lies across two px, though the eye sees as much of it.
 */
function visibleBox(s: Sprite, ppm: number): number[] {
  const CELL = 0.5;
  // (a square's number: its row and column in one, both within 10 m of the middle)
  const sum = new Map<number, number>(), WIDE = 40009, MID = 20000;
  const spread = (a: number, b: number) => {
    const out: [number, number][] = [];
    for (let c = Math.floor(a / CELL); c * CELL < b; c++) out.push([c, Math.min(b, (c + 1) * CELL) - Math.max(a, c * CELL)]);
    return out;
  };
  for (let i = 0; i < s.w * s.h; i++) {
    const a = s.alb[4 * i + 3] / 255;
    if (!a) continue;
    const x = s.x0 + (i % s.w), y = s.y0 + Math.floor(i / s.w);
    for (const [cx, w] of spread(x / ppm, (x + 1) / ppm)) for (const [cy, h] of spread(y / ppm, (y + 1) / ppm)) {
      const k = (cx + MID) * WIDE + cy + MID;
      sum.set(k, (sum.get(k) ?? 0) + a * w * h);
    }
  }
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [key, v] of sum) {
    if (v < 0.15 * CELL * CELL) continue;
    const cx = Math.floor(key / WIDE) - MID, cy = (key % WIDE) - MID;
    box[0] = Math.min(box[0], cx * CELL), box[1] = Math.min(box[1], cy * CELL);
    box[2] = Math.max(box[2], (cx + 1) * CELL), box[3] = Math.max(box[3], (cy + 1) * CELL);
  }
  return box;
}

const SLOW = new Set<CraftLayer['craft']>(['cotton', 'pompom', 'thread', 'yarn']);

describe('building', () => {
  // (the marks of the post are not a thing put down with the tool: post/__tests__/goldPost.test.ts)
  it('every craft-box thing is tried here or named as not one: a new one cannot slip past', () => {
    // (CRAFT_DEFAULTS has a row for every kind there is, or the compiler refuses it)
    expect([...CRAFT_OFFERED, 'post'].sort()).toEqual(Object.keys(CRAFT_DEFAULTS).sort());
  });
  it('every kind builds a sprite that holds something, inside its box', () => {
    for (const craft of CRAFT_OFFERED) {
      const l = put(craft, craft === 'yarn' || craft === 'thread' ? line : [[0, 0]]);
      const s = buildSprite(craftSpec(project, l, 1), 4);
      const tiles = spriteTiles(s, 4);
      expect(tiles.length).toBeGreaterThan(0);
      const box = craftLocalBox(project, l, 4);
      expect(box.x1).toBeGreaterThan(box.x0);
    }
  });
  // fixed seeds, so that a run tells the same thing every time: 25 of each kind at each level (default, Daycare,
  // Master paper artist, and God-like, where the yarn ends get their bows)
  for (const [level, skill] of [['the default hand', undefined], ['Daycare', 0], ['Master', 0.75], ['God-like', 1]] as const)
    // (the slow ones in fives, each a test with a time limit of its own)
    for (const craft of CRAFT_OFFERED) for (const [from, to] of SLOW.has(craft) ? [[1, 5], [6, 10], [11, 15], [16, 20], [21, 25]] : [[1, 25]])
      it(`the coarse first look covers the same ground as the full build: ${craft}, ${level}, ${from} to ${to}`, () => {
        const card = skill === undefined ? project : { ...project, pieceDefaults: { ...project.pieceDefaults, skill } };
        for (let n = from; n <= to; n++) {
          const l = { ...put(craft, craft === 'yarn' || craft === 'cotton' || craft === 'thread' ? line : [[0, 0]]), seed: n * 7919 };
          const seen = (scale: number) => visibleBox(buildSprite(craftSpec(card, l, scale), 8 * scale, scale), 8 * scale);
          const full = seen(1), coarse = seen(0.3);
          full.forEach((v, k) => expect(Math.abs(v - coarse[k]), `seed ${l.seed} edge ${k}`).toBeLessThan(2));
        }
      });
  it('moving a thing does not change what is built', () => {
    // (a tear is part of the card: the gold is cut off at its outline, so where it lies matters)
    for (const craft of CRAFT_OFFERED.filter((c) => c !== 'gold')) {
      const a = createCraftLayer(craft, 10, 10, {});
      const b = { ...a, transform: { ...a.transform, x: 900, y: 700 } };
      expect(craftSpec(project, b, 1)).toEqual(craftSpec(project, a, 1));
    }
  });
});

describe('saving', () => {
  it('a craft layer comes back from the file as it went in', () => {
    const layers = CRAFT_OFFERED.map((c) => put(c, c === 'yarn' || c === 'cotton' || c === 'thread' ? line : [[40, 50]]));
    const back = unpackProject(packProject({ ...project, layers }, [])).project.layers as CraftLayer[];
    const seen = (l: CraftLayer) => [l.kind, l.craft, l.v, l.sizeMm, l.color, l.yarn, l.path?.length, l.seed];
    expect(back.map(seen)).toEqual(layers.map(seen));
  });
});
