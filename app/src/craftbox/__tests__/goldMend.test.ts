/** A card broken in a few parts and mended with gold (docs/GOLD_AND_POST.md 1), and that cards mended earlier keep what they had. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { CraftLayer, Vec2 } from '../../model/types';
import { packProject, unpackProject } from '../../project/zip';
import { hashSeed } from '../../util/random';
import { mendFactor } from '../build';
import { goldSprite } from '../gold';
import { breakCard, PIECES } from '../goldBreak';
import { tearThrough } from '../goldTear';
import { craftLocalBox, craftSpec, createCraftLayer, hitCraft } from '../model';
import { inPieces, placeCraft } from '../place';
import { type Sprite } from '../canvas';
import { buildSprite } from '../sprites';

const project = createProject();
const { widthPx: W, heightPx: H, dpi } = project.canvas;
const k = dpi / 25.4, card = { w: W, h: H, pxPerMm: k };
const HIT: Vec2 = [W * 0.52, H * 0.42];
const SEEDS = Array.from({ length: 40 }, (_, i) => 1 + i * 7919);

const d = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = ([x, y]: Vec2) => Math.min(x, W - x, y, H - y) / k;
const toLine = (p: Vec2, l: readonly Vec2[]) => {
  let best = Infinity;
  for (let i = 0; i + 1 < l.length; i++) {
    const [ax, ay] = l[i], dx = l[i + 1][0] - ax, dy = l[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, d(p, [ax + dx * t, ay + dy * t]));
  }
  return best / k;
};
const mended = (skill: number, seed = 77, pieces = PIECES.start): CraftLayer => {
  const l = placeCraft({ craft: 'gold', sizeMm: 1.6, color: '#d6a948', yarn: 'wool', card, pieces }, [HIT], 10)!;
  const again = { ...l, seed, look: { cut: { skill } } } as CraftLayer;
  // (placed with a seed of its own: broken again with this one)
  again.mend = { ...again.mend!, pieces: 0 };
  inPieces(again, pieces, card);
  return again;
};
const gold = (s: Sprite, i: number) => s.alb[4 * i + 3] > 128 && s.geo[4 * i + 2] > 0.5 && s.alb[4 * i] > s.alb[4 * i + 2] * 1.6;

describe('where it breaks', () => {
  it('the same blow breaks the card the same way every time; another seed another way', () => {
    expect(breakCard([HIT], W, H, k, 5, 4)).toEqual(breakCard([HIT], W, H, k, 5, 4));
    expect(breakCard([HIT], W, H, k, 6, 4)).not.toEqual(breakCard([HIT], W, H, k, 5, 4));
  });
  it('the cracks start at the click and end at the edge of the card or in another crack; only a hair crack dies out', () => {
    for (const seed of SEEDS)
      for (const pieces of [2, 4, 8]) {
        const m = breakCard([HIT], W, H, k, seed, pieces), whole = m.cracks.filter((c) => !c.hair);
        expect(whole.length, `seed ${seed}`).toBeGreaterThanOrEqual(Math.min(pieces, 4) - 1);
        expect(toLine(HIT, m.cracks[0].line)).toBeLessThan(0.2);
        for (const [n, c] of whole.entries()) for (const end of [c.line[0], c.line[c.line.length - 1]]) expect(off(end) < 0.5 || whole.some((q, j) => j !== n && toLine(end, q.line) < 0.2), `seed ${seed}, crack ${n}`).toBe(true);
      }
  });
  it('more pieces is the same break with more cracks', () => {
    for (const seed of SEEDS) {
      const [few, many] = [3, 6].map((n) => breakCard([HIT], W, H, k, seed, n).cracks.filter((c) => !c.hair));
      expect(many.slice(0, few.length)).toEqual(few);
      expect(many.length).toBeGreaterThan(few.length);
    }
  });
  it('a drawn line is where the main crack runs, and it runs on to the edge of the card', () => {
    for (const line of [[[W * 0.1, H * 0.7], [W * 0.5, H * 0.55], [W * 0.9, H * 0.6]], [[W * 0.4, H * 0.7], [W * 0.6, H * 0.5]]] as Vec2[][]) {
      const main = breakCard(line, W, H, k, 9, 4).cracks[0].line;
      for (const p of line) expect(toLine(p, main)).toBeLessThan(2.5);
      for (const end of [main[0], main[main.length - 1]]) expect(off(end)).toBeLessThan(0.5);
    }
  });
});

describe('the gold', () => {
  /** How much of the cracks it covers, how much brown there is, how high it stands (mm). */
  const look = (skill: number) => {
    const l = mended(skill), spec = craftSpec(project, l, 1), s = buildSprite(spec, k);
    const at = (x: number, y: number) => {
      const X = Math.floor(x - s.x0), Y = Math.floor(y - s.y0);
      return X >= 0 && Y >= 0 && X < s.w && Y < s.h && gold(s, Y * s.w + X);
    };
    let on = 0, all = 0, brown = 0, body = 0;
    for (const c of l.mend!.cracks) if (!c.hair) for (const p of c.line) if (off([p[0] + l.transform.x, p[1] + l.transform.y]) > 1) all++, (on += +at(p[0], p[1]));
    for (let y = 0; y < s.h; y += 5) for (let x = 0; x < s.w; x += 5) {
      const i = y * s.w + x;
      if (s.alb[4 * i + 3] < 128) continue;
      body++;
      if (s.alb[4 * i] < 150 && s.alb[4 * i] > 1.8 * s.alb[4 * i + 1]) brown++;
    }
    return { covered: on / all, brown: brown / body, top: s.geo.reduce((m, v, i) => (i % 4 ? m : Math.max(m, v)), 0) };
  };
  const [kid, weekend, god] = [look(0), look(0.5), look(1)];
  it('a master’s covers every crack; a small child leaves some bare', () => {
    expect(god.covered).toBeGreaterThan(0.995);
    expect(weekend.covered).toBeGreaterThan(0.9);
    expect(kid.covered).toBeLessThan(0.85);
  });
  it('is low at every level, and never brown', () => {
    for (const q of [kid, weekend, god]) {
      expect(q.top).toBeLessThan(0.35);
      expect(q.brown).toBeLessThan(0.02);
    }
    expect(god.brown).toBe(0);
  });
  it('swells a little in the middle, runs out to nothing at its sides, and throws no shadow', () => {
    const s = buildSprite(craftSpec(project, mended(1), 1), k);
    let side = 0, sides = 0, middle = 0;
    for (let i = 0; i < s.w * s.h; i++) {
      if (s.alb[4 * i + 3] < 20) continue;
      expect(s.ext[4 * i + 2]).toBe(0);
      const x = i % s.w;
      if (x > 0 && x < s.w - 1 && gold(s, i) && (s.alb[4 * (i - 1) + 3] < 20 || s.alb[4 * (i + 1) + 3] < 20)) (side += s.geo[4 * i]), sides++;
      middle = Math.max(middle, s.geo[4 * i]);
    }
    expect(side / sides).toBeLessThan(0.012);
    expect(middle).toBeGreaterThan(0.04);
    expect(middle).toBeLessThan(0.14);
  });
  it('is cut off at the edge of the card', () => {
    const l = mended(1), s = buildSprite(craftSpec(project, l, 1), k);
    expect(s.x0 + l.transform.x).toBeGreaterThan(-4);
    expect(s.x0 + s.w + l.transform.x).toBeLessThan(W + 4);
    expect(s.y0 + s.h + l.transform.y).toBeLessThan(H + 4);
  });
  it('is built fine enough to be smooth, and never larger than its limit', () => {
    expect(k * mendFactor(W, H, k)).toBeGreaterThan(10);
    for (const f of [0.3, 1, 4]) {
      const n = mendFactor(W * f, H * f, k * f);
      if (n > 0.5) expect(W * H * f * f * n * n).toBeLessThan(3.7e6);
    }
  });
  it('every crack of it can be picked, and lies in its box', () => {
    const l = mended(1), box = craftLocalBox(project, l, k);
    for (const c of l.mend!.cracks) {
      const p = c.line[c.line.length >> 1];
      expect(hitCraft(project, l, k, p[0], p[1])).toBe(true);
      expect(p[0] > box.x0 && p[0] < box.x1 && p[1] > box.y0 && p[1] < box.y1).toBe(true);
    }
  });
});

describe('in the file', () => {
  const back = (l: CraftLayer) => unpackProject(packProject({ ...project, layers: [l] }, [])).project.layers[0] as CraftLayer;
  it('the break comes back as it was', () => {
    const l = mended(0.5);
    expect(back(l).mend).toEqual(l.mend);
  });
  it('a damaged one leaves the main crack, and nothing else is ever given one', () => {
    const l = mended(0.5);
    expect(back({ ...l, mend: { v: 2, cracks: 'x' } as unknown as CraftLayer['mend'] }).mend).toBeUndefined();
    expect(back({ ...l, mend: { v: 2, cracks: 'x' } as unknown as CraftLayer['mend'] }).path).toEqual(l.path);
    expect(back({ ...createCraftLayer('button', 5, 5), mend: l.mend }).mend).toBeUndefined();
  });
  it('a card mended before has no such break after opening, and its gold is the one it had, to the last bit', () => {
    const old = createCraftLayer('gold', W / 2, H / 2, { seed: 77, path: tearThrough(W, H, k, [W / 2, H / 2], 77).map(([x, y]) => [x - W / 2, y - H / 2] as Vec2) });
    const read = back(old);
    expect(read.mend).toBeUndefined();
    const spec = craftSpec(project, read, 1), s = buildSprite(spec, 4);
    expect(s).toEqual(goldSprite(spec, 4));
    expect(hashSeed(Array.from(s.alb).join(), Array.from(s.nrm).join(), Array.from(s.geo, (v) => v.toFixed(4)).join())).toMatchInlineSnapshot(`1223579974`);
  });
});
