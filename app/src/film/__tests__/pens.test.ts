/** Writing in several colours in the making-of film: one pen after the other (film/pens.ts). */
import { describe, expect, it } from 'vitest';
import { writeJob } from '../../build/written';
import { layWrite } from '../../build/inkRun';
import { createProject, createTextLayer } from '../../model/factory';
import { WRITTEN_BLOCK } from '../../model/newMarks';
import type { Project, TextLayer } from '../../model/types';
import { CHANGES_MOST, changing, pensOf, picturesOf, turnsOf } from '../pens';
import { FPS, filmScript, LONG_SECONDS, filmSeconds, penFrames, poseCost, traceFrames } from '../plan';

const RED = '#c8202c', GREEN = '#1f7a4d', BLUE = '#1d4e89';
function card(text: string, more: Partial<TextLayer> = {}, block = true): { p: Project; l: TextLayer } {
  const p = createProject({ presetId: '5x7-portrait' }), l = createTextLayer(p, text);
  Object.assign(l, { seed: 99, sizeMm: block ? 30 : 9, colorMode: 'alternate', palette: [RED, GREEN, BLUE], written: { v: 1, tool: 'crayon', e: 4, flow: 2, bite: 1, ...(block ? { block: WRITTEN_BLOCK } : {}) } }, more);
  l.transform = { ...l.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2 };
  return { p: { ...p, layers: [l] }, l };
}
const laid = (p: Project, l: TextLayer, skill = 0.25) => layWrite(writeJob(p, l, skill, 6)).strokes;

describe('one pen after the other', () => {
  it('writes everything of one colour before the next pen is taken, as few pens as there are colours', () => {
    const { p, l } = card("HAPPY\nMOTHER'S\nDAY ♥"), strokes = laid(p, l), turns = turnsOf(strokes);
    // (in reading order the pen would be changed far more often)
    expect(strokes.filter((s, i) => i && s.color !== strokes[i - 1].color).length).toBeGreaterThan(6);
    expect(turns).toHaveLength(3);
    for (const t of turns) expect(new Set(t.strokes.map((i) => strokes[i].color))).toEqual(new Set([t.colour]));
    expect(turns[0].strokes[0]).toBe(0);
  });

  it('leaves the letters as they are: every stroke once, in its own order within a colour, and the card of the last picture is the card itself', () => {
    const { p, l } = card("HAPPY\nMOTHER'S\nDAY ♥"), strokes = laid(p, l), was = JSON.stringify(strokes), turns = turnsOf(strokes), order = turns.flatMap((t) => t.strokes);
    expect([...order].sort((a, b) => a - b)).toEqual(strokes.map((_, i) => i));
    for (const t of turns) expect(t.strokes).toEqual([...t.strokes].sort((a, b) => a - b));
    expect(JSON.stringify(strokes)).toBe(was);
    expect(JSON.stringify(laid(p, l))).toBe(was);
    const film = filmScript([{ ...p, layers: [] }, p]);
    expect(film.state(new Set([l.id]), new Set(), new Set()).layers).toEqual(p.layers);
  });

  it('finishes what a pen writes before the hand leaves with it, and comes back with the next', () => {
    const inks = [RED, RED, GREEN, BLUE, BLUE], lengths = [30, 50, 5, 40, 75], ends = [30, 80, 85, 125, 200];
    const pictures = picturesOf(lengths, inks, 20, 8);
    expect(pictures).toHaveLength(28);
    const away = pictures.filter((q) => 'to' in q);
    expect(away.map((q) => [q.left, q.to])).toEqual([...Array(4).fill([80, 2]), ...Array(4).fill([85, 3])]);
    for (const q of pictures) if ('on' in q) expect(q.left <= ends[q.on] + 1e-6 && q.left > (ends[q.on - 1] ?? 0)).toBe(true);
    // never back, and all of it in the last
    pictures.forEach((q, i) => i && expect(q.left).toBeGreaterThanOrEqual(pictures[i - 1].left - 1e-6));
    expect(pictures.at(-1)!.left).toBeCloseTo(200);
    const way = Array.from({ length: 4 }, (_, j) => changing(j, 4));
    expect(way.map((w) => w.next)).toEqual([false, false, true, true]);
    expect(way[1].away).toBeGreaterThan(way[0].away);
    expect(way[3].away).toBeLessThan(way[2].away);
  });

  it('writing of one colour is filmed as it was', () => {
    expect(picturesOf([30, 50, 20], [RED, RED, RED], 10, 0)).toEqual(Array.from({ length: 10 }, (_, i) => ({ left: 10 * (i + 1), on: i < 3 ? 0 : i < 8 ? 1 : 2 })));
    for (const more of [{ colorMode: 'single' as const }, { palette: [RED] }, { letterColors: Array(20).fill(BLUE) }]) expect(penFrames(card('HI MUM', more).l)).toBe(0);
  });
});

describe('the length of the film', () => {
  it('a good second for all changes together, however many the colours', () => {
    const many = Array.from({ length: 26 }, (_, i) => `#${(0x101010 + i * 0x070503).toString(16)}`), { p, l } = card('ABCDEFGHIJKLMNOPQRSTUVWXYZ', { letterColors: many });
    const strokes = laid(p, l), turns = turnsOf(strokes);
    expect(turns).toHaveLength(26);
    expect(penFrames(l)).toBe(CHANGES_MOST);
    const inks = turns.flatMap((t) => t.strokes.map(() => t.colour)), pictures = picturesOf(inks.map(() => 1), inks, traceFrames(l), penFrames(l));
    expect(pictures).toHaveLength(traceFrames(l) + CHANGES_MOST);
    expect((traceFrames(l) + CHANGES_MOST) / FPS).toBeLessThanOrEqual(3.5);
    // (a card full of them still fits into the longest film)
    const all = Array.from({ length: 30 }, (_, i) => ({ ...l, id: `t${i}` })), steps = Array.from({ length: 31 }, (_, n) => ({ ...p, layers: all.slice(0, n) }));
    expect(filmSeconds(filmScript(steps))).toBeLessThanOrEqual(LONG_SECONDS);
  });

  it('the script counts at least as many pens as are taken, so the time left is never too short', () => {
    for (const block of [true, false]) for (const text of ['A', 'HI', "HAPPY\nMOTHER'S\nDAY ♥", 'straße …', 'to Mum and Dad'])
      for (const letterColors of [[], [BLUE], [null, '#123456', null], Array(12).fill(GREEN)] as (string | null)[][]) for (const colorMode of ['single', 'alternate'] as const) {
        const { p, l } = card(text, { letterColors, colorMode } as Partial<TextLayer>, block), turns = turnsOf(laid(p, l)).length;
        expect(pensOf(l), `${text} ${letterColors} ${colorMode} ${block}`).toBeGreaterThanOrEqual(turns);
      }
    const { l } = card("HAPPY\nMOTHER'S\nDAY ♥");
    expect(poseCost({ kind: 'add', style: 'full', ids: [l.id] }, l)).toBe(traceFrames(l) + 2 + 8);
    expect(poseCost({ kind: 'add', style: 'short', ids: [l.id] }, l)).toBe(7);
  });
});
