/** Lettering that follows skill (SKL-72): setByHand inside layoutText, for fonts of every kind. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../model/factory';
import { resolveLook } from '../model/look';
import { letteringLimitsAt } from '../model/skillTasks';
import { getStyle } from '../model/styles';
import type { SourceContext } from '../build/types';
import type { TextLayer } from '../model/types';
import { setFontBytesLoader } from './fontFiles';
import { letteringLayout } from './lettering';
import { FONTS } from './registry';
import { handSetting, handWonkiness } from './setByHand';

const LEVELS = [0, 0.25, 0.5, 0.75, 1];

// (node reads the font files from disk, as fonts.test.ts)
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string): Uint8Array };
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  setFontBytesLoader(async (url) => {
    const b = fs.readFileSync(`${cwd}/node_modules/${decodeURIComponent(url.split('?')[0]!.split('/node_modules/').pop()!)}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  });
});

async function set(skill: number, more: Partial<TextLayer> = {}, text = 'MERRY\nCHRISTMAS') {
  const project = createProject({ styleId: 'cutglue' });
  project.pieceDefaults = { skill };
  const layer: TextLayer = { ...createTextLayer(project, text), seed: 99, ...more };
  const ctx: SourceContext = { project, style: getStyle('cutglue'), pxPerMm: 10, buildScale: 1, look: resolveLook(project, layer) };
  const l = await letteringLayout(layer, ctx);
  return { ...l, cap: layer.sizeMm * 10 };
}
const deg = (rad: number): number => Math.abs((rad * 180) / Math.PI);
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('lettering set by hand', () => {
  it('new lettering has no Wonkiness of its own', () => {
    expect(createTextLayer(createProject({}), 'HI').jitter).toBeUndefined();
  });

  it('gets straighter with every level, and is exact at God-like', async () => {
    const turn: number[] = [];
    for (const s of LEVELS) {
      const v: number[] = [];
      for (let seed = 1; seed <= 12; seed++) v.push(...(await set(s, { seed, fontId: 'snip-block' })).glyphs.map((g) => deg(g.rotation)));
      turn.push(mean(v));
    }
    for (let i = 1; i < turn.length; i++) expect(turn[i]).toBeLessThan(turn[i - 1]!);
    expect(turn[4]).toBe(0);
    const god = await set(1, { fontId: 'snip-block' });
    const plain = await set(1, { fontId: 'snip-block', jitter: 0 });
    expect(god.glyphs.map((g) => g.mat)).toEqual(plain.glyphs.map((g) => g.mat));
  });

  it('stays inside the readable limits for every font from Weekend crafter up, and never swaps letters', async () => {
    for (const f of FONTS)
      for (const s of LEVELS) {
        const L = letteringLimitsAt(s);
        const flat = await set(s, { fontId: f.id, jitter: 0 });
        for (let seed = 1; seed <= 6; seed++) {
          const r = await set(s, { fontId: f.id, seed });
          r.glyphs.forEach((g, i) => {
            expect(deg(g.rotation), `${f.id} ${s} ${g.ch}`).toBeLessThanOrEqual(L.maxRotDeg + 1e-9);
            const off = Math.abs(g.pen[1] - flat.glyphs[i]!.pen[1]) / r.cap;
            expect(off, `${f.id} ${s} ${g.ch}`).toBeLessThanOrEqual(L.maxBaselineFrac + L.maxLineDriftFrac / 2 + 1e-9);
            const next = r.glyphs[i + 1];
            if (next && next.line === g.line) expect(next.pen[0], `${f.id} ${s} ${g.ch}${next.ch}`).toBeGreaterThan(g.pen[0]);
          });
        }
      }
  });

  it('a gap never closes past the limit: box letters keep their distance', () => {
    const box = { advance: 1, ink: { x0: 0.1, y0: -1, x1: 0.9, y1: 0 }, data: null };
    for (const s of [0.5, 0.75])
      for (let seed = 1; seed < 200; seed++) {
        const line = Array.from({ length: 9 }, (_, i) => ({ kind: 'glyph' as const, ch: 'O', occurrence: i, box, x: i * 1.1 }));
        const w = handSetting(s, seed, 1).setGaps(line, 0, 8 * 1.1 + 1);
        for (let i = 1; i < line.length; i++) {
          const gap = line[i]!.x - line[i - 1]!.x - 0.8; // set 0.3 apart
          expect(gap).toBeGreaterThanOrEqual(0.3 * letteringLimitsAt(s).minGapScale - 1e-9);
          expect(gap).toBeLessThanOrEqual(0.3 * letteringLimitsAt(s).maxGapScale + 1e-9);
        }
        expect(w).toBeCloseTo(line[8]!.x + 1, 9);
      }
  });

  it('changing one letter leaves the turn of the others', async () => {
    const a = await set(0.25, {}, 'HO HO HO');
    const b = await set(0.25, {}, 'HO HA HO');
    expect(b.glyphs[0]!.rotation).toBe(a.glyphs[0]!.rotation);
    expect(b.glyphs[4]!.rotation).toBe(a.glyphs[4]!.rotation);
  });

  it('a Wonkiness set by hand wins over skill at every level', async () => {
    const turns = await Promise.all(LEVELS.map(async (s) => (await set(s, { jitter: 0.7, fontId: 'snip-block' })).glyphs.map((g) => g.rotation)));
    for (const t of turns) expect(t).toEqual(turns[0]);
  });

  it('the slider shows less with every level while it follows', () => {
    const v = LEVELS.map(handWonkiness);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1]!);
    expect(v[2]).toBeGreaterThan(0.25);
    expect(v[2]).toBeLessThan(0.45);
    expect(v[4]).toBe(0);
  });
});
