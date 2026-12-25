import { describe, expect, it } from 'vitest';
import { SKILL_LADDER } from '../../model/skill';
import { mirrorPokes, normalizePokes, pokeIn, type Poke, type PokeTool } from '../../model/pokes';
import { hasSelfIntersections, signedArea } from '../../geometry/polygon';
import { holeRing, holeShape } from '../shape';
import { holeStamp } from '../stamp';

const LEVEL_SKILLS = SKILL_LADDER.map((s) => s.value);
const grain = { angle: 0.3, strength: 0.6 };
const hole = (t: PokeTool, s: number, n: number, d = 2.2): Poke => ({ x: 0, y: 0, d, t, s, n });
const seeds = Array.from({ length: 60 }, (_, i) => 1000 + 7919 * i);

/** How far the outline is from a circle of the tool's size, as a share of its radius: the mean over many holes. */
function raggedness(t: PokeTool, s: number): number {
  let sum = 0;
  for (const n of seeds) {
    const h = holeShape(hole(t, s, n), grain);
    sum += h.ring.reduce((v, [x, y]) => v + Math.abs(Math.hypot(x, y) / 1.1 - 1), 0) / h.ring.length;
  }
  return sum / seeds.length;
}

describe('the outline of a poked hole', () => {
  it('is exact at God-like, for every tool', () => {
    for (const t of ['pin', 'awl', 'pencil', 'punch'] as const) {
      for (const n of seeds.slice(0, 10)) {
        const h = holeShape(hole(t, 1, n), grain);
        for (const [x, y] of h.ring) expect(Math.hypot(x, y)).toBeCloseTo(1.1, 9);
        expect(h.tears).toHaveLength(0);
        expect(h.flap).toBeNull();
      }
    }
  });

  it('gets cleaner with every level', () => {
    for (const t of ['awl', 'punch'] as const) {
      const r = LEVEL_SKILLS.map((s) => raggedness(t, s));
      for (let i = 1; i < r.length; i++) expect(r[i], `${t} level ${i}: ${r.join(' ')}`).toBeLessThan(r[i - 1]);
    }
    expect(raggedness('awl', LEVEL_SKILLS[0])).toBeGreaterThan(0.2);
    expect(raggedness('awl', LEVEL_SKILLS[3])).toBeLessThan(0.08);
    // (a punch is cleaner than an awl in the same hand)
    expect(raggedness('punch', LEVEL_SKILLS[0])).toBeLessThan(0.6 * raggedness('awl', LEVEL_SKILLS[0]));
  });

  it('is one simple line, turning one way, at every skill and size', () => {
    for (const t of ['pin', 'awl', 'pencil', 'punch'] as const)
      for (const s of [0, 0.25, 0.5, 0.75, 1])
        for (const n of seeds.slice(0, 12)) {
          const r = holeShape(hole(t, s, n, t === 'pin' ? 0.6 : 6), grain).ring;
          expect(signedArea(r)).toBeGreaterThan(0);
          expect(hasSelfIntersections(r)).toBe(false);
        }
  });

  it('tears along the fibres more than across them', () => {
    let along = 0, across = 0;
    for (const n of seeds) for (const t of holeShape(hole('awl', 0.2, n), { angle: 0.3, strength: 1 }).tears) (Math.abs(Math.cos(t.a - 0.3)) > 0.71 ? (along += t.len) : (across += t.len));
    expect(along).toBeGreaterThan(1.5 * across);
  });

  // Cards are saved with version 1 holes: these numbers never change. A better hole is a version 2.
  it('version 1 is drawn as it always was', () => {
    const print = (t: PokeTool, s: number, n: number): string => {
      const h = holeShape(hole(t, s, n), grain);
      let sum = 0;
      for (const [i, [x, y]] of h.ring.entries()) sum += (i + 1) * (x + 2 * y);
      return `${h.ring.length} ${h.far.toFixed(4)} ${signedArea(h.ring).toFixed(4)} ${sum.toFixed(3)}`;
    };
    expect([print('pin', 0.1, 12345), print('awl', 0.3, 77), print('pencil', 0.5, 9), print('punch', 0.1, 4242), print('awl', 0.8, 31), print('punch', 0, 11)]).toMatchInlineSnapshot(`
      [
        "126 3.1143 6.4242 -8620.540",
        "118 1.8367 5.5896 -5151.604",
        "108 1.7696 4.6923 -5544.080",
        "89 1.1508 2.4262 -3411.423",
        "102 1.2499 4.1833 -3119.348",
        "89 1.1674 2.6348 -3251.549",
      ]
    `);
  });
});

describe('holes in a sheet', () => {
  it('lie where they were made, however the sheet lay', () => {
    // a piece turned by 0.7, half as large and flipped, lying at (300, 200)
    const c = Math.cos(0.7), s = Math.sin(0.7);
    const toCard = (x: number, y: number): [number, number] => [300 + 0.5 * (-c * x - s * y), 200 + 0.5 * (-s * x + c * y)];
    const det = (-0.5 * c) * (0.5 * c) - (-0.5 * s) * (-0.5 * s);
    const at = (X: number, Y: number): [number, number] => {
      const u = X - 300, v = Y - 200;
      return [(0.5 * c * u + 0.5 * s * v) / det, (0.5 * s * u - 0.5 * c * v) / det];
    };
    const q: Poke = { ...hole('awl', 0.2, 5), x: 310, y: 190 };
    const inPiece = pokeIn(q, at);
    const a = holeRing(q, holeShape(q, { angle: 0, strength: 0 }), 10);
    const b = holeRing(inPiece, holeShape(q, { angle: 0, strength: 0 }), 10).map(([x, y]) => toCard(x, y));
    for (const [i, [x, y]] of a.entries()) {
      expect(b[i][0]).toBeCloseTo(x, 1);
      expect(b[i][1]).toBeCloseTo(y, 1);
    }
  });

  it('come out mirrored on the other face, and back again', () => {
    const q: Poke = { ...hole('pin', 0.4, 8), x: 30, y: 40 };
    const [m] = mirrorPokes([q], 200, 'x');
    expect(m).toMatchObject({ x: 170, y: 40, b: 1, m: [-1, -0, 0, 1] });
    expect(mirrorPokes([m], 200, 'x')[0]).toEqual({ ...q, m: [1, 0, 0, 1] });
  });

  it('are read from a file only when they are whole', () => {
    const good = hole('awl', 0.4, 3);
    expect(normalizePokes({ v: 1, list: [good, { ...good, x: 'a' }, { ...good, t: 'drill' }, { ...good, d: 0 }, { ...good, m: [1, 2] }, null] })).toEqual({ v: 1, list: [good] });
    expect(normalizePokes({ v: 1, list: [] })).toBeUndefined();
    expect(normalizePokes({ v: 9, list: [good] })).toBeUndefined();
    expect(normalizePokes(undefined)).toBeUndefined();
  });
});

describe('the rim of a poked hole', () => {
  const paper = { thickMm: 0.2 };
  const at = (q: Poke) => {
    const h = holeShape(q, grain);
    return holeStamp(q, h, paper, 120, 120, 60, 60, [12, 0, 0, 12]);
  };
  it('is open in the middle and untouched paper at its border', () => {
    for (const t of ['awl', 'punch'] as const) {
      const s = at(hole(t, 0.1, 77));
      expect(s.open[60 * 120 + 60]).toBe(1);
      for (let i = 0; i < 120; i++) {
        expect(s.open[i]).toBe(0);
        expect(s.core[i]).toBe(0);
        expect(Math.abs(s.lit[i] - 1)).toBeLessThan(0.02);
      }
    }
  });
  it('bends the paper more under a point than under a punch', () => {
    const spread = (q: Poke): number => {
      const s = at(q);
      let v = 0;
      for (let k = 0; k < s.lit.length; k++) if (s.open[k] === 0) v += Math.abs(s.lit[k] - 1);
      return v;
    };
    expect(spread(hole('awl', 1, 5))).toBeGreaterThan(4 * spread(hole('punch', 1, 5)));
  });
});
