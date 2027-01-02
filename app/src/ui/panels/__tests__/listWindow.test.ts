/** Which rows of the Layers list are whole, and the blocks of the others (listWindow.ts). */
import { describe, expect, it } from 'vitest';
import { blockHeight, LIST_TOP_PX, MARGIN_ROWS, partsOf, ROW_GAP_PX, ROW_PX, spanOf, type ListPart, type Span } from '../listWindow';
import { readSrc } from './readSources';

const none = new Set<number>();
/** The rows in their order, and how many neighbours a row has before it. */
function laid(parts: ListPart[]): { order: number[]; before: Map<number, number>; whole: Set<number> } {
  const order: number[] = [], before = new Map<number, number>(), whole = new Set<number>();
  let n = 0;
  for (const p of parts) {
    if (p.whole) order.push(p.at), whole.add(p.at), before.set(p.at, n++);
    else {
      for (let i = p.from; i < p.to; i++) order.push(i);
      n += 1 + p.fill;
    }
  }
  return { order, before, whole };
}

describe('the rows that are whole', () => {
  it('are those in sight, with a few on either side, wherever the list is rolled to', () => {
    for (const height of [92, 220, 520])
      for (let top = 0; top <= 150 * ROW_PX - height; top += 7) {
        const s = spanOf(top, height);
        for (let i = 0; i < 150; i++) {
          const y = LIST_TOP_PX + i * ROW_PX, seen = y + ROW_PX - ROW_GAP_PX > top && y < top + height;
          if (seen) expect(i >= s.from && i < s.to, `row ${i} at ${top}`).toBe(true);
        }
        const first = Math.floor((top - LIST_TOP_PX) / ROW_PX);
        expect(s.from).toBeLessThanOrEqual(Math.max(0, first - MARGIN_ROWS));
        // (and not many more: that is what it is for)
        expect(s.to - s.from).toBeLessThanOrEqual(Math.ceil(height / ROW_PX) + 1 + 2 * MARGIN_ROWS + 3);
      }
  });

  it('every row is there once, in its order; a pinned one is whole however far it is', () => {
    for (const n of [0, 1, 7, 16, 17, 150, 156])
      for (const span of [{ from: 0, to: 13 }, { from: 40, to: 54 }, { from: 130, to: 300 }] as Span[])
        for (const pins of [none, new Set([0]), new Set([75, 76, 77, 149]), new Set([-3, 999])]) {
          const { order, whole } = laid(partsOf(n, span, pins));
          expect(order).toEqual(Array.from({ length: n }, (_, i) => i));
          for (let i = 0; i < n; i++) expect(whole.has(i)).toBe((i >= span.from && i < span.to) || pins.has(i));
        }
  });

  it('a row keeps the cut of its paper when the list is rolled (it goes by its place among its neighbours)', () => {
    for (let from = 0; from < 150; from += 2)
      for (const pins of [none, new Set([20]), new Set([99, 101])]) {
        const { before } = laid(partsOf(156, { from, to: from + 14 }, pins));
        for (const [i, n] of before) expect(n % 3, `row ${i}`).toBe(i % 3);
      }
  });

  it('a block keeps its name while the list rolls on and while rows come and go, so its rows are not made anew', () => {
    const blocks = (n: number, from: number, pins = none) => partsOf(n, { from, to: from + 14 }, pins).flatMap((p) => (p.whole ? [] : [p.key]));
    for (let from = 0; from < 140; from += 2) for (const pins of [none, new Set([0, 1, 2]), new Set([3, 5, 7, 9])]) expect(new Set(blocks(156, from, pins)).size).toBe(blocks(156, from, pins).length);
    const top = new Set([0, 1, 2]);
    for (let from = 20; from < 120; from += 2) expect(blocks(156, from, top)).toEqual(['between0', 'below']);
    expect(blocks(156, 0, top)).toEqual(['below']);
    // (a group of 15 is folded, far below)
    expect(blocks(141, 40, top)).toEqual(blocks(156, 40, top));
  });

  it('the numbers are those of the styles', async () => {
    const tree = (await readSrc('ui/panels/layersTree.css')).replace(/\/\*[\s\S]*?\*\//g, ''), panels = await readSrc('ui/panels/panels.css');
    const of = (css: string, sel: string): string => css.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';
    expect(of(tree, '.lp-tree .lp-row')).toMatch(new RegExp(`(^|[;\\s])height: ${ROW_PX - ROW_GAP_PX}px`));
    expect(of(tree, '.lp-tree .lp-far')).toMatch(new RegExp(`(^|[;\\s])height: ${ROW_PX - ROW_GAP_PX}px; margin-bottom: ${ROW_GAP_PX}px`));
    expect(of(tree, '.lp-tree')).toMatch(new RegExp(`gap: ${ROW_GAP_PX}px`));
    // (what the browser passes over was empty for a picture when it came near, and no screen reader was told of it)
    expect(tree).not.toMatch(/content-visibility/);
    expect(panels).toMatch(new RegExp(`\\.lp-list \\{[^}]*padding: ${LIST_TOP_PX}px `));
    expect(blockHeight(1)).toBe(ROW_PX - ROW_GAP_PX);
    expect(blockHeight(16)).toBe(16 * ROW_PX - ROW_GAP_PX);
  });

  it('a row far from sight has nothing that the browser paints in a step of its own: a strip that comes into sight would be missing longer', async () => {
    const tree = (await readSrc('ui/panels/layersTree.css')).replace(/\/\*[\s\S]*?\*\//g, ''), far = [...tree.matchAll(/([^{}]*\.lp-far[^{}]*)\{([^}]*)\}/g)];
    expect(far.length).toBeGreaterThan(4);
    for (const [, sel, rule] of far) {
      for (const [, name, value] of rule.matchAll(/(?:^|;)\s*([a-z-]+)\s*:\s*([^;]+)/g)) {
        expect(['overflow', 'transform', 'filter', 'clip-path', 'mix-blend-mode', 'mask'], `${sel.trim()}: ${name}`).not.toContain(name);
        if (name === 'opacity') expect(+value, sel).toBe(1);
        if (name === 'position') expect(value.trim(), sel).toBe('static');
      }
    }
  });
});
