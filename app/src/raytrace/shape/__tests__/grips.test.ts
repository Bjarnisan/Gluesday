/** What small hands leave in paper that they held and turned (raytrace/shape/grips.ts): kinks with flat paper between them, not one even wave. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crispOf, gripsOf, gripsOn } from '../grips';
import { nicked } from '../../../three/scene3d/nicks';
import { CREASE_WGSL } from '../../matter/crease';
import { paler } from '../creases';
import { creasesOf, cutKinks, kinkHeight, paleAt, type Kink } from '../kinks';
import { hashSeed } from '../../../util/random';
import { LIFE } from '../life';
import { engine } from '../../../engine/Engine';
import { pointInRings, type Ring } from '../../../geometry/polygon';
import { createProject, createShapeLayer, DEFAULT_LIGHTING, NEW_PIECE_MARKS } from '../../../model/factory';
import type { Layer, Project, Vec2 } from '../../../model/types';
import { normalizeProject } from '../../../project/zip';
import { SceneBuilder, type Scene3D } from '../../../three/scene3d';

const strip = (w: number, h: number): Ring => [[0, 0], [w, 0], [w, -h], [0, -h]];
const star: Ring = Array.from({ length: 10 }, (_, i): Vec2 => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 10 : 22; return [22 + r * Math.cos(a), -22 + r * Math.sin(a)]; });
const PAPER = 0.22;
/** At a tip or a corner (a line across a piece is strongest elsewhere than right in its middle); and of those one that stays up at its end. */
const atTip = (k: Kink): boolean => k.peak === 0.5, staysUp = (k: Kink): boolean => (k.stays ?? 0) > 0;
/** Of `n` pieces: all their kinks, the short creases beside a fold and all. */
const every = (rings: Ring[], skill: number, n = 60, thicknessMm = PAPER) => Array.from({ length: n }, (_, k) => gripsOf({ seed: 900 + 31 * k, rings, thicknessMm, skill }));
/** ... and only the folds themselves. */
const many = (...a: Parameters<typeof every>) => every(...a).map((q) => q.filter((k) => !k.beside));
const count = (q: ReturnType<typeof many>): number => q.reduce((s, k) => s + k.length, 0) / q.length;

describe('the kinks of a piece', () => {
  it('fewer from a surer hand, none from a perfect one', () => {
    for (const rings of [[strip(60, 11)], [star]]) {
      const by = [0, 0.25, 0.5, 0.75, 1].map((s) => count(many(rings, s, 3000)));
      for (let i = 1; i < 4; i++) expect(by[i]).toBeLessThan(by[i - 1]);
      expect(by[1]).toBeGreaterThan(0.12);
      expect(by[2]).toBeGreaterThan(0);
      expect(by[3]).toBe(0);
      expect(by[4]).toBe(0);
    }
    expect(crispOf(1)).toBe(0);
    expect(crispOf(0.25)).toBeGreaterThan(0.7);
  });

  /** Of each line that eases, on a strip and a star: heights across it where it is strongest, a tenth of a mm apart; 0 is the line itself. */
  const across = (skill: number, n = 400): { k: Kink; at: (d: number) => number }[] => [[strip(60, 11)], [star]].flatMap((rings) => many(rings, skill, n).flat().filter((k) => !atTip(k)).map((k) => {
    const z = kinkHeight([k]), i = Math.min(k.at.length - 2, Math.max(1, Math.round(k.peak * (k.at.length - 1)))), [a, m, b] = [k.at[0], k.at[i], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { k, at: (d: number): number => z(m[0] - ((b[1] - a[1]) / l) * d, m[1] + ((b[0] - a[0]) / l) * d) };
  }));

  it('a line is ONE line: the sheet turns sharply there and nowhere else beside it, so its tone is a peak and never a box', () => {
    const all = across(0.25);
    expect(all.length).toBeGreaterThan(30);
    for (const { k, at } of all) {
      // (how much the slope changes within 1.2 mm)
      const turn = (d: number): number => Math.abs(at(d + 0.6) - 2 * at(d) + at(d - 0.6)) / 0.6, here = turn(0), far = Math.max(k.left, k.right) + 3;
      expect(here).toBeGreaterThan(0.06);
      for (let d = 1.5; d < far; d += 0.25) for (const side of [d, -d]) expect(turn(side), `${side.toFixed(2)} mm beside a line with reaches ${k.left.toFixed(1)} and ${k.right.toFixed(1)}`).toBeLessThan(0.3 * here);
    }
  });

  /** Of every fold of some pieces: how steep the sheet is so many mm beside it, going away from it to the left (+) or to the right (-), where it is strongest. */
  const beside = (rings: Ring[], skill: number, n: number): { k: Kink; slope: (mm: number) => number }[] => many(rings, skill, n).flat().map((k) => {
    const z = kinkHeight([k]), i = Math.min(k.at.length - 2, Math.max(1, Math.round(k.peak * (k.at.length - 1)))), [a, m, b] = [k.at[0], k.at[i], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, at = (d: number): number => z(m[0] + nx * d, m[1] + ny * d);
    return { k, slope: (mm) => (at(mm + 0.1) - at(mm - 0.1)) / 0.2 };
  });
  /** How much lighter or darker than flat paper a slope is made by the usual lamp, where the line lies square across its light. */
  const tone = (slope: number): number => { const E = (DEFAULT_LIGHTING.elevationDeg * Math.PI) / 180; return ((1 - DEFAULT_LIGHTING.ambient) * Math.abs(slope)) / Math.tan(E); };

  it('light and shade are strongest at the fold, one side lighter and the other as much darker, and fade: 1 mm beside it 8 to 15 %, half of that at 5, under 3 % at 10', () => {
    const middle: number[] = [];
    for (const [skill, low, high] of [[0.25, 0.08, 0.15], [0, 0.11, 0.21]]) {
      const all = [[strip(60, 11)], [strip(70, 34)], [star]].flatMap((q) => beside(q, skill, 400)), at1: number[] = [];
      expect(all.length).toBeGreaterThan(200);
      for (const { k, slope } of all) {
        const [l, r] = [slope(1), slope(-1)];
        // (up on the one side is down on the other)
        expect(l * r).toBeLessThan(0);
        expect(Math.max(Math.abs(l), Math.abs(r)) / Math.min(Math.abs(l), Math.abs(r))).toBeLessThan(1.5);
        for (const s of [1, -1]) {
          at1.push(tone(slope(s)));
          expect(tone(slope(5 * s))).toBeLessThan(0.6 * tone(slope(s)));
          expect(tone(slope(10 * s))).toBeLessThan(0.03);
          for (let d = 2; d < 10; d++) expect(tone(slope(d * s))).toBeLessThan(tone(slope(s)));
        }
        expect(Math.max(k.left, k.right)).toBeLessThan(10.01);
        expect(Math.min(k.left, k.right)).toBeGreaterThan(3.4);
      }
      at1.sort((a, b) => a - b);
      expect(at1[Math.floor(0.1 * at1.length)]).toBeGreaterThan(low * 0.85);
      expect(at1[at1.length - 1]).toBeLessThan(high);
      middle.push(at1[at1.length >> 1]);
    }
    expect(middle[0]).toBeGreaterThan(0.08);
    expect(middle[1] / middle[0]).toBeGreaterThan(1.3);
    expect(middle[1] / middle[0]).toBeLessThan(1.5);
  });

  it('a line lies across the usual light, or nobody would see it', () => {
    const A = (DEFAULT_LIGHTING.azimuthDeg * Math.PI) / 180;
    for (const rings of [[strip(60, 11)], [star]]) for (const k of many(rings, 0, 400).flat()) { const [a, b] = [k.at[0], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); expect(Math.abs((b[0] - a[0]) * Math.sin(A) - (b[1] - a[1]) * Math.cos(A)) / l).toBeGreaterThan(0.8); }
  });

  it('on a strip it begins at an edge, slants, and comes out at the other edge: none ends in the middle of the sheet', () => {
    let long = 0, slant = 0;
    for (const k of many([strip(60, 11)], 0.25, 1500).flat()) if (!atTip(k)) {
      const [a, b] = [k.at[0], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      long++;
      expect(pointInRings(a[0], a[1], [strip(60, 11)])).toBe(false);
      expect(pointInRings(b[0], b[1], [strip(60, 11)])).toBe(false);
      if (Math.abs(Math.asin((a[0] - b[0]) / l)) > 0.15) slant++;
      const off = k.at.map(([x, y]) => Math.abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / l);
      expect(Math.max(...off)).toBeGreaterThan(0.08);
      expect(Math.max(...off)).toBeLessThan(1.6);
    }
    expect(long).toBeGreaterThan(20);
    expect(slant / long).toBeGreaterThan(0.75);
  });

  it('no fold is ruled: over 30 mm it strays 0.5 to 1.5 mm from the straight way, in straight pieces of 5 to 15 mm with small corners between them', () => {
    let seen = 0, short = 0;
    for (const k of many([strip(70, 34)], 0, 900).flat()) {
      const [a, b] = [k.at[0], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, off = k.at.map(([x, y]) => ux * (y - a[1]) - uy * (x - a[0])), far = Math.max(...off.map(Math.abs));
      if (l < 12) continue;
      if (l > 20) { seen++; expect(far).toBeGreaterThan(0.5 * (l / 30) ** 0.6 * 0.85); } else short++;
      expect(far).toBeLessThan(1.55);
      // where it turns: a corner, and between two of them nothing
      const turns = off.slice(1, -1).map((v, i) => Math.abs(off[i] - 2 * v + off[i + 2]) / (l / (off.length - 1))), corners: number[] = [];
      turns.forEach((v, i) => { if (v > 0.02 && (!corners.length || i - corners[corners.length - 1] > 2)) corners.push(i); });
      expect(corners.length).toBeGreaterThan(0);
      expect(corners.length).toBeLessThan(1 + l / 5);
      expect(turns.filter((v) => v > 0.005).length).toBeLessThan(0.45 * turns.length);
      expect(Math.max(...turns)).toBeLessThan(0.6);
    }
    expect(seen).toBeGreaterThan(20);
    expect(short).toBeGreaterThan(20);
  });

  it('two to five short creases start at the fold, slanting off by 30 to 70 degrees, 4 to 12 mm long, weaker than it, and end inside the piece', () => {
    for (const [rings, least] of [[[strip(70, 34)], 2], [[star], 1]] as const) {
      const counts: number[] = [], longs: number[] = [];
      for (const ks of every([...rings], 0, 400)) ks.forEach((fold, i) => {
        if (fold.beside) return;
        let n = 0;
        for (let j = i + 1; j < ks.length && ks[j].beside; j++) {
          const k = ks[j], [a, b] = [k.at[0], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), at = fold.at.findIndex(([x, y]) => Math.hypot(x - a[0], y - a[1]) < 1e-9), [p, q] = [fold.at[at - 1], fold.at[at + 1]], m = Math.hypot(q[0] - p[0], q[1] - p[1]);
          n++; longs.push(l);
          expect(at).toBeGreaterThan(0);
          const angle = (Math.acos(Math.abs((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1])) / l / m) * 180) / Math.PI;
          expect(angle).toBeGreaterThan(29.9);
          expect(angle).toBeLessThan(70.1);
          expect(l).toBeGreaterThan(3.99);
          expect(l).toBeLessThan(12.01);
          expect(pointInRings(b[0], b[1], [...rings])).toBe(true);
          const steep = (e: Kink): number => e.dips !== undefined ? (2 * e.stays!) / e.left : (2 * e.high) / e.right;
          expect(steep(k)).toBeLessThan(0.75 * steep(fold));
          expect(steep(k)).toBeGreaterThan(0.25 * steep(fold));
          // (a fold has none of it where it starts: no step)
          expect(kinkHeight([k])(a[0], a[1])).toBeLessThan(0.01);
          expect(kinkHeight([k])(b[0], b[1])).toBeLessThan(0.01);
        }
        counts.push(n);
      });
      expect(Math.max(...counts)).toBeLessThan(6);
      expect(counts.filter((n) => n >= least).length / counts.length).toBeGreaterThan(0.9);
      expect(Math.max(...longs) - Math.min(...longs)).toBeGreaterThan(4);
    }
  });

  it('of 200 pieces 25 to 40 % have one at Daycare, about a quarter at Kindergarten, large or small; at Weekend crafter one on a whole card', () => {
    const petal: Ring = Array.from({ length: 9 }, (_, k): Vec2 => { const a = -(k / 9) * 2 * Math.PI; return [14 + 12.5 * Math.cos(a), -9 + 7.5 * Math.sin(a)]; });
    for (const rings of [[strip(62, 9)], [strip(20, 9)], [strip(40, 35)], [star], [petal]]) {
      const share = (skill: number, n = 200): number => many(rings, skill, n).filter((k) => k.length).length / n;
      expect(share(0)).toBeGreaterThan(0.25);
      expect(share(0)).toBeLessThan(0.4);
      expect(Math.abs(share(0.25, 800) - 0.25)).toBeLessThan(0.05);
      expect(16 * share(0.5, 800)).toBeLessThan(1);
    }
  });

  it('most are at a tip or a corner, bent up or down; one that stays up is 1 to 2 mm high at its end at Daycare, a little less at Kindergarten', () => {
    for (const [skill, usual] of [[0, 1], [0.25, 0.7]]) for (const rings of [[strip(60, 11)], [star]]) {
      const all = many(rings, skill, 800).flat(), tips = all.filter(atTip), high = tips.filter(staysUp).map((k) => { const z = kinkHeight([k]); return Math.max(...rings[0].map(([x, y]) => z(x, y))); }).sort((a, b) => a - b);
      expect(tips.length / all.length).toBeGreaterThan(0.7);
      expect(tips.filter((k) => !staysUp(k)).length / all.length).toBeGreaterThan(0.08);
      expect(tips.filter((k) => k.dips !== undefined).length / all.length).toBeGreaterThan(0.25);
      expect(high[high.length >> 1]).toBeGreaterThan(usual);
      expect(high[high.length - 1]).toBeLessThan(2.5);
    }
  });

  it('its line is the colour of the paper, a little paler, in runs: never above 1.4 times the paper beside it, never longer than 8 mm, over a third to a half of it', () => {
    // (linear; the sums of matter/crease.ts tornDye on the outside of the bend, where it is palest)
    const lit = ([r, g, b]: readonly number[]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b, times = (c: readonly number[], torn: number): number => lit(paler(c, 1 + 1.4 * torn)) / lit(c);
    const RED = [0.52, 0.04, 0.03], GREEN = [0.012, 0.085, 0.03], YELLOW = [0.9, 0.55, 0.04];
    let long = 0, pale = 0, most = 0, runs = 0;
    for (const [rings, W, H] of [[[strip(60, 11)], 60, 11], [[star], 44, 44]] as const) for (const ks of many([...rings], 0, 200)) for (const k of ks) {
      const map = creasesOf([k], W, H)!;
      // (on the line itself the map says what the runs say)
      k.at.forEach(([x, y], i) => { const q = 4 * (Math.floor((-y / H) * map.height) * map.width + Math.floor((x / W) * map.width)), d = (i * k.long) / (k.at.length - 1); if (x > 0.5 && x < W - 0.5 && y < -0.5 && y > 0.5 - H && [-0.6, 0, 0.6].every((e) => paleAt(k, d + e) === 0)) expect(map.data[q]).toBeLessThan(40); });
      for (let q = 0; q < map.data.length; q += 4) if (map.data[q]) { most = Math.max(most, map.data[q] / 255); expect(map.data[q + 2]).toBe(255); }
      let run = 0;
      for (let d = 0; d < k.long; d += 0.1) { long++; if (paleAt(k, d) > 0.25) { pale++; run += 0.1; } else run = 0; expect(run).toBeLessThan(8); if (Math.abs(run - 0.9) < 1e-6) runs++; }
    }
    expect(runs).toBeGreaterThan(100);
    expect(pale / long).toBeGreaterThan(1 / 3);
    expect(pale / long).toBeLessThan(1 / 2);
    for (const c of [RED, GREEN, YELLOW]) expect(times(c, most)).toBeLessThan(1.4);
    expect(times(GREEN, most)).toBeGreaterThan(1.15);
    expect(times(YELLOW, most)).toBeLessThan(1.15);
  });

  it('the photo takes the runs as they are, and a dent or a fold of the cutting goes on by its noise', () => {
    expect(CREASE_WGSL).toMatch(/let there = mix\(smoothstep\(.*\), 1\.0, k\.b\);/);
    const other = creasesOf(cutKinks(5, [{ a: [5, -5], b: [40, -6], strength: 0.4 }], { thicknessMm: PAPER, wear: 1, card: false }), 50, 12)!;
    expect(other.data.some((v, q) => q % 4 === 0 && v > 60)).toBe(true);
    expect(other.data.every((v, q) => q % 4 !== 2 || v === 0)).toBe(true);
  });

  it('most of the sheet stays flat between them, and nothing stands up like a tent', () => {
    for (const rings of [[strip(60, 11)], [star], [strip(50, 40)]]) for (const skill of [0, 0.25]) {
      let flat = 0, all = 0, most = 0;
      for (const ks of every(rings, skill, 120)) {
        const z = kinkHeight(ks);
        for (let u = 0.5; u < 60; u++) for (let v = -0.5; v > -44; v--) if (pointInRings(u, v, rings)) { const h = z(u, v); all++; if (h < 0.02) flat++; most = Math.max(most, h); expect(h).toBeGreaterThanOrEqual(0); }
      }
      expect(flat / all).toBeGreaterThan(0.8);
      expect(most).toBeLessThan(3.1);
      expect(most).toBeGreaterThan(0.3);
    }
  });

  it('a bent tip is the tip, not the rest of the piece', () => {
    let bent = 0;
    for (const ks of many([star], 0, 200)) for (const k of ks) if (staysUp(k)) {
      bent++;
      expect(kinkHeight([k])(22, -22)).toBeLessThan(0.5);
      const up = star.filter(([x, y], i) => i % 2 === 0 && kinkHeight([k])(x, y) > 0.5).length;
      expect(up).toBe(1);
    }
    expect(bent).toBeGreaterThan(15);
  });

  it('thick card gives way less; a crumb of paper has none; the same piece has the same ones', () => {
    const high = (mm: number): number => Math.max(...many([strip(60, 11)], 0, 300, mm).flat().map((k) => Math.max(k.high, k.stays ?? 0)));
    expect(high(0.6)).toBeLessThan(0.7 * high(PAPER));
    expect(count(many([strip(20, 5)], 0))).toBe(0);
    expect(every([star], 0.1, 15)).toEqual(every([star], 0.1, 15));
  });
});

describe('on a card', () => {
  const STRIPS = Array.from({ length: 8 }, (_, i) => i);
  // (drawV 11: cut as they were when this was measured. Here it is about how the paper bends, not about how a child cuts: the outline says where the glue ends)
  const card = (handV: Layer['handV'], skill: number, seed = 50): Project => {
    const p = createProject({ dpi: 200, sizeMm: { w: 100, h: 150 } }), K = 200 / 25.4;
    p.id = 'gripped';
    p.layers = [...STRIPS].map((i) => ({ ...createShapeLayer(p, 'rect', '#2f7d43'), id: `l${i}`, handV, drawV: 11, seed: seed + 17 * i, width: 80 * K, height: 12 * K, look: { cut: { tool: 'scissors', skill }, paper: { type: 'construction' } }, transform: { x: 50 * K, y: (12 + 18 * i) * K, rotation: 0, scale: 1, flipX: false } }) as Layer);
    return p;
  };
  const built = async (p: Project, photo: boolean): Promise<Scene3D> => {
    for (const l of p.layers) await engine.builder.ensure(p, l);
    return new SceneBuilder().build(engine.renderInput(p), photo ? { photo: LIFE } : {});
  };
  /** How high the face of a strip is at a place, or of the card (null), mm, by its triangles. */
  const height = (s: Scene3D, id: string | null) => {
    const q = s.sheets.find((m) => (id === null ? m.kind === 'card' : m.kind === 'paper' && m.layerId === id))!.mesh, { position: P, index: I, normal: N } = q;
    return (x: number, y: number): number => {
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, c] = [3 * I[t], 3 * I[t + 1], 3 * I[t + 2]];
        if (N[a + 2] < 0.5 || N[b + 2] < 0.5 || N[c + 2] < 0.5) continue;
        const det = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]), u = ((x - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (y - P[a + 1])) / det, v = ((P[b] - P[a]) * (y - P[a + 1]) - (x - P[a]) * (P[b + 1] - P[a + 1])) / det;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]);
      }
      return NaN;
    };
  };
  /** Of every line of every strip: how much the sheet turns there within 3 mm, in the scene and as grips.ts has it. */
  const turns = async (p: Project, photo: boolean): Promise<{ seen: number; meant: number }[]> => {
    // (only strips that have a line: the others say nothing here, and each costs its time)
    const own = async (l: Layer): Promise<Kink[]> => { await engine.builder.ensure(p, l); const b = engine.renderInput({ ...p, layers: [l] }).layers[0].built!.pieces[0], k = 25.4 / p.canvas.dpi; return gripsOf({ seed: hashSeed(b.seed, b.key), rings: b.rings.map((q) => q.map(([x, y]): Vec2 => [(x - b.x) * k, -(y - b.y) * k])), thicknessMm: PAPER, skill: 0 }); };
    const with1: Layer[] = [];
    for (const l of p.layers) if ((await own(l)).some((k) => k.eases !== undefined)) with1.push(l);
    if (!with1.length) return [];
    p = { ...p, layers: with1 };
    const scene = await built(p, photo), mm = 25.4 / p.canvas.dpi, out: { seen: number; meant: number }[] = [];
    for (const l of p.layers) {
      const b = engine.renderInput({ ...p, layers: [l] }).layers[0].built!.pieces[0], at = height(scene, l.id), x0 = l.transform.x * mm, y0 = -l.transform.y * mm;
      const kinks = gripsOf({ seed: hashSeed(b.seed, b.key), rings: b.rings.map((r) => r.map(([x, y]): Vec2 => [(x - b.x) * mm, -(y - b.y) * mm])), thicknessMm: PAPER, skill: 0 });
      for (const k of kinks) if (!k.beside) {
        const z = kinkHeight(kinks), i = Math.min(k.at.length - 2, Math.round(k.peak * (k.at.length - 1))), [m, e] = [k.at[i], k.at[k.at.length - 1]], d = Math.hypot(e[0] - k.at[0][0], e[1] - k.at[0][1]), nx = -(e[1] - k.at[0][1]) / d, ny = (e[0] - k.at[0][0]) / d;
        // (the sheet's own mm lie with the piece's picture: its corner is at b.x, b.y of the layer)
        const on = (q: number): number => at(x0 + b.x * mm + m[0] + nx * q, y0 - b.y * mm + m[1] + ny * q), as = (q: number): number => z(m[0] + nx * q, m[1] + ny * q), turn = (f: (q: number) => number): number => (2 * f(0) - f(1.5) - f(-1.5)) / 1.5;
        if (Number.isFinite(turn(on))) out.push({ seen: turn(on), meant: turn(as) });
      }
    }
    return out;
  };
  beforeAll(() => { (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame ??= () => 0; engine.builder.setWorkers(false); });

  it.each([false, true])('a child\'s strips have kinks in both views where they lay in a soft wave before (photo: %s)', async (photo) => {
    const all = async (handV: Layer['handV']) => { const q: { seen: number; meant: number }[] = []; for (let i = 0; i < 5; i++) q.push(...(await turns(card(handV, 0, 50 + 1000 * i), photo))); return q; };
    const now = await all(4), was = await all(3), mean = (q: { seen: number; meant: number }[]): number => q.reduce((a, t) => a + t.seen / t.meant, 0) / q.length;
    expect(now.length).toBeGreaterThan(2);
    // (the rest of how it lies, and the width of its triangles, take a little off or add a little)
    expect(mean(now)).toBeGreaterThan(0.7);
    expect(mean(now)).toBeLessThan(1.4);
    expect(Math.abs(mean(was))).toBeLessThan(0.3);
  }, 120000);

  it('where a fold meets the edge the outline is drawn in by 0.2 to 0.5 mm, and nowhere else; a piece without one keeps its outline', async () => {
    const ring = strip(60, 11), deep: number[] = [];
    for (const [i, ks] of every([ring], 0, 200).entries()) {
      const n = nicked([ring], ks, i);
      if (!ks.length) { expect(n).toBeNull(); continue; }
      for (const [x, y] of n?.rings[0] ?? []) { const d = Math.min(x, 60 - x, -y, 11 + y), at = n!.at.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1e-9); if (at) { deep.push(d); expect(ks.some((k) => !k.beside && k.at.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1.5))).toBe(true); } else expect(d).toBeLessThan(1e-9); }
      // (the distance to the edge goes by the new one)
      for (const [x, y] of n?.at ?? []) { const own = Math.min(x, 60 - x, -y, 11 + y); expect(Math.abs(n!.edge(own, x, y))).toBeLessThan(1e-6); }
      expect(n?.edge(5.5, 30, -5.5) ?? 5.5).toBeGreaterThan(3);
    }
    expect(deep.length).toBeGreaterThan(60);
    expect(Math.min(...deep)).toBeGreaterThan(0.2);
    expect(Math.max(...deep)).toBeLessThan(0.5);
    // and the sheet in the scene has it
    const p = card(4, 0), scene = await built(p, false), mm = 25.4 / p.canvas.dpi;
    let met = 0;
    for (const l of p.layers) {
      const b = engine.renderInput({ ...p, layers: [l] }).layers[0].built!.pieces[0], own = b.rings.map((r) => r.map(([x, y]): Vec2 => [(x - b.x) * mm, -(y - b.y) * mm])), n = nicked(own, gripsOn(b, mm, PAPER, 0), hashSeed(b.seed, b.key)), P = scene.sheets.find((m) => m.kind === 'paper' && m.layerId === l.id)!.mesh.position;
      for (const [u, v] of n?.at ?? []) { const x = l.transform.x * mm + b.x * mm + u, y = -l.transform.y * mm - b.y * mm + v; let d = 9; for (let i = 0; i < P.length; i += 3) d = Math.min(d, Math.hypot(P[i] - x, P[i + 1] - y)); expect(d).toBeLessThan(0.03); met++; }
    }
    expect(met).toBeGreaterThan(0);
  }, 60000);

  it.each([false, true])('a child\'s strip that has no fold is flat from end to end, no even arch (photo: %s)', async (photo) => {
    const arch = async (handV: Layer['handV']): Promise<number[]> => {
      const out: number[] = [];
      for (const from of [50, 1050, 2050]) { const p = card(handV, 0, from), scene = await built(p, photo), mm = 25.4 / p.canvas.dpi; for (const l of p.layers) {
        const b = engine.renderInput({ ...p, layers: [l] }).layers[0].built!.pieces[0];
        if (gripsOf({ seed: hashSeed(b.seed, b.key), rings: b.rings.map((r) => r.map(([x, y]): Vec2 => [(x - b.x) * mm, -(y - b.y) * mm])), thicknessMm: PAPER, skill: 0 }).length) continue;
        const at = height(scene, l.id), x0 = l.transform.x * mm, y0 = -l.transform.y * mm, under = height(scene, null), zs = Array.from({ length: 35 }, (_, i) => at(x0 - 34 + 2 * i, y0) - under(x0 - 34 + 2 * i, y0));
        // (how much of its length stands clear of where it lies lowest. A lump of glue or a stretch of edge that the glue did not reach takes a quarter of it at most)
        const low = Math.min(...zs);
        out.push(zs.filter((z) => z > low + 0.3).length / zs.length);
      } }
      return out;
    };
    const now = await arch(4), was = await arch(3);
    expect(now.length).toBeGreaterThan(8);
    for (const v of now) expect(v).toBeLessThan(0.25);
    // (before, there were some that did so over more than half of it)
    expect(Math.max(...was)).toBeGreaterThan(0.5);
  }, 120000);

  it('from a perfect hand they are as they were, to the bit', async () => {
    const [was, now] = [await built(card(3, 1), false), await built(card(4, 1), false)];
    expect(now.sheets.map((s) => [...s.mesh.position])).toEqual(was.sheets.map((s) => [...s.mesh.position]));
  }, 120000);

  it('new pieces have the mark, and it is kept', () => {
    const p = createProject(), l = createShapeLayer(p, 'rect');
    expect([l.handV, NEW_PIECE_MARKS.handV]).toEqual([4, 4]);
    for (const handV of [3, 4] as const) expect(normalizeProject({ ...p, layers: [{ ...l, handV }] }).layers[0].handV).toBe(handV);
  });
});
