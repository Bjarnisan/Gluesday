/** Big letters drawn round and coloured in (fonts/handwriting/blocks.ts, WrittenText.block). */
import { describe, expect, it } from 'vitest';
import type { MarkStroke, MarkTool } from '../../../build/marks/types';
import { convexHull, pointInRings } from '../../../geometry/polygon';
import { createProject, createTextLayer } from '../../../model/factory';
import { WRITTEN_BLOCK } from '../../../model/newMarks';
import type { Project, TextLayer } from '../../../model/types';
import { packProject, unpackProject } from '../../../project/zip';
import { writeJob } from '../../../build/written';
import { expand } from '../alphabet';
import { blockColour } from '../blocks';
import { writeText, type WriteOptions } from '../write';

const ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅÄÖÜÉ abcdefghijklmnopqrstuvwxyzæøåäöüéß 0123456789 .,:;!?\'"-–()/&+=*#%@€£$<>°♥★☺ çñšžłđþðœ ¿¡漢';
const LEVELS = [0, 0.25, 0.5, 0.75, 1];
const opts = (text: string, skill: number, more: Partial<WriteOptions> = {}): WriteOptions => ({
  text, skill, seed: 3, handSeed: 7, tool: 'crayon', sizeMm: 30, maxWidthMm: 136, maxHeightMm: 97, align: 'center', letterSpacing: 0, lineSpacing: 1.15, wonkiness: 0.4, colorOf: () => '#c8202c', flow: 2, block: 1, ...more,
});
const big = (text: string, skill: number, more: Partial<WriteOptions> = {}) => writeText(opts(text, skill, more));
const fills = (s: MarkStroke[]) => s.filter((q) => q.drawn), lines = (s: MarkStroke[]) => s.filter((q) => !q.drawn);
const wide = (s: MarkStroke[]): number => { const x = s.flatMap((q) => q.points.map((p) => p[0])); return Math.max(...x) - Math.min(...x); };
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe('big letters', () => {
  it('never lose a character, at any skill, and stay on the card', () => {
    const typed = [...ALL.normalize('NFC')].flatMap((c) => [...expand(c)]).filter((c) => c.trim());
    for (const skill of LEVELS) {
      const w = big(ALL, skill, { maxHeightMm: 200, sizeMm: 20 });
      // (small letters are drawn as capitals: ß is two of them)
      expect(w.lines.join('').toUpperCase()).toBe(typed.join('').toUpperCase());
      expect(w.box[3] - w.box[1]).toBeLessThanOrEqual(200);
      for (const s of w.strokes) for (const p of s.points) expect(p.length === 4 && p.every(Number.isFinite) && p[2] > 0 && p[2] <= 1).toBe(true);
    }
  });

  it('every sign by itself is drawn round first and then coloured in', () => {
    for (const ch of new Set(ALL.replace(/[\sß]/g, ''))) {
      const { strokes } = big(ch, 0.5), first = strokes.findIndex((s) => s.drawn);
      expect(first, ch).toBeGreaterThan(0);
      expect(strokes.slice(first).every((s) => s.drawn), ch).toBe(true);
    }
  });

  it('the line is pressed harder than the filling, with every pen', () => {
    for (const tool of ['crayon', 'felt', 'pencil', 'ballpoint', 'poster'] as MarkTool[]) {
      const { strokes } = big('MAMMA', 0.25, { tool }), press = (l: MarkStroke[]) => mean(l.flatMap((s) => s.points.map((p) => p[2])));
      expect(press(lines(strokes)), tool).toBeGreaterThan(press(fills(strokes)) + 0.1);
      expect(strokes.every((s) => s.tool === tool)).toBe(true);
    }
  });

  it('the filling goes over the line and short of it where a child does it, and stays inside with a flawless hand', () => {
    // (an I is one box: what lies outside the line round it is outside the hull of that line)
    const out = (skill: number, seed = 3) => {
      const { strokes } = big('I', skill, { seed }), ring = convexHull(lines(strokes).flatMap((s) => s.points.map((p): [number, number] => [p[0], p[1]]))), all = fills(strokes).flatMap((s) => s.points);
      return all.filter((p) => !pointInRings(p[0], p[1], [ring])).length / all.length;
    };
    expect(out(1)).toBe(0);
    const child = mean([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => out(0, seed)));
    expect(child).toBeGreaterThan(0.03);
  });

  it('by skill: the smaller the child, the more the letters differ, lean and leave the line', () => {
    const spread = (skill: number) => {
      const seeds = [1, 2, 3, 4, 5, 6], heights = seeds.flatMap((seed) => {
        const w = big('HHHH', skill, { seed });
        return [0, 1, 2, 3].map((n) => { const l = lines(w.strokes); const x0 = w.box[0], step = (w.box[2] - w.box[0]) / 4, part = l.filter((s) => { const x = mean(s.points.map((p) => p[0])); return x >= x0 + n * step && x < x0 + (n + 1) * step; }).flatMap((s) => s.points.map((p) => p[1])); return Math.max(...part); });
      });
      return Math.sqrt(mean(heights.map((h) => (h - mean(heights)) ** 2)));
    };
    const at = LEVELS.map(spread);
    for (let i = 1; i < at.length; i++) expect(at[i], `${LEVELS[i]}`).toBeLessThan(at[i - 1]);
    expect(at[4]).toBeLessThan(0.01);
  });

  it('a small child\'s letters stand beside their line, not only on a bent one', () => {
    // (the foot of each of eight boxes; what the arc does to one of them it does to its neighbours)
    const beside = (skill: number) => mean([1, 2, 3, 4, 5, 6].flatMap((seed) => {
      const feet = Array.from({ length: 8 }, () => -Infinity);
      for (const q of big('IIIIIIII', skill, { seed, colorOf: (n) => `#${n}` }).strokes) if (!q.drawn) for (const p of q.points) feet[+q.color.slice(1)] = Math.max(feet[+q.color.slice(1)], p[1]);
      return [1, 2, 3, 4, 5, 6].map((i) => Math.abs(feet[i - 1] - 2 * feet[i] + feet[i + 1]));
    }));
    expect(beside(0)).toBeGreaterThan(2.1);
  });

  it('small letters are drawn as capitals', () => {
    expect(big('mamma æøå', 0.5).lines.join('')).toBe('MAMMAÆØÅ');
    expect(big('Straße', 0.5).lines).toEqual(['STRASSE']);
  });

  it('a word too long for its line is squeezed toward the end by a child, and never broken', () => {
    const w = big('MOTHER\'S', 0.1);
    expect(w.lines).toEqual(['MOTHER\'S']);
    expect(w.box[2] - w.box[0]).toBeLessThan(136 + 12);
    // (the same letter at both ends of a line that is too long)
    let narrower = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const l = lines(big('OMMMMMMO', 0.1, { seed, sizeMm: 22 }).strokes), xs = l.map((s) => mean(s.points.map((p) => p[0]))), lo = Math.min(...xs), hi = Math.max(...xs);
      const end = (near: number) => wide(l.filter((_, i) => Math.abs(xs[i] - near) < 7));
      if (end(hi) < end(lo)) narrower++;
    }
    expect(narrower).toBeGreaterThanOrEqual(9);
    expect(big('SUPERCALIFRAGILISTIC', 0.5).lines).toEqual(['SUPERCALIFRAGILISTIC']);
  });

  it('lines do not run into each other, however the letters stand', () => {
    for (const skill of LEVELS) for (const seed of [1, 2, 3, 4]) {
      // (each line its own colour, to tell them apart)
      const byLine = lines(big('HAPPY\nMOTHER\'S\nDAY', skill, { seed, colorOf: (k) => (k < 5 ? '#111111' : k < 13 ? '#222222' : '#333333') }).strokes);
      const at = (c: string) => byLine.filter((s) => s.color === c).flatMap((s) => s.points);
      for (const [a, b] of [['#111111', '#222222'], ['#222222', '#333333']]) for (const p of at(b)) {
        const above = at(a).filter((q) => Math.abs(q[0] - p[0]) < 1.2);
        if (above.length) expect(p[1] - Math.max(...above.map((q) => q[1])), `${skill} ${seed}`).toBeGreaterThan(-2.5);
      }
    }
  });

  it('is the same every time, and another number is another drawing', () => {
    expect(big('Mamma', 0.25)).toEqual(big('Mamma', 0.25));
    expect(big('Mamma', 0.25, { seed: 4 })).not.toEqual(big('Mamma', 0.25));
  });

  it('with several colours most letters have the first one, a neat hand takes turns', () => {
    const P = ['#a', '#b', '#c'], of = (skill: number) => Array.from({ length: 300 }, (_, n) => blockColour(P, n, 5, skill));
    const share = of(0.2).filter((c) => c === '#a').length / 300;
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThan(0.75);
    expect(new Set(of(0.2)).size).toBe(3);
    expect(of(0.9).slice(0, 4)).toEqual(['#a', '#b', '#c', '#a']);
    expect(blockColour(['#a'], 7, 1, 0)).toBe('#a');
  });
});

describe('in the file', () => {
  const card = (block?: unknown): Project => {
    const p = createProject(), l = createTextLayer(p, 'Mamma') as TextLayer;
    l.written = { v: 1, tool: 'crayon', e: 4, flow: 2, bite: 1, ...(block === undefined ? {} : { block: block as 1 }) };
    return { ...p, layers: [l] };
  };
  const back = async (p: Project) => ((await unpackProject(await packProject(p, []))).project.layers[0] as TextLayer).written!;

  it('the mark comes back, and one nobody knows is dropped: then it is writing', async () => {
    expect((await back(card(WRITTEN_BLOCK))).block).toBe(1);
    expect('block' in (await back(card(7)))).toBe(false);
  });

  it('writing without the mark is asked for as it always was', () => {
    const p = card(), l = p.layers[0] as TextLayer;
    expect('block' in writeJob(p, l, 0.5, 6).write).toBe(false);
    expect(writeJob(card(1), card(1).layers[0] as TextLayer, 0.5, 6).write.block).toBe(1);
  });
});
