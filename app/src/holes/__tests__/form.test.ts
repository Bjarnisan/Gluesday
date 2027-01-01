/** Holes of version 2: the paper itself, bent and torn. New holes have the mark, saved ones keep the look they had. */
import { describe, expect, it } from 'vitest';
import { normalizePokes, type Poke, type PokeTool } from '../../model/pokes';
import { SKILL_LADDER } from '../../model/skill';
import { COARSE, holeForm, liftMm, type FormPaper, type HoleForm } from '../form';
import { outlineOf } from '../lightForm';
import { makeHoles } from '../make';
import { holeShape } from '../shape';
import { shapeIn } from '../sheetOf';

const GRAIN = { angle: 0.3, strength: 0.5 }, TOOLS: [PokeTool, number][] = [['pin', 0.9], ['awl', 2.2], ['pencil', 4.5], ['punch', 6]];
const poke = (t: PokeTool, d: number, s: number, n: number): Poke => ({ x: 0, y: 0, d, t, s, n, f: 2 });
const paper = (q: Poke, thickMm = 0.3): FormPaper => ({ thickMm, roomMm: thickMm + liftMm(q, thickMm), grain: GRAIN, fibreMm: 0.8, fuzz: 1 });
const form = (q: Poke, thick = 0.3): HoleForm => holeForm(q, paper(q, thick), COARSE);
const SEEDS = Array.from({ length: 24 }, (_, i) => (i + 1) * 48271);
/** How far an outline is from a circle: the spread of its distance from its own middle, as a share. */
function oval(ring: readonly (readonly [number, number])[]): number {
  const cx = ring.reduce((v, p) => v + p[0], 0) / ring.length, cy = ring.reduce((v, p) => v + p[1], 0) / ring.length, r = ring.map(([x, y]) => Math.hypot(x - cx, y - cy)), m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((v, q) => v + (q - m) ** 2, 0) / r.length) / m;
}

describe('the form of a hole', () => {
  it('is the same every time, and no two are alike', () => {
    for (const [t, d] of TOOLS) {
      const [a, b, c] = [form(poke(t, d, 0.5, 11)), form(poke(t, d, 0.5, 11)), form(poke(t, d, 0.5, 12))];
      expect(a.front.pos).toEqual(b.front.pos);
      expect(a.front.pos).not.toEqual(c.front.pos);
    }
  });

  it('is made of numbers, stays over what the sheet lies on, and meets the flat sheet at its rim', () => {
    for (const [t, d] of TOOLS) for (const { value } of SKILL_LADDER) for (const n of SEEDS.slice(0, 8)) {
      const q = poke(t, d, value, n), p = paper(q), f = holeForm(q, p, COARSE);
      for (const net of [f.front, f.back, f.side]) {
        for (const v of net.pos) if (!Number.isFinite(v)) throw new Error(`${t} ${value} ${n}: not a number`);
        const floor = -Math.max(p.roomMm, 1.35 * p.thickMm + 0.05) - 1e-3;
        for (let i = 2; i < net.pos.length; i += 3) if (!(net.pos[i] > floor)) expect(net.pos[i], `${t} ${value} ${n}`).toBeGreaterThan(floor);
      }
      for (let i = 0; i < f.front.cols; i++) expect(Math.abs(f.front.pos[3 * i + 2])).toBeLessThan(0.01);
    }
  });

  it('every hole is open, about as wide as its tool', () => {
    for (const [t, d] of TOOLS) for (const n of SEEDS) {
      const ring = outlineOf(form(poke(t, d, 1, n)));
      let area = 0;
      ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; area += (x * v - u * y) / 2; });
      const wide = 2 * Math.sqrt(Math.abs(area) / Math.PI);
      expect(wide / d, `${t} ${n}`).toBeGreaterThan(0.6);
      expect(wide / d, `${t} ${n}`).toBeLessThan(1.35);
    }
  });

  it('a surer hand makes rounder holes, and even the best is no circle where a point went through', () => {
    for (const [t, d] of TOOLS.slice(1, 3)) {
      const of = (s: number): number => SEEDS.reduce((v, n) => v + oval(outlineOf(form(poke(t, d, s, n)))), 0) / SEEDS.length;
      const [day, week, god] = [of(0), of(0.5), of(1)];
      expect(day).toBeGreaterThan(week);
      expect(week).toBeGreaterThan(god);
      expect(god).toBeGreaterThan(0.01);
    }
  });

  it('God-like: no dot hangs and nothing was pulled off, but there are fibres and the side is as high as the sheet', () => {
    for (const n of SEEDS) {
      const f = form(poke('punch', 6, 1, n)), last = 3 * (f.side.rows - 1) * f.side.cols;
      expect(f.dot).toBeNull();
      expect(oval(outlineOf(f))).toBeLessThan(0.012);
      expect(f.fibres.length).toBeGreaterThan(0);
      expect(f.side.pos[2] - f.side.pos[last + 2]).toBeGreaterThan(0.24);
    }
  });

  it("a child's thin pin leaves a dent with a small crescent on one side; a surer hand and every other tool do not", () => {
    // (the opening is far smaller than the pin, and its middle lies beside that of the push)
    const of = (q: Poke): [number, number] => { const ring = outlineOf(form(q)); let area = 0; ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; area += (x * v - u * y) / 2; }); return [(2 * Math.sqrt(Math.abs(area) / Math.PI)) / q.d, Math.hypot(ring.reduce((v, p) => v + p[0], 0), ring.reduce((v, p) => v + p[1], 0)) / ring.length / q.d]; };
    // (each width and level is worked out once: it is asked for more than once below)
    const known = new Map<string, number[]>();
    const mean = (d: number, s: number): number[] => {
      const key = `${d} ${s}`, had = known.get(key);
      if (had) return had;
      const all = SEEDS.map((n) => of(poke('pin', d, s, n))), m = [0, 1].map((k) => all.reduce((v, q) => v + q[k], 0) / SEEDS.length);
      known.set(key, m);
      return m;
    };
    for (const s of [0, 0.25]) {
      expect(mean(0.9, s)[0]).toBeLessThan(0.75 * mean(0.9, 0.5)[0]);
      expect(mean(0.9, s)[1]).toBeGreaterThan(1.5 * mean(0.9, 0.5)[1]);
      expect(mean(1.6, s)[0]).toBeGreaterThan(mean(0.9, s)[0]);
      expect(-Math.min(...form(poke('pin', 0.9, s, 5)).front.pos.filter((_, i) => i % 3 === 2))).toBeGreaterThan(0.1);
    }
  });

  it('sheets that one push went through tear each in their own way', () => {
    const q = poke('awl', 2.2, 0.5, 5);
    expect(form(q).front.pos).not.toEqual(form({ ...q, o: 1 }).front.pos);
  });
});

// Cards are saved with these holes: the numbers do not change any more once a release has them. A better hole is a version 3.
it('version 2 is drawn as it was when it was made', () => {
  const print = (t: PokeTool, d: number, s: number, n: number): string => {
    const f = form(poke(t, d, s, n)), ring = outlineOf(f);
    let line = 0, deep = 0;
    ring.forEach(([x, y], i) => (line += (i + 1) * (x + 2 * y)));
    for (let i = 2; i < f.front.pos.length; i += 3) deep += f.front.pos[i];
    return `${ring.length} ${line.toFixed(1)} ${deep.toFixed(1)} ${f.fibres.length} ${f.dot ? 'dot' : '-'}`;
  };
  expect([print('pin', 0.9, 0.1, 12345), print('awl', 2.2, 0.3, 77), print('pencil', 4.5, 0.5, 9), print('punch', 6, 0.1, 4242), print('awl', 2.2, 0.8, 31), print('punch', 6, 1, 11)]).toMatchInlineSnapshot(`
    [
      "152 -4300.5 -256.9 30 -",
      "348 -24097.5 -361.4 286 -",
      "354 -32722.4 -527.4 312 -",
      "446 115817.5 -9.9 17 dot",
      "338 -28337.0 -263.7 246 -",
      "488 -84125.5 -6.3 12 -",
    ]
  `);
});

describe('the mark', () => {
  it('new holes have it, and it is kept when a card is read', () => {
    const [q] = makeHoles([[100, 100]], { tool: 'awl', mm: 2, gapMm: 2, skill: 1, seed: 3, dpi: 300 });
    expect(q.f).toBe(2);
    expect(normalizePokes({ v: 1, list: [{ ...q, o: 1 }] })?.list[0]).toMatchObject({ f: 2, o: 1 });
  });

  it('a hole without it is drawn as it always was', () => {
    for (const [t, d] of TOOLS) {
      const { f: _f, ...old } = poke(t, d, 0.25, 99);
      expect(normalizePokes({ v: 1, list: [old] })?.list[0]).not.toHaveProperty('f');
      expect(shapeIn(old, GRAIN)).toEqual(holeShape(old, GRAIN));
    }
  });
});
