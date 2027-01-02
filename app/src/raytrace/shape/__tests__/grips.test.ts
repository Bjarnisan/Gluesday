/** What small hands leave in paper that they held and turned (raytrace/shape/grips.ts): kinks with flat paper between them, not one even wave. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crispOf, gripsOf } from '../grips';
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
/** A tip that is bent down: the fold stands up, and it goes down from there (a line across a piece is strongest elsewhere than right in its middle). */
const down = (k: Kink): boolean => k.eases !== undefined && k.peak === 0.5;
/** Of `n` pieces: all their kinks. */
const many = (rings: Ring[], skill: number, n = 60, thicknessMm = PAPER) => Array.from({ length: n }, (_, k) => gripsOf({ seed: 900 + 31 * k, rings, thicknessMm, skill }));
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
  const across = (skill: number, n = 400): { k: Kink; at: (d: number) => number }[] => [[strip(60, 11)], [star]].flatMap((rings) => many(rings, skill, n).flat().filter((k) => k.eases !== undefined && !down(k)).map((k) => {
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

  it('beside it the slope is steepest and eases back to flat within 4 to 15 mm, on one side sooner than on the other', () => {
    for (const { k, at } of across(0.25)) for (const side of [1, -1]) {
      const reach = side > 0 ? k.left : k.right, slope = (t: number): number => Math.abs(at(side * (t * reach + 0.15)) - at(side * (t * reach - 0.15))) / 0.3;
      expect(reach).toBeGreaterThan(2.4);
      expect(reach).toBeLessThan(15.1);
      expect(Math.max(k.left, k.right)).toBeGreaterThan(1.15 * Math.min(k.left, k.right));
      const [near, half, late] = [slope(0.15), slope(0.5), slope(0.85)];
      expect(half).toBeLessThan(0.8 * near);
      expect(late).toBeLessThan(0.45 * near);
      expect(slope(1.1)).toBeLessThan(0.02);
    }
  });

  it('most by 10 to 16 degrees at Daycare, by 8 to 12 at Kindergarten', () => {
    for (const [skill, low, high] of [[0, 10, 16.5], [0.25, 8, 13]]) {
      const by = across(skill).map(({ k }) => Math.atan(2 * k.high * (1 / k.left + 1 / k.right)) * (180 / Math.PI)).sort((a, b) => a - b);
      expect(by[Math.floor(0.1 * by.length)]).toBeGreaterThan(low);
      expect(by[by.length - 1]).toBeLessThan(high);
    }
  });

  it('by the usual lamp the paper beside it is 6 to 18 % lighter on one side than on the other, be it a line or a bent tip', () => {
    const { azimuthDeg, elevationDeg, ambient } = DEFAULT_LIGHTING, [A, E] = [(azimuthDeg * Math.PI) / 180, (elevationDeg * Math.PI) / 180];
    for (const skill of [0, 0.25]) {
      const tones = [[strip(60, 11)], [star]].flatMap((rings) => many(rings, skill, 300).flat().map((k) => {
        const z = kinkHeight([k]), e = 0.15, all: number[] = [];
        // (1: flat paper. The lamp is measured across the sheet, the light of the room comes from everywhere)
        const tone = (x: number, y: number): number => { const gx = (z(x + e, y) - z(x - e, y)) / (2 * e), gy = (z(x, y + e) - z(x, y - e)) / (2 * e); return ambient + ((1 - ambient) * (Math.sin(E) - Math.cos(E) * (gx * Math.cos(A) + gy * Math.sin(A)))) / Math.hypot(gx, gy, 1) / Math.sin(E); };
        for (let m = 1; m < k.at.length - 1; m++) {
          const [a, c, b] = [k.at[m - 1], k.at[m], k.at[m + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
          for (const d of [0.9, 1.5]) if (pointInRings(c[0] + nx * d, c[1] + ny * d, rings) && pointInRings(c[0] - nx * d, c[1] - ny * d, rings)) all.push(Math.abs(tone(c[0] + nx * d, c[1] + ny * d) - tone(c[0] - nx * d, c[1] - ny * d)));
        }
        // (where it is strongest, but for a few odd spots: it runs out towards its ends)
        return all.sort((p, q) => q - p)[Math.floor(all.length / 8)];
      })).filter((v) => v !== undefined).sort((a, b) => a - b);
      expect(tones.length).toBeGreaterThan(80);
      expect(tones[Math.floor(0.03 * tones.length)], `at ${skill}`).toBeGreaterThan(0.06);
      expect(tones[tones.length - 1]).toBeLessThan(0.18);
    }
  });

  it('on a strip it begins at an edge, slants, and runs out before the other edge', () => {
    let long = 0, slant = 0;
    for (const k of many([strip(60, 11)], 0.25, 1500).flat()) if (k.eases && !down(k)) {
      const [a, b] = [k.at[0], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      long++;
      expect(pointInRings(a[0], a[1], [strip(60, 11)])).toBe(false);
      expect(pointInRings(b[0], b[1], [strip(60, 11)])).toBe(true);
      expect(kinkHeight([k])(b[0], b[1])).toBeLessThan(0.005);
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

  it('most are at a tip or a corner, bent up or down; one that stands up is 1 to 2 mm high at its end', () => {
    for (const skill of [0, 0.25]) for (const rings of [[strip(60, 11)], [star]]) {
      const all = many(rings, skill, 800).flat(), up = all.filter((k) => k.rest), high = up.map((k) => { const z = kinkHeight([k]); return Math.max(...rings[0].map(([x, y]) => z(x, y))); }).sort((a, b) => a - b);
      expect((up.length + all.filter(down).length) / all.length).toBeGreaterThan(0.7);
      expect(all.filter(down).length / all.length).toBeGreaterThan(0.08);
      expect(high[high.length >> 1]).toBeGreaterThan(1);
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
      for (const ks of many(rings, skill, 120)) {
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
    for (const ks of many([star], 0, 200)) for (const k of ks) if (k.rest) {
      bent++;
      expect(kinkHeight([k])(22, -22)).toBe(0);
      const up = star.filter(([x, y], i) => i % 2 === 0 && kinkHeight([k])(x, y) > 0.1).length;
      expect(up).toBe(1);
    }
    expect(bent).toBeGreaterThan(15);
  });

  it('thick card gives way less; a crumb of paper has none; the same piece has the same ones', () => {
    const high = (mm: number): number => Math.max(...many([strip(60, 11)], 0, 300, mm).flat().map((k) => Math.max(k.high, 4 * k.rest)));
    expect(high(0.6)).toBeLessThan(0.7 * high(PAPER));
    expect(count(many([strip(20, 5)], 0))).toBe(0);
    expect(many([star], 0.1, 15)).toEqual(many([star], 0.1, 15));
  });
});

describe('on a card', () => {
  const STRIPS = Array.from({ length: 8 }, (_, i) => i);
  const card = (handV: Layer['handV'], skill: number, seed = 50): Project => {
    const p = createProject({ dpi: 200, sizeMm: { w: 100, h: 150 } }), K = 200 / 25.4;
    p.id = 'gripped';
    p.layers = [...STRIPS].map((i) => ({ ...createShapeLayer(p, 'rect', '#2f7d43'), id: `l${i}`, handV, seed: seed + 17 * i, width: 80 * K, height: 12 * K, look: { cut: { tool: 'scissors', skill }, paper: { type: 'construction' } }, transform: { x: 50 * K, y: (12 + 18 * i) * K, rotation: 0, scale: 1, flipX: false } }) as Layer);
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
      for (const k of kinks) if (k.eases !== undefined) {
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
