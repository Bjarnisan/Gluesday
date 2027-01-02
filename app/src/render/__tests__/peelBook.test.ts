import { describe, expect, it } from 'vitest';
import { bakePeelMarks, foreseeMarks, PeelBook, peelReachMm, peelStats } from '../peelBake';
import type { PeelMark } from '../../model/types';

const W = 100, H = 70;
let s = 3;
const rnd = (): number => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const KINDS: PeelMark['kind'][] = ['fibre-tear', 'residue', 'scar'];
const GLUES: PeelMark['glue'][] = ['pva', 'hot-glue', 'glue-stick', 'tape-corners'];
const mark = (o: Partial<PeelMark> = {}): PeelMark => ({
  x: W * rnd(), y: H * rnd(), rotation: 6 * rnd(), w: 6 + 20 * rnd(), h: 5 + 15 * rnd(), kind: KINDS[Math.floor(3 * rnd())], strength: rnd() < 0.1 ? 0 : 0.2 + 0.8 * rnd(),
  seed: Math.floor(1e6 * rnd()), glue: GLUES[Math.floor(4 * rnd())], layerId: `L${Math.floor(3 * rnd())}`, skill: rnd(), ...o,
});
function unlike(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return -1;
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}
const NEUTRAL = [0, 0, 128, 0];

/** The map of these marks made from nothing: once for each list of them, however often undo and redo come back to it. */
const known = new WeakMap<readonly PeelMark[], ReturnType<typeof bakePeelMarks>>();
function fromNothing(marks: readonly PeelMark[]): ReturnType<typeof bakePeelMarks> {
  if (!known.has(marks)) known.set(marks, bakePeelMarks(marks, W, H));
  return known.get(marks)!;
}

/** The kept map after one more step is the one made from nothing, and what changed lies inside the box it names. */
function step(book: PeelBook, shown: { data: Uint8Array | null }, marks: readonly PeelMark[]): 'all' | 'part' | 'same' {
  const { bake, changed } = book.to(marks, W, H), fresh = fromNothing(marks);
  expect(bake === null).toBe(fresh === null);
  if (!bake || !fresh) return (shown.data = null), 'same';
  expect(unlike(bake.data, fresh.data)).toBe(0);
  // (what a texture would hold that took over only the named part)
  if (changed === 'all' || !shown.data) shown.data = bake.data.slice();
  else if (changed) for (let y = changed[1]; y < changed[3]; y++) shown.data.set(bake.data.subarray((y * bake.width + changed[0]) * 4, (y * bake.width + changed[2]) * 4), (y * bake.width + changed[0]) * 4);
  expect(unlike(shown.data, fresh.data)).toBe(0);
  return changed === 'all' ? 'all' : changed ? 'part' : 'same';
}

describe('PeelBook', () => {
  it('gives the bytes of a new map after any row of adding, undo and redo', () => {
    const book = new PeelBook(), shown = { data: null as Uint8Array | null };
    let marks: PeelMark[] = [], done: PeelMark[][] = [marks], at = 0, part = 0;
    for (let i = 0; i < 30; i++) {
      const r = rnd();
      if (r < 0.55 || at === 0) {
        marks = [...marks, ...Array.from({ length: 1 + Math.floor(3 * rnd()) }, () => mark())];
        done = [...done.slice(0, ++at), marks];
      } else if (r < 0.8) marks = done[(at = Math.max(0, at - 1 - Math.floor(2 * rnd())))];
      else marks = done[(at = Math.min(done.length - 1, at + 1))];
      if (step(book, shown, marks) === 'part') part++;
    }
    expect(part).toBeGreaterThan(15);
  }, 60000);

  it('gives the same bytes when the mark was made ready ahead, all of it or a part, or another one was', async () => {
    for (const glue of [...GLUES, 'foam-pads'] as PeelMark['glue'][])
      for (const wait of [0, 5, 400]) {
        const book = new PeelBook(), shown = { data: null as Uint8Array | null }, before = [mark({ glue, layerId: 'T' }), mark()];
        step(book, shown, before);
        const coming = [mark({ glue, layerId: 'T', strength: 0.9 }), mark({ glue, layerId: 'T', strength: 0.7 })];
        foreseeMarks(coming, before, W, H);
        await new Promise((ok) => setTimeout(ok, wait));
        // (the edit makes its own marks, alike but not the same objects; the third is one nobody saw coming)
        step(book, shown, [...before, ...(JSON.parse(JSON.stringify(coming)) as PeelMark[]), mark({ strength: 0.8 })]);
        foreseeMarks([], [], W, H);
      }
  }, 60000);

  it('makes the other corners of the same piece again when one more strip comes off', () => {
    const c = (x: number, y: number): PeelMark => mark({ x, y, glue: 'tape-corners', kind: 'residue', layerId: 'T', strength: 0.9, w: 8, h: 5 });
    const book = new PeelBook(), shown = { data: null as Uint8Array | null }, a = c(20, 20), b = c(60, 20), d = c(60, 50);
    step(book, shown, [a]);
    step(book, shown, [a, mark({ glue: 'pva' }), b]);
    step(book, shown, [a, b, d]);
    step(book, shown, [a]);
  });

  it('starts again for another size, another order or no marks', () => {
    const book = new PeelBook(), shown = { data: null as Uint8Array | null }, a = mark({ strength: 0.9, glue: 'pva' }), b = mark({ strength: 0.9, glue: 'pva' });
    step(book, shown, [a, b]);
    step(book, shown, [b, a]);
    step(book, shown, []);
    step(book, shown, [b]);
    const { bake, changed } = book.to([b], W + 10, H);
    expect(changed).toBe('all');
    expect(unlike(bake!.data, bakePeelMarks([b], W + 10, H)!.data)).toBe(0);
  });

  it('works out a mark once: another book takes over the map, and undo and redo find it again', () => {
    const one = new PeelBook(), two = new PeelBook(), three = new PeelBook(), a = { data: null as Uint8Array | null }, b = { ...a }, c = { ...a };
    const marks = Array.from({ length: 17 }, () => mark({ strength: 0.8 }));
    step(one, a, marks);
    const n = peelStats.sampled;
    expect(step(two, b, marks)).toBe('all');
    // (each goes on by itself: what one takes back stays in the other)
    step(two, b, marks.slice(0, 11));
    step(one, a, marks);
    step(two, b, marks);
    // (a book with some of them, and one of a card with other marks before these)
    step(three, c, marks.slice(0, 5));
    step(three, c, marks);
    expect(peelStats.sampled).toBe(n);
    step(two, b, [...marks, mark({ strength: 0.8, glue: 'pva' })]);
    expect(peelStats.sampled).toBe(n + 1);
    step(three, c, [mark({ strength: 0.8, glue: 'pva' }), ...marks]);
    step(one, a, marks);
  }, 60000);

  it('keeps no more of the marks than its room', () => {
    const book = new PeelBook();
    let marks: PeelMark[] = [], most = 0;
    for (let i = 0; i < 60; i++) (marks = [...marks, mark({ strength: 0.9, w: 60, h: 50, glue: 'pva' })]), book.to(marks, W, H), (most = Math.max(most, peelStats.bytes));
    expect(most).toBeGreaterThan(8 * 1024 * 1024);
    expect(most).toBeLessThanOrEqual(32 * 1024 * 1024);
    expect(unlike(book.to(marks, W, H).bake!.data, bakePeelMarks(marks, W, H)!.data)).toBe(0);
  }, 60000);

  it('a mark is never seen further away than its reach says', () => {
    for (let i = 0; i < 24; i++) {
      const p = mark({ x: W / 2, y: H / 2, strength: 1 }), bk = bakePeelMarks([p], W, H);
      if (!bk) continue;
      const r = peelReachMm(p) * bk.pxPerMm + 1;
      let far = 0;
      for (let y = 0; y < bk.height; y++) for (let x = 0; x < bk.width; x++) if (NEUTRAL.some((v, k) => bk.data[(y * bk.width + x) * 4 + k] !== v)) far = Math.max(far, Math.abs(x - p.x * bk.pxPerMm), Math.abs(y - p.y * bk.pxPerMm));
      expect(far).toBeLessThanOrEqual(r);
    }
  });
});
