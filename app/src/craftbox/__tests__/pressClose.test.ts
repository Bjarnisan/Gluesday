/**
 * Paper pressed down close beside a cord (CraftLayer.underV 3, pressClose.ts). Before it looked "like a blanket laying over the thread" (owner, to underV 2): the ridge was 2.4 to 3.7 times as wide
 * as the cord at half its height, in every paper and by every hand.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { CraftLayer, Project } from '../../model/types';
import { LIFE } from '../../raytrace/shape/life';
import type { RenderInput } from '../../render/contracts';
import { buildScene3D } from '../../three/scene3d';
import { createCraftLayer } from '../model';
import { closeShape } from '../pressClose';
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
  p.layers = [cord, { ...s, id: 'sheet', seed: 11, width: 70 * MM, height: 44 * MM, transform: { ...s.transform, x: 50 * MM, y: 30 * MM, rotation: 0 }, look: { ...s.look, cut: { ...s.look?.cut, skill }, paper: { ...s.look?.paper, type: paper as never } } }];
  return p;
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
  it.each([['tissue', 1.5], ['construction', 1.75], ['felt', 1.9], ['cardstock', 2.1]] as const)('%s follows it: the ridge is no wider than %s cords at half its height, in a photo and in 3D paper', async (paper, most) => {
    const i = await build(card(paper, 0.95));
    for (const photo of [true, false]) { const w = mid(widths(i, photo)); expect(w, photo ? 'photo' : '3D paper').toBeLessThan(most); expect(w).toBeGreaterThan(1); }
  }, 120_000);
  it('before, it was a blanket', async () => {
    expect(mid(widths(await build(card('construction', 0.95, 2)), true))).toBeGreaterThan(2);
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
it('it goes round over the strand and steeply down; only stiff paper is creased beside it, and the creases run out from its foot', () => {
  expect(closeShape(0, 0.3, 0, 1)).toBeCloseTo(1, 6); expect(closeShape(1, 0.3, 0, 1)).toBeCloseTo(0, 6);
  for (const straight of [0, 0.35, 0.7]) expect(closeShape(0.5, straight, 0, 1.2)).toBeGreaterThan(0.6);
  const fans = (h: Partial<Hand>): Press[] => [1, 2, 3, 4].map((seed) => pressOf(line, () => 1, { ...hand, ...h, seed })[0]), many = (p: Press[]): number => p.reduce((s, q) => s + q.close!.fans.length / 5, 0);
  expect(many(fans({ stiff: 0.9, thick: 0.3 }))).toBeGreaterThan(20);
  expect(many(fans({ stiff: 0.02, thick: 0.03 }))).toBe(0);
  for (const p of fans({ stiff: 0.9 })) for (let n = 0; n < p.close!.fans.length; n += 5) { const [, y, , to] = p.close!.fans.subarray(n, n + 5); expect(Math.abs(y)).toBeGreaterThan(hand.half); expect(Math.abs(to)).toBeGreaterThan(Math.abs(y)); }
  // (the same every time)
  expect(pressOf(line, () => 1, hand)).toEqual(pressOf(line, () => 1, hand));
});
