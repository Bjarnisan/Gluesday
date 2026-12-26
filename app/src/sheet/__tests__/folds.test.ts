import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { cardPaperOf, resolveLook } from '../../model/look';
import { PROJECT_JSON, packProject, unpackProject } from '../../project/zip';
import { smoothedFolds, turned } from '../../raytrace/smoothed';
import { cornerLift, ragMm } from '../foldRag';
import { FOLDS_AT_GLSL, FOLD_SLOPE, foldAmount, foldsAt, hasFolds, sheetFolds } from '../folds';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const FLAT = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, mirrored: false };

describe('wrinkles as folds', () => {
  it('grow with the slider and never go back: the broad bends first, the cracks last', () => {
    let last = foldAmount(0);
    expect(last.slope).toBe(0);
    for (let i = 1; i <= 100; i++) {
      const a = foldAmount(i / 100);
      for (const k of ['slope', 'fine', 'torn'] as const) expect(a[k], `${k} at ${i} %`).toBeGreaterThanOrEqual(last[k]);
      // (no jump: one pattern that grows)
      expect(a.slope - last.slope).toBeLessThan(0.02);
      expect(a.fine - last.fine).toBeLessThan(0.05);
      last = a;
    }
    expect(last).toEqual({ slope: FOLD_SLOPE, fine: 2, torn: 1 });
    expect(foldAmount(0.3).torn).toBe(0);
  });

  it('every sheet takes its own place of the large one, all of it on it, whatever the slider says', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 200; n++) {
      const spot = [(n * 137.31) % 400, (n * 91.7) % 400] as const, w = 20 + (n % 9) * 20, h = 25 + (n % 7) * 30;
      const [x, y, turn, k] = foldsAt(spot, w, h);
      const [a, b] = turn & 1 ? [h, w] : [w, h];
      expect(x - (a * k) / 2).toBeGreaterThanOrEqual(-1e-9);
      expect(x + (a * k) / 2).toBeLessThanOrEqual(1 + 1e-9);
      expect(y - (b * k) / 2).toBeGreaterThanOrEqual(-1e-9);
      expect(y + (b * k) / 2).toBeLessThanOrEqual(1 + 1e-9);
      seen.add(`${x.toFixed(3)} ${y.toFixed(3)} ${turn}`);
      expect(sheetFolds('printer', { folds: 1, wrinkle: 0.2 }, spot, w, h, [0, 0], 0, FLAT)!.at).toEqual(sheetFolds('printer', { folds: 1, wrinkle: 0.9 }, spot, w, h, [0, 0], 0, FLAT)!.at);
    }
    expect(seen.size).toBeGreaterThan(190);
  });

  it('are only on paper that says so, and never on foil', () => {
    expect(hasFolds('printer', { folds: 1, wrinkle: 0.3 })).toBe(true);
    expect(hasFolds('printer', { wrinkle: 0.3 })).toBe(false);
    expect(hasFolds('foil', { folds: 1, wrinkle: 0.3 })).toBe(false);
    expect(hasFolds('printer', { folds: 1, wrinkle: 0 })).toBe(false);
  });

  it('are on a new card and all its pieces; a card from before keeps its own, until its slider is moved', () => {
    const p = createProject();
    expect(p.foldedAs).toBe(2);
    expect(cardPaperOf(p).folds).toBe(2);
    const layer = { id: 'l1', kind: 'image' as const, look: {}, seed: 3 };
    expect(resolveLook(p, layer).paper.folds).toBe(2);
    const old = { ...p, foldedAs: undefined };
    expect(cardPaperOf(old).folds).toBeUndefined();
    expect(resolveLook(old, layer).paper.folds).toBeUndefined();
    expect(resolveLook(old, { ...layer, look: { paper: { folds: 1 as const, wrinkle: 0.4 } } }).paper.folds).toBe(1);
  });

  it('are fewer on a new card where nobody has crumpled: a card saved before keeps its wrinkles, and a set slider is left as it is', async () => {
    const p = createProject();
    const layer = (skill: number, wrinkle?: number) => ({ id: 'l1', kind: 'shape' as const, look: { cut: { skill }, ...(wrinkle === undefined ? {} : { paper: { wrinkle } }) }, seed: 3 });
    const bytes = await packProject(p, []);
    expect(unpackProject(bytes).project.easedAs).toBe(1);
    const files = unzipSync(bytes), json = JSON.parse(strFromU8(files[PROJECT_JSON])) as Record<string, unknown>;
    delete json.easedAs;
    const old = unpackProject(zipSync({ ...files, [PROJECT_JSON]: strToU8(JSON.stringify(json)) })).project;
    expect(old.easedAs).toBeUndefined();
    const w = (of: typeof p, skill: number, set?: number) => resolveLook(of, layer(skill, set)).paper.wrinkle;
    expect([0, 0.25, 0.5, 0.75, 1].map((s) => w(old, s))).toEqual([0.34, 0.2, 0.06, 0.02, 0]);
    expect([0, 0.25, 0.5, 0.75, 1].map((s) => w(p, s))).toEqual([0.14, 0.07, 0.02, 0, 0]);
    expect(w(p, 0, 0.8)).toBe(0.8);
  });

  it('leave the cut and the corners alone when gentle, and move them only a little when crumpled', () => {
    const sheet = (wrinkle: number, n: number) => sheetFolds('printer', { folds: 1, wrinkle }, [n * 31, n * 17], 148, 210, [74, -105], 0, FLAT)!;
    expect(ragMm(sheet(0.3, 1).slope)).toBe(0);
    expect(ragMm(sheet(1, 1).slope)).toBeLessThan(1.2);
    for (let n = 0; n < 40; n++) {
      expect(cornerLift(sheet(0.3, n), 148, 210)(0, 0)).toBe(0);
      const lift = cornerLift(sheet(1, n), 148, 210);
      for (const [x, y] of [[0, 0], [148, 0], [0, -210], [148, -210]]) expect(lift(x, y)).toBeLessThanOrEqual(3);
      expect(lift(74, -105)).toBe(0);
    }
  });

  it('keep their mark in a file, and a file without it gets none', async () => {
    const p = createProject();
    const bytes = await packProject(p, []);
    expect(unpackProject(bytes).project.foldedAs).toBe(2);
    const files = unzipSync(bytes), json = JSON.parse(strFromU8(files[PROJECT_JSON])) as Record<string, unknown>;
    delete json.foldedAs;
    const old = unpackProject(zipSync({ ...files, [PROJECT_JSON]: strToU8(JSON.stringify(json)) })).project;
    expect(old.foldedAs).toBeUndefined();
    expect(cardPaperOf(old).folds).toBeUndefined();
  });

  it('throw shadows only on a card with the mark 2: one saved with the mark 1 looks as it did', async () => {
    const p = createProject();
    const bytes = await packProject(p, []);
    const files = unzipSync(bytes), json = JSON.parse(strFromU8(files[PROJECT_JSON])) as Record<string, unknown>;
    json.foldedAs = 1;
    const old = unpackProject(zipSync({ ...files, [PROJECT_JSON]: strToU8(JSON.stringify(json)) })).project;
    expect(old.foldedAs).toBe(1);
    expect(cardPaperOf(old).folds).toBe(1);
    const of = (folds: 1 | 2) => sheetFolds('printer', { folds, wrinkle: 0.6 }, [10, 20], 148, 210, [74, -105], 0, FLAT)!;
    expect(of(1).marked).toBeUndefined();
    expect(of(2).marked).toBe(true);
    expect(of(2).at).toEqual(of(1).at);
    // (Ray traced reads the mark from the turn: 16 more)
    expect(Math.floor(smoothedFolds(of(2)).at[2])).toBe(Math.floor(smoothedFolds(of(1)).at[2]) + 16);
  });

  it('lie on the same place of the large sheet in Ray traced as in Standard', () => {
    // a sheet turned by 0.7 rad with its middle at (30, -80): a spot (u, v) of its own, in the shader's sums
    const angle = 0.7, c = Math.cos(angle), s = Math.sin(angle), spot = [123, 45] as const, w = 60, h = 90;
    const f = sheetFolds('printer', { folds: 1, wrinkle: 0.5 }, spot, w, h, [0, 0], 0, { a: c, b: s, c: -s, d: c, e: 30, f: -80, mirrored: false })!;
    const r = smoothedFolds(f), [px, py, turn, k] = f.at;
    for (const [u, v] of [[0, 0], [10, 5], [-20, 33]]) {
      const x = c * u - s * v + 30, y = s * u + c * v - 80; // on the table
      const l = [c * x + s * y, s * x - c * y] as const, ray = turned(turn, l[0], l[1]), std = turned(turn, u, -v);
      expect(ray[0] * r.at[3] + r.at[0]).toBeCloseTo(std[0] * k + px, 9);
      expect(ray[1] * r.at[3] + r.at[1]).toBeCloseTo(std[1] * k + py, 9);
    }
    expect(Math.floor(r.at[2]) - 8).toBe(turn);
    expect((r.at[2] % 1) / 0.999).toBeCloseTo(angle / (2 * Math.PI), 6);
    expect(FOLDS_AT_GLSL).toContain('foldsUnder');
  });
});
