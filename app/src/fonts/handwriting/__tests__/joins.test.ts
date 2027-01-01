/** Which letters a hand joins (joins.ts, WrittenText.flow 2): the pairs that person would join, the same ones every time; writing of before is not touched. */
import { describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../../model/factory';
import type { HandId } from '../../../model/types';
import { olderLook, toNewestLook } from '../../../project/newestLook';
import { packProject, unpackProject } from '../../../project/zip';
import { hashSeed } from '../../../util/random';
import { newWriting } from '../hands';
import { joinsPair } from '../joins';
import { writeText, type WriteOptions } from '../write';

const opts = (text: string, hand: HandId, skill: number, seed: number, flow: 1 | 2 = 2): WriteOptions => ({
  text, skill, seed, handSeed: 7, tool: 'felt', sizeMm: 8, maxWidthMm: 170, align: 'left', letterSpacing: 0, lineSpacing: 1.6, wonkiness: 0.4, colorOf: () => '#222222', flow, hand,
});
const strokes = (o: WriteOptions): number => writeText(o).strokes.length;
/** In how many of `n` tries the two are written in one stroke. */
const joined = (pair: string, hand: HandId, skill: number, n = 12): number =>
  Array.from({ length: n }, (_, seed) => strokes(opts(pair, hand, skill, seed)) < [...pair].reduce((a, c) => a + strokes(opts(c, hand, skill, seed)), 0)).filter(Boolean).length;

describe('the pairs a hand joins', () => {
  it.each([
    ['plain', 0.75, ['en', 'in', 'am', 'ea', 'nd', 'no', 'or', 'ov', 'we', 'us', 'ær', 'ør'], ['el', 'th', 'ni', 'ui', 'ga', 'be', 'ye', 'po', 'st']],
    ['narrow', 0.75, ['en', 'am', 'er', 'un', 'um', 'ær'], ['ea', 'no', 'or', 'we', 'ni', 'll', 'th', 'ga']],
    ['hurried', 0.75, ['en', 'ea', 'no', 'or', 'in', 'th', 'll', 'ch', 'ær', 'ør'], ['nt', 'ga', 'be', 'pe', 'sa', 'of']],
    ['school', 0.75, ['en', 'ea', 'no', 'or', 'in', 'th', 'll', 'nt', 'ga', 'be', 'ye', 'st', 'qu', 'væ', 'ær', 'sø', 'ør', 'få'], ['Da', 'Ha']],
    ['round', 1, [], ['en', 'ea', 'no', 'in', 'll']],
    ['capitals', 1, [], ['en', 'ea', 'no', 'in', 'll']],
  ] as const)('%s', (hand, skill, yes, no) => {
    for (const p of yes) expect(joined(p, hand, skill), `${p} is joined`).toBeGreaterThanOrEqual(8);
    for (const p of no) expect(joined(p, hand, skill), `${p} is not`).toBe(0);
  }, 60000);

  it('are the same every time: a pair is joined nearly always or never, by a less practised hand too, who joins fewer', () => {
    const count = (hand: HandId, skill: number): number => {
      let n = 0;
      for (const a of 'aeinrtov') for (const b of 'aemnorsu') {
        const k = joined(a + b, hand, skill, 10);
        expect(k === 0 || k >= 6, `${hand} ${skill} ${a}${b}: ${k} of 10`).toBe(true);
        if (k) n++;
      }
      return n;
    };
    const [some, most] = [count('plain', 0.5), count('plain', 0.75)];
    expect(some).toBeGreaterThan(20);
    expect(some).toBeLessThan(most);
    expect(count('narrow', 0.5)).toBe([...'aeinrtov'].flatMap((a) => [...'aemnorsu'].map((b) => joinsPair('narrow', a, b))).filter(Boolean).length);
  }, 120000);

  it('a child joins none, whatever hand it will have', () => {
    for (const hand of ['plain', 'narrow', 'hurried', 'school'] as const) for (const p of ['en', 'no', 'll']) expect(joined(p, hand, 0.25), `${hand} ${p}`).toBe(0);
  });

  it('a word stays as wide as it was, or nearly, and every letter is there', () => {
    for (const hand of ['plain', 'narrow', 'hurried', 'school', 'round', 'capitals'] as const) for (const skill of [0, 0.5, 0.75, 1]) {
      const text = 'kjære søster på hjemvei quiz box ABCÆØÅ', [now, was] = ([2, 1] as const).map((flow) => writeText(opts(text, hand, skill, 3, flow)));
      expect(now.lines.join(''), hand).toBe(text.replace(/ /g, ''));
      for (const s of now.strokes) for (const p of s.points) expect(p.every(Number.isFinite), hand).toBe(true);
      if (now.lines.length === was.lines.length) expect((now.box[2] - now.box[0]) / (was.box[2] - was.box[0]), `${hand} ${skill}`).toBeLessThan(1.12);
    }
  });
});

describe('writing of before', () => {
  const TEXT = 'Happy birthday, Quick brown fox\nkjære søster på hjemvei, zebra';
  const print = (hand: HandId | undefined, skill: number) => hashSeed(...[1, 2, 3].flatMap((seed) => writeText({ text: TEXT, skill, seed, handSeed: 7, tool: 'felt', sizeMm: 8, maxWidthMm: 170, align: 'left', letterSpacing: 0, lineSpacing: 1.6, wonkiness: 0.4, colorOf: () => '#222222', flow: 1, hand }).strokes.flatMap((s) => [s.widthMm.toFixed(3), ...s.points.flatMap((p) => p.map((v) => v.toFixed(2)))])));
  it('is the same to the hundredth of a mm (written down before the pairs came)', () => {
    const was: [HandId | undefined, number, number, number, number][] = [
      [undefined, 2148918747, 1238136850, 3773294074, 1223995285],
      ['round', 4133506749, 4234723350, 1815283537, 2051081878],
      ['narrow', 3009634513, 2039267700, 2594478375, 1531344074],
      ['school', 1728598425, 3799147930, 3981574958, 3447736683],
      ['capitals', 2025662694, 4173963159, 3425301226, 2312800280],
      ['hurried', 2939338422, 2937405878, 647428741, 1256000577],
    ];
    for (const [hand, ...sums] of was) expect([0.25, 0.5, 0.75, 1].map((k) => print(hand, k)), hand).toEqual(sums);
  }, 60000);

  it('keeps its mark in a file, new writing has the new one, and an update gives it', () => {
    const p = createProject(), of = (flow: 1 | 2) => { const l = createTextLayer(p, 'Hi'); l.written = { v: 1, tool: 'felt', ...newWriting(p), flow }; return l; };
    expect(newWriting(p).flow).toBe(2);
    const back = unpackProject(packProject({ ...p, layers: [of(1), of(2)] }, [])).project, flows = (q: typeof back) => q.layers.map((l) => l.kind === 'text' && l.written?.flow);
    expect(flows(back)).toEqual([1, 2]);
    expect(olderLook(back).items.map((i) => i.id)).toContain('pens');
    expect(flows(toNewestLook(back))).toEqual([2, 2]);
  });
});
