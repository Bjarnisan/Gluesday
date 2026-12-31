import { describe, expect, it } from 'vitest';
import { MatDoc } from './MatDoc';

/** A MatDoc without a real picture (only its size matters for the selection logic). */
function doc(W = 64, H = 48): MatDoc {
  const Ctor = MatDoc as unknown as new (id: string, name: string, bmp: { width: number; height: number }) => MatDoc;
  return new Ctor('a_test', 'test.png', { width: W, height: H });
}

function rect(d: MatDoc, x0: number, y0: number, x1: number, y1: number): Uint8Array {
  const s = new Uint8Array(d.W * d.H);
  for (let y = y0; y < y1; y++) s.fill(255, y * d.W + x0, y * d.W + x1);
  return s;
}

const count = (m: Uint8Array) => m.reduce((n, v) => n + (v >= 128 ? 1 : 0), 0);

describe('MatDoc selections', () => {
  it('adds / subtracts with a local dirty rect and undoes / redoes them', () => {
    const d = doc();
    const seen: unknown[] = [];
    d.subscribe((r) => seen.push(r));
    d.applySelection(rect(d, 2, 2, 10, 10), 'add', 'Magic wand', { x0: 2, y0: 2, x1: 10, y1: 10 });
    expect(count(d.mask.data)).toBe(64);
    expect(seen.at(-1)).toEqual({ x0: 2, y0: 2, x1: 10, y1: 10 });
    d.applySelection(rect(d, 4, 4, 6, 6), 'subtract', 'Magic wand', { x0: 4, y0: 4, x1: 6, y1: 6 });
    expect(count(d.mask.data)).toBe(60);
    expect(d.undo()).toBe(true);
    expect(count(d.mask.data)).toBe(64);
    expect(d.redo()).toBe(true);
    expect(count(d.mask.data)).toBe(60);
  });

  it('an empty wand result changes nothing: no undo step, redo history and AI session kept', () => {
    const d = doc();
    d.applySelection(rect(d, 2, 2, 10, 10), 'add', 'Magic wand', { x0: 2, y0: 2, x1: 10, y1: 10 });
    d.undo();
    expect(d.canRedo).toBe(true);
    const s = d.startSession('add');
    d.applySelection(new Uint8Array(d.W * d.H), 'add', 'Magic wand', null);
    expect(d.canUndo).toBe(false);
    expect(d.canRedo).toBe(true);
    expect(d.session).toBe(s);
  });

  it('picks text-prompt instances one, several or all', () => {
    const d = doc();
    d.startSession('add');
    const a = rect(d, 0, 0, 4, 4), b = rect(d, 10, 10, 12, 12);
    const union = a.map((v, i) => Math.max(v, b[i]));
    d.setCandidates([union, a, b], [0.9, 0.9, 0.8], 0, { union: true, labels: ['gift', 'gift'] });
    expect(count(d.mask.data)).toBe(20);
    d.toggleInstance(2);
    expect(count(d.mask.data)).toBe(4);
    expect(d.isPicked(2) && !d.isPicked(1) && !d.isPicked(0)).toBe(true);
    d.toggleInstance(1); // both picked = all of them
    expect(d.session?.picked).toEqual([]);
    expect(d.isPicked(0)).toBe(true);
    expect(count(d.mask.data)).toBe(20);
  });

  it('moves a kept item up or down (one undo step), leaving the selection alone', () => {
    const d = doc();
    for (const n of [4, 2, 5]) {
      d.applySelection(rect(d, 0, 0, n, n), 'add', 'Brush', { x0: 0, y0: 0, x1: n, y1: n });
      d.keepItem();
    }
    d.applySelection(rect(d, 10, 10, 13, 13), 'add', 'Brush', { x0: 10, y0: 10, x1: 13, y1: 13 });
    d.moveItem(0, 2);
    expect(d.pieces().map(count)).toEqual([4, 25, 16, 9]); // the selection stays on top of them all
    d.moveItem(2, 2);
    d.moveItem(2, 3);
    d.moveItem(5, 0);
    d.undo(); // the only step those three calls made is the first move
    expect(d.items.map(count)).toEqual([16, 4, 25]);
    expect(count(d.mask.data)).toBe(9);
    d.redo();
    expect(d.items.map(count)).toEqual([4, 25, 16]);
  });

  it('a kept item that is changed keeps its place, whatever happens to the others meanwhile', () => {
    const three = () => {
      const d = doc();
      for (const n of [2, 3, 4]) {
        d.applySelection(rect(d, 0, 0, n, n), 'add', 'Brush', { x0: 0, y0: 0, x1: n, y1: n });
        d.keepItem();
      }
      return d;
    };
    const order = (d: MatDoc) => d.pieces().map(count);
    const grow = (d: MatDoc) => d.applySelection(rect(d, 10, 10, 11, 11), 'add', 'Brush', { x0: 10, y0: 10, x1: 11, y1: 11 });
    for (const i of [0, 1, 2]) {
      const d = three(), want = [4, 9, 16].map((n, j) => (j === i ? n + 1 : n));
      d.editItem(i);
      grow(d);
      expect(order(d)).toEqual(want); // cut out like this, or kept first
      expect(d.items.map((_, j) => d.numberOf(j))).toEqual([1, 2, 3].filter((n) => n !== i + 1));
      d.keepItem();
      expect(d.items.map(count)).toEqual(want);
      expect(d.home).toBeNull();
      grow(d);
      d.keepItem();
      expect(order(d)).toEqual([...want, 1]); // the next new one is on top
      d.undo();
      d.undo();
      d.undo();
      expect([d.home, ...order(d)]).toEqual([i, ...want]);
    }
    // from one to the next: each goes back where it was
    const d = three();
    d.editItem(0);
    d.editItem(1); // (the third)
    expect([d.home, ...order(d)]).toEqual([2, 4, 9, 16]);
    d.editItem(0);
    expect([d.home, ...order(d)]).toEqual([0, 4, 9, 16]);
    // the others are moved round it, and taken away
    const m = three();
    m.editItem(1);
    m.moveItem(0, 1);
    expect(order(m)).toEqual([9, 16, 4]);
    m.moveItem(1, 0);
    expect(order(m)).toEqual([4, 9, 16]);
    m.removeItem(0);
    expect(order(m)).toEqual([9, 16]);
  });

  it('keeps items, changes and removes them, one undo step each; pieces() = the items, then the selection', () => {
    const d = doc();
    expect(d.keepItem()).toBe(false); // nothing selected: nothing to keep
    d.applySelection(rect(d, 0, 0, 4, 4), 'add', 'Brush', { x0: 0, y0: 0, x1: 4, y1: 4 });
    expect(d.keepItem()).toBe(true);
    expect(d.items.length).toBe(1);
    expect(d.isEmpty()).toBe(true); // the next selection starts empty
    d.applySelection(rect(d, 10, 10, 12, 12), 'add', 'Brush', { x0: 10, y0: 10, x1: 12, y1: 12 });
    d.keepItem();
    d.applySelection(rect(d, 20, 20, 25, 25), 'add', 'Brush', { x0: 20, y0: 20, x1: 25, y1: 25 });
    expect(d.pieces().map(count)).toEqual([16, 4, 25]);
    // change item 0: it becomes the selection, and what was selected is kept where it was, on top
    d.editItem(0);
    expect(count(d.mask.data)).toBe(16);
    expect(d.items.map(count)).toEqual([4, 25]);
    expect(d.pieces().map(count)).toEqual([16, 4, 25]);
    d.removeItem(1);
    expect(d.items.map(count)).toEqual([4]);
    // undo walks back one step at a time
    d.undo();
    expect(d.items.map(count)).toEqual([4, 25]);
    d.undo();
    expect(d.items.map(count)).toEqual([16, 4]);
    expect(count(d.mask.data)).toBe(25);
    d.undo(); // the brush
    d.undo(); // the second keep
    expect(d.items.map(count)).toEqual([16]);
    expect(count(d.mask.data)).toBe(4);
    d.redo();
    expect(d.items.map(count)).toEqual([16, 4]);
    // editing with nothing selected takes the item out of the list
    d.mask.data.fill(0);
    d.editItem(1);
    expect(d.items.map(count)).toEqual([16]);
    expect(count(d.mask.data)).toBe(4);
    expect(d.pieces().length).toBe(2);
  });
});
