/**
 * Paper pressed down close beside a cord (CraftLayer.underV 3, pressClose.ts). Before it looked "like a blanket laying over the thread" (owner, to underV 2): the ridge was 2.4 to 3.7 times as wide
 * as the cord at half its height, in every paper and by every hand.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { CraftLayer, Project } from '../../model/types';
import { getPaperType } from '../../model/papers';
import { fromScene3D } from '../../raytrace/fromScene3d';
import { asFlat } from '../../raytrace/matter/pile';
import type { RtMaterial } from '../../raytrace/scene';
import { LIFE } from '../../raytrace/shape/life';
import type { RenderInput } from '../../render/contracts';
import { buildScene3D } from '../../three/scene3d';
import { createCraftLayer } from '../model';
import { tautAt } from '../pressClose';
import { pressOf, type Hand, type Press } from '../pressOver';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const DPI = 120, MM = DPI / 25.4, CORD = 2.6;
/** A cord straight across the card, and a sheet of 70 x 44 mm glued on over it. */
function card(paper: string, skill: number, underV: CraftLayer['underV'] = 3): Project {
  const made = createProject({ dpi: DPI }), p: Project = { ...made, id: 'close', pieceDefaults: { ...made.pieceDefaults, skill }, canvas: { ...made.canvas, widthPx: Math.round(100 * MM), heightPx: Math.round(60 * MM) } };
  const cord = { ...createCraftLayer('yarn', -4 * MM, 30 * MM, { yarn: 'cord', sizeMm: CORD, color: '#d9c9a3', seed: 5, path: Array.from({ length: 109 }, (_, k): [number, number] => [k * MM, 0]) }), id: 'cord', underV } as CraftLayer;
  const s = createShapeLayer(p, 'rect', '#4a8a55');
  // (a sheet from before LayerBase.bentV: what is asked here is what the cord's own mark does)
  delete s.bentV;
  p.layers = [cord, { ...s, id: 'sheet', seed: 11, width: 70 * MM, height: 44 * MM, transform: { ...s.transform, x: 50 * MM, y: 30 * MM, rotation: 0 }, look: { ...s.look, cut: { ...s.look?.cut, skill }, paper: { ...s.look?.paper, type: paper as never } } }];
  return p;
}
type Mesh = { P: Float32Array; I: Uint32Array; down: 1 | -1 };
/** What is highest at a spot of a mesh, and in which of its triangles. */
function over(...meshes: Mesh[]): (x: number, y: number) => { z: number; mesh: number; tri: number } {
  const cells = new Map<number, [number, number][]>(), y = (m: Mesh, i: number): number => m.down * m.P[3 * i + 1];
  meshes.forEach((m, n) => { for (let k = 0; k < m.I.length; k += 3) { const x = [0, 1, 2].map((c) => m.P[3 * m.I[k + c]]); for (let c = Math.floor(Math.min(...x)); c <= Math.max(...x); c++) { const l = cells.get(c); if (l) l.push([n, k]); else cells.set(c, [[n, k]]); } } });
  return (X, Y) => {
    let best = { z: NaN, mesh: -1, tri: -1 };
    for (const [n, k] of cells.get(Math.floor(X)) ?? []) {
      const m = meshes[n], [A, B, C] = [0, 1, 2].map((c) => [m.P[3 * m.I[k + c]], y(m, m.I[k + c]), m.P[3 * m.I[k + c] + 2]]), d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]), u = ((B[0] - X) * (C[1] - Y) - (C[0] - X) * (B[1] - Y)) / d, v = ((C[0] - X) * (A[1] - Y) - (A[0] - X) * (C[1] - Y)) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const z = u * A[2] + v * B[2] + (1 - u - v) * C[2];
      if (!(z <= best.z)) best = { z, mesh: n, tri: k };
    }
    return best;
  };
}
/** Across the cord every 2 mm: how wide the ridge is at half its height, in widths of the cord. */
function widths(i: RenderInput, photo: boolean): number[] {
  const { position: P, index: I } = buildScene3D(i, photo ? { photo: LIFE } : {}).sheets.find((q) => q.layerId === 'sheet' && q.kind === 'paper' && !q.material.decal)!.mesh, cells = new Map<number, number[]>(), out: number[] = [];
  for (let k = 0; k < I.length; k += 3) { const x = [P[3 * I[k]], P[3 * I[k + 1]], P[3 * I[k + 2]]]; for (let c = Math.floor(Math.min(...x)); c <= Math.max(...x); c++) { const l = cells.get(c); if (l) l.push(k); else cells.set(c, [k]); } }
  const at = (x: number, y: number): number => { let z = NaN; for (const k of cells.get(Math.floor(x)) ?? []) { const [A, B, C] = [I[k], I[k + 1], I[k + 2]].map((q) => [P[3 * q], -P[3 * q + 1], P[3 * q + 2]]), d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]), u = ((B[0] - x) * (C[1] - y) - (C[0] - x) * (B[1] - y)) / d, v = ((C[0] - x) * (A[1] - y) - (A[0] - x) * (C[1] - y)) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) { const h = u * A[2] + v * B[2] + (1 - u - v) * C[2]; if (!(h <= z)) z = h; } } return z; };
  for (let x = 24; x <= 76; x += 2) {
    const ys = Array.from({ length: 121 }, (_, k) => 15 + 0.25 * k), z = ys.map((y) => at(x, y)), a = (z[2] + z[6]) / 2, b = (z[114] + z[118]) / 2, h = z.map((v, k) => v - a - ((b - a) * k) / 120), top = Math.max(...h.slice(36, 85));
    let from = h.indexOf(top), to = from;
    while (from > 0 && h[from] > top / 2) from--;
    while (to < 120 && h[to] > top / 2) to++;
    out.push((0.25 * (to - from)) / CORD);
  }
  return out.sort((p, q) => p - q);
}
const mid = (v: number[]): number => v[v.length >> 1];

describe('paper a sure hand pressed down over a cord', () => {
  it.each([['tissue', 1.75], ['construction', 1.85], ['felt', 1.85], ['cardstock', 2.1]] as const)('%s follows it: the ridge is no wider than %s cords at half its height, in a photo and in 3D paper', async (paper, most) => {
    const i = await build(card(paper, 0.95));
    for (const photo of [true, false]) { const w = mid(widths(i, photo)); expect(w, photo ? 'photo' : '3D paper').toBeLessThan(most); expect(w).toBeGreaterThan(1); }
  }, 120_000);
  it('before, it was a blanket', async () => {
    expect(mid(widths(await build(card('construction', 0.95, 2)), true))).toBeGreaterThan(2);
  }, 120_000);
});

describe('felt a hand pressed down over a cord, in a photo', () => {
  const AS_PHOTO = { quality: 'photo', seed: 1, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 300, height: 300 }, felt: new Set(['sheet']) } as Parameters<typeof fromScene3D>[1];
  /** From the top of the ridge out to the flat, every 0.1 mm: how steeply it falls (a little evened: its triangles are 0.4 mm), and the material there. */
  const flanks = async (underV: 2 | 3): Promise<{ slope: number[]; of: RtMaterial[] }[]> => {
    const scene = buildScene3D(await build(card('felt', 0.95, underV)), { photo: LIFE }), rt = fromScene3D(scene, AS_PHOTO), mine = rt.meshes.filter((m) => rt.materials[m.material].matter === 'felted' && m.part !== 'side');
    const at = over(...mine.map((m): Mesh => ({ P: m.positions, I: m.indices, down: 1 }))), out: { slope: number[]; of: RtMaterial[] }[] = [], flip = mine[0].positions.some((_, i) => i % 3 === 1 && mine[0].positions[i] < 0) ? -1 : 1;
    for (let x = 26; x <= 74; x += 4) {
      const all = Array.from({ length: 241 }, (_, k) => at(x, flip * (18 + 0.1 * k))), z = all.map((q) => q.z), even = z.map((_, k) => { let a = 0, n = 0; for (let j = Math.max(0, k - 3); j <= Math.min(240, k + 3); j++) { a += z[j]; n++; } return a / n; }), top = even.indexOf(Math.max(...even.slice(60, 181)));
      for (const way of [1, -1]) out.push({ slope: Array.from({ length: 60 }, (_, k) => (even[top + way * k] - even[top + way * (k + 1)]) / 0.1), of: Array.from({ length: 60 }, (_, k) => rt.materials[mine[all[top + way * k].mesh].material]) });
    }
    return out;
  };
  /** How many times `v` goes up and comes down again by more than `by`. */
  const hills = (v: readonly number[], by: number): number => { let n = 0, low = v[0], high = v[0], up = false; for (const q of v) { if (up) { high = Math.max(high, q); if (q < high - by) { n++; up = false; low = q; } } else { low = Math.min(low, q); if (q > low + by) { up = true; high = q; } } } return n; };
  /** How dark the shaded side is, as pile.ts mixes its light: the steeper the darker, but for what is lit as the flat face. */
  const dark = ({ slope, of }: { slope: number[]; of: RtMaterial[] }, side = (m: RtMaterial): boolean => !m.bentFace): number[] => slope.map((s, k) => { const nz = 1 / Math.hypot(1, s); return (1 - asFlat(nz, side(of[k]))) * Math.min(1, Math.max(0, s) / 0.7); });

  it('is one round ridge: it falls steadily, is steepest in one place on each side, and turns into the flat in a curve wider than it is thick', async () => {
    for (const { slope } of await flanks(3)) {
      expect(Math.min(...slope.slice(5))).toBeGreaterThan(-0.06);
      expect(Math.max(...slope)).toBeGreaterThan(0.4);
      expect(hills(slope, 0.08)).toBe(1);
      for (let k = slope.indexOf(Math.max(...slope)); k + 3 < slope.length; k++) { const s = (slope[k] + slope[k + 3]) / 2, bend = (slope[k] - slope[k + 3]) / 0.3 / Math.hypot(1, s) ** 3; expect(1 / Math.max(1e-6, bend)).toBeGreaterThan(getPaperType('felt').thicknessMm); }
    }
  }, 120_000);
  it('has one dark side and not two dark lines with a pale band between them: where it is steep it is bent, and no cut side', async () => {
    const all = await flanks(3);
    for (const f of all) { expect(f.of.every((m) => m.bentFace)).toBe(true); expect(hills(dark(f), 0.08)).toBe(1); }
    // (as it was: its steepest part was lit as the flat face)
    expect(all.filter((f) => hills(dark(f, () => true), 0.08) > 1).length).toBeGreaterThan(all.length / 2);
    for (const f of await flanks(2)) expect(f.of.some((m) => m.bentFace)).toBe(false);
  }, 120_000);
  it('only its rim goes round to the cut side still', async () => {
    const rt = fromScene3D(buildScene3D(await build(card('felt', 0.95)), { photo: LIFE }), AS_PHOTO), mine = rt.meshes.filter((m) => rt.materials[m.material].matter === 'felted'), bent = mine.filter((m) => rt.materials[m.material].bentFace);
    expect(bent).toHaveLength(1);
    expect(mine.some((m) => m.part === 'side')).toBe(true);
    const P = bent[0].positions, at = new Set(bent[0].indices), all = Array.from({ length: P.length / 3 }, (_, i) => P[3 * i]), left = all.reduce((a, x) => Math.min(a, x)), within = all.reduce((a, x, i) => (at.has(i) ? Math.min(a, x) : a), Infinity);
    expect(within - left).toBeGreaterThan(0.25); expect(within - left).toBeLessThan(2);
  }, 120_000);
});

const line = Array.from({ length: 401 }, (_, k): [number, number] => [0.5 * k, 0]), hand: Hand = { seed: 7, skill: 0.5, stiff: 0.45, thick: 0.25, half: 1.4, close: true };
/** How much of its length stands open, of eight long strands. */
const open = (h: Partial<Hand>): number => { const all = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => pressOf(line, () => 1, { ...hand, ...h, seed })[0]); return all.reduce((s, p) => s + p.loose[0].filter((v, k) => Math.max(v, p.loose[1][k]) > 0.3).length / p.much.length, 0) / 8; };

it('a small child leaves much of it open, a sure hand next to nothing, in every paper', () => {
  for (const [stiff, thick] of [[0.02, 0.03], [0.45, 0.25], [0.9, 0.3], [0.15, 1]]) {
    const [child, some, sure] = [0.1, 0.5, 0.95].map((skill) => open({ skill, stiff, thick }));
    expect(child).toBeGreaterThan(0.25); expect(child).toBeLessThan(0.65);
    expect(some).toBeLessThan(0.8 * child); expect(some).toBeGreaterThan(0.06);
    expect(sure).toBeLessThan(0.08);
  }
});
it('taut: round over the strand and straight down to its foot, with no dip and no second swelling, near or far', () => {
  for (const reach of [1.5, 2.2, 3, 6]) {
    const h = Array.from({ length: 80 }, (_, k) => tautAt(k * 0.1, 1.4, reach));
    expect(h[0]).toBeCloseTo(1, 6);
    for (let k = 1; k < h.length; k++) expect(h[k]).toBeLessThanOrEqual(h[k - 1]);
    // (bent one way all over it, and the other way only in the last mm at its foot)
    const foot = h.findIndex((v) => v === 0);
    for (let k = 1; k < foot - 11; k++) expect(h[k - 1] + h[k + 1] - 2 * h[k]).toBeLessThan(1e-3);
  }
});
it('has short straight creases where the strand curves and the sheet is stiff, out from its foot, and none along a straight one', () => {
  const bent = Array.from({ length: 401 }, (_, k): [number, number] => [0.5 * k, 9 * Math.sin(k / 22)]), fans = (l: [number, number][], h: Partial<Hand>): Press[] => [1, 2, 3, 4].map((seed) => pressOf(l, () => 1, { ...hand, skill: 1, ...h, seed })[0]), many = (p: Press[]): number => p.reduce((s, q) => s + q.close!.fans.length / 5, 0);
  expect(many(fans(bent, { stiff: 0.9, thick: 0.3 }))).toBeGreaterThan(12);
  expect(many(fans(line, { stiff: 0.9, thick: 0.3 }))).toBeLessThan(3);
  expect(many(fans(bent, { stiff: 0.02, thick: 0.03 })) + many(fans(bent, { stiff: 0.15, thick: 1 }))).toBe(0);
  for (const p of fans(bent, { stiff: 0.9 })) for (let n = 0; n < p.close!.fans.length; n += 5) { const [ax, ay, bx, by] = p.close!.fans.subarray(n, n + 5), off = (x: number, y: number): number => Math.min(...bent.map(([u, v]) => Math.hypot(u - x, v - y))); expect(off(ax, ay)).toBeGreaterThan(hand.half); expect(off(bx, by)).toBeGreaterThan(off(ax, ay)); }
  // (the same every time)
  expect(pressOf(bent, () => 1, hand)).toEqual(pressOf(bent, () => 1, hand));
});
