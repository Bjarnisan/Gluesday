/**
 * Long, skill-dependent hot-glue strings (GLU-123): deterministic, monotone in skill, exactly none at God-like and at mess 0,
 * 20-150 mm for a weak hand, reaching past the piece rect in the map, and stable through a project file round trip (nothing is
 * stored: the strings are a function of the piece seed, glue mess and look.cut.skill, which the zip already round-trips).
 */
import { describe, expect, it } from 'vitest';
import type { BuiltPiece } from '../../build/types';
import { buildStringMap, hotStringPaths, pathLengthMm, stringHand, STRING_LEN_MAX_MM } from '../hotStringMap';
import { hotDecodeD } from '../hotGlueCodec';

const PPM = 300 / 25.4;
const LADDER = [0, 0.25, 0.5, 0.75, 1];

const square = (cx: number, cy: number, half: number): [number, number][] => [[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half]]
  .flatMap(([x, y], i, a) => {
    const [x2, y2] = a[(i + 1) % 4];
    return [[x, y], [(x + x2) / 2, (y + y2) / 2]] as [number, number][];
  });

const RINGS = [square(30, 30, 17)];
const AREA = 34 * 34;
const paths = (seed: number, skill: number, mess = 1) => hotStringPaths({ seed, skill, mess, rings: RINGS, areaMm2: AREA });

function stat(skill: number, mess = 1, n = 60) {
  let count = 0, len = 0, longest = 0, nStr = 0;
  for (let seed = 1; seed <= n; seed++) {
    const p = paths(seed, skill, mess);
    count += p.length;
    for (const s of p) {
      const l = pathLengthMm(s.pts);
      len += l;
      nStr++;
      longest = Math.max(longest, l);
    }
  }
  return { perPiece: count / n, meanLen: nStr ? len / nStr : 0, longest };
}

describe('hot glue string hand (skill table)', () => {
  it('count and lengths are monotone in the ladder: worse hands leave more and longer strings', () => {
    const hands = LADDER.map(stringHand);
    for (let i = 1; i < hands.length; i++) {
      expect(hands[i].count).toBeLessThanOrEqual(hands[i - 1].count);
      expect(hands[i].lenHi).toBeLessThanOrEqual(hands[i - 1].lenHi);
      expect(hands[i].lenLo).toBeLessThanOrEqual(hands[i - 1].lenLo);
      expect(hands[i].curl).toBeLessThanOrEqual(hands[i - 1].curl);
    }
    let prev = Infinity;
    for (let s = 0; s <= 1.0001; s += 0.05) {
      const c = stringHand(s).count;
      expect(c).toBeLessThanOrEqual(prev + 1e-9);
      prev = c;
    }
  });

  it('God-like gets exactly none, Master few and short, Daycare many and long', () => {
    expect(stringHand(1).count).toBe(0);
    expect(stringHand(1).none).toBe(true);
    for (let seed = 1; seed <= 40; seed++) expect(paths(seed, 1)).toHaveLength(0);
    const daycare = stat(0), kinder = stat(0.25), weekend = stat(0.5), master = stat(0.75);
    expect(daycare.perPiece).toBeGreaterThan(kinder.perPiece);
    expect(kinder.perPiece).toBeGreaterThan(weekend.perPiece);
    expect(weekend.perPiece).toBeGreaterThan(master.perPiece);
    expect(daycare.meanLen).toBeGreaterThan(kinder.meanLen);
    expect(kinder.meanLen).toBeGreaterThan(weekend.meanLen);
    expect(weekend.meanLen).toBeGreaterThan(master.meanLen);
    expect(master.perPiece).toBeLessThan(1.5);
    expect(master.longest).toBeLessThan(10); // strings shortened 21 Dec (look check: 20-150 mm read over-long)
    expect(daycare.perPiece).toBeGreaterThan(4);
    expect(daycare.meanLen).toBeGreaterThan(7); // typical 6-10 mm at Daycare
  });

  it('strings are 4-40 mm for a weak hand (never above STRING_LEN_MAX_MM, typically 6-10 mm) and thin', () => {
    const s = stat(0, 1, 80);
    expect(s.longest).toBeGreaterThan(14);
    expect(s.meanLen).toBeLessThan(12);
    expect(s.longest).toBeLessThanOrEqual(STRING_LEN_MAX_MM + 1);
    for (let seed = 1; seed <= 40; seed++) for (const p of paths(seed, 0)) {
      expect(pathLengthMm(p.pts)).toBeGreaterThanOrEqual(3);
      expect(p.widthMm).toBeGreaterThanOrEqual(0.04);
      expect(p.widthMm).toBeLessThanOrEqual(0.1);
    }
  });

  it('none at mess 0; more mess gives more strings', () => {
    for (let seed = 1; seed <= 20; seed++) expect(paths(seed, 0, 0)).toHaveLength(0);
    expect(stat(0.5, 1).perPiece).toBeGreaterThan(stat(0.5, 0.2).perPiece);
  });

  it('is deterministic by seed, and another seed differs', () => {
    const a = JSON.stringify(paths(7, 0.25)), b = JSON.stringify(paths(7, 0.25)), c = JSON.stringify(paths(8, 0.25));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('starts at the piece edge', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const p = paths(seed, 0.25);
      if (!p.length) continue;
      const [x, y] = p[0].pts[0];
      const dEdge = Math.min(Math.abs(Math.abs(x - 30) - 17), Math.abs(Math.abs(y - 30) - 17));
      expect(dEdge).toBeLessThan(1.1);
    }
  });
});

function piece(seed: number, skill: number, mess = 1): BuiltPiece {
  const ring = RINGS[0].map(([x, y]) => [x * PPM, y * PPM] as [number, number]);
  return {
    x: 0, y: 0, width: Math.ceil(60 * PPM), height: Math.ceil(60 * PPM), rings: [ring], seed,
    look: { cut: { skill }, glue: { type: 'hot-glue', amount: 0.6, mess, lift: 0.2 } },
  } as unknown as BuiltPiece;
}

describe('hot glue string map', () => {
  it('reaches outside the piece outline, with the string distance code in A and nothing else', () => {
    let beyond = 0, made = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = buildStringMap(piece(seed, 0), PPM);
      if (!m) continue;
      made++;
      // the map is larger than the 60 mm piece rect, and reaches outside it (negative origin or past the far side)
      if (m.x0 < 10 * PPM || m.y0 < 10 * PPM || m.x0 + m.w * m.cell > 50 * PPM || m.y0 + m.h * m.cell > 50 * PPM) beyond++;
      let any = 0, other = 0;
      for (let k = 0; k < m.w * m.h; k++) {
        other += m.data[k * 4] + m.data[k * 4 + 1] + m.data[k * 4 + 2];
        if (m.data[k * 4 + 3] > 100) any++;
      }
      expect(other).toBe(0);
      expect(any).toBeGreaterThan(50);
      expect(hotDecodeD(0)).toBeLessThan(0); // G = 0 reads as "outside the glue outline"
    }
    expect(made).toBeGreaterThan(15);
    expect(beyond).toBeGreaterThan(5);
  });

  it('is deterministic, none at God-like and at mess 0, and not for other glues', () => {
    const a = buildStringMap(piece(3, 0.25), PPM)!, b = buildStringMap(piece(3, 0.25), PPM)!;
    expect(a.data.every((v, i) => v === b.data[i])).toBe(true);
    expect([a.x0, a.y0, a.w, a.h]).toEqual([b.x0, b.y0, b.w, b.h]);
    for (let seed = 1; seed <= 20; seed++) {
      expect(buildStringMap(piece(seed, 1), PPM)).toBeNull();
      expect(buildStringMap(piece(seed, 0, 0), PPM)).toBeNull();
    }
    const other = piece(3, 0);
    (other.look.glue as { type: string }).type = 'pva';
    expect(buildStringMap(other, PPM)).toBeNull();
  });

  it('survives a project file round trip: the piece look (cut skill, glue mess) is all it reads', () => {
    const p = piece(11, 0.25, 0.8);
    const copy = JSON.parse(JSON.stringify({ cut: p.look.cut, glue: p.look.glue })) as BuiltPiece['look'];
    const q = { ...p, look: { ...p.look, ...copy } } as BuiltPiece;
    const a = buildStringMap(p, PPM), b = buildStringMap(q, PPM);
    expect(a).not.toBeNull();
    expect(b!.data.every((v, i) => v === a!.data[i])).toBe(true);
  });
});

