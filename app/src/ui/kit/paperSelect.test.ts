/**
 * PaperSelect (UI-11): keyboard index maths, type-ahead, placement, source-level wiring, and contrast of its paper in all six themes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readSrc } from '../panels/__tests__/readSources';
import { UI_THEMES } from '../theme/themes';
import { listboxTarget, menuPlacement, PAPER_SELECT_ROW, typeahead } from './PaperSelect';
import { EXIT_MS } from './useExit';

function parse(c: string): [number, number, number, number] {
  let m = /^#([0-9a-f]{6})$/i.exec(c.trim());
  if (m) {
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(c.trim());
  if (!m) throw new Error(`unparsed colour ${c}`);
  const p = m[1].split(',').map((x) => parseFloat(x));
  return [p[0], p[1], p[2], p[3] ?? 1];
}
function blend(top: string, under: string): string {
  const [r, g, b, a] = parse(top);
  const [ur, ug, ub] = parse(under);
  const h = (x: number, y: number) => Math.round(x * a + y * (1 - a)).toString(16).padStart(2, '0');
  return `#${h(r, ur)}${h(g, ug)}${h(b, ub)}`;
}
function lum(hex: string): number {
  const [r, g, b] = parse(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe('listboxTarget (arrows, Home, End)', () => {
  it('steps without wrapping, clamps at the ends', () => {
    expect(listboxTarget('ArrowDown', 0, 4)).toBe(1);
    expect(listboxTarget('ArrowDown', 3, 4)).toBe(3);
    expect(listboxTarget('ArrowUp', 2, 4)).toBe(1);
    expect(listboxTarget('ArrowUp', 0, 4)).toBe(0);
  });
  it('Home and End jump; other keys and empty lists give null', () => {
    expect(listboxTarget('Home', 2, 4)).toBe(0);
    expect(listboxTarget('End', 0, 4)).toBe(3);
    expect(listboxTarget('x', 0, 4)).toBeNull();
    expect(listboxTarget('ArrowDown', 0, 0)).toBeNull();
  });
  it('an out-of-range current row is clamped', () => {
    expect(listboxTarget('ArrowDown', 99, 3)).toBe(2);
    expect(listboxTarget('ArrowUp', -5, 3)).toBe(0);
  });
});

describe('typeahead', () => {
  const L = ['Off', '20 steps', '50 steps', '100 steps', '150 steps', 'Fifty'];
  it('a first letter goes to the next row that starts with it, wrapping', () => {
    expect(typeahead(L, 0, '', 'f')).toEqual({ prefix: 'f', index: 5 });
    expect(typeahead(L, 5, '', 'o')).toEqual({ prefix: 'o', index: 0 });
  });
  it('the same letter again cycles', () => {
    const a = typeahead(['Apple', 'Avocado', 'Banana'], 2, '', 'a');
    expect(a.index).toBe(0);
    const b = typeahead(['Apple', 'Avocado', 'Banana'], a.index, a.prefix, 'a');
    expect(b.index).toBe(1);
  });
  it('a longer prefix stays on a row it still matches, else finds the next', () => {
    const L2 = ['Fan', 'Fog', 'Fox'];
    const a = typeahead(L2, 0, '', 'f');
    expect(a.index).toBe(1);
    const b = typeahead(L2, a.index, a.prefix, 'o');
    expect(b).toEqual({ prefix: 'fo', index: 1 });
    expect(typeahead(L2, b.index, b.prefix, 'x').index).toBe(2);
  });
  it('no match gives -1; case is ignored; empty list is safe', () => {
    expect(typeahead(L, 0, '', 'z').index).toBe(-1);
    expect(typeahead(L, 0, '', 'O').index).toBe(0 + (L[0].toLowerCase().startsWith('o') ? 0 : -1));
    expect(typeahead([], 0, '', 'a').index).toBe(-1);
  });
});

describe('menuPlacement (inside the viewport)', () => {
  const btn = { left: 100, top: 100, bottom: 134, width: 160 };
  it('opens below when it fits', () => {
    const p = menuPlacement(btn, 200, 1000, 800);
    expect(p.top).toBe(138);
    expect(p.maxHeight).toBe(200);
  });
  it('flips above when there is more room there', () => {
    const p = menuPlacement({ left: 100, top: 700, bottom: 734, width: 160 }, 400, 1000, 800);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(700);
    expect(p.top).toBeGreaterThanOrEqual(8);
  });
  it('is clamped into the viewport and scrolls when too tall', () => {
    const p = menuPlacement({ left: 950, top: 10, bottom: 44, width: 160 }, 5000, 1000, 600);
    expect(p.left + p.width).toBeLessThanOrEqual(992);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(600 - 8);
    expect(p.maxHeight).toBeGreaterThanOrEqual(PAPER_SELECT_ROW);
  });
});

describe('source-level wiring', () => {
  let tsx = '';
  let css = '';
  let paper = '';
  let index = '';
  let history = '';
  beforeAll(async () => {
    tsx = await readSrc('ui/kit/PaperSelect.tsx');
    css = await readSrc('ui/kit/kit.css');
    paper = await readSrc('ui/kit/paper.css');
    index = await readSrc('ui/kit/index.tsx');
    history = await readSrc('ui/panels/HistoryPanel.tsx');
  });
  it('is a listbox with options, active descendant, expanded state and the 140 ms exit', () => {
    for (const s of ['role="listbox"', 'role="option"', 'aria-activedescendant', 'aria-expanded', 'aria-haspopup="listbox"', 'useExit(open)', 'setClosing(']) expect(tsx).toContain(s);
    expect(EXIT_MS).toBe(140);
  });
  it('handles Up/Down/Home/End/Enter/Escape/Tab and outside clicks', () => {
    for (const s of ["'Escape'", "'Enter'", "'Tab'", "'ArrowDown'", 'listboxTarget', 'typeahead(', "'pointerdown'"]) expect(tsx).toContain(s);
  });
  it('Alt+Down is not hidden from the menu bar, which else takes the released Alt for a tap and opens File', () => {
    expect(tsx).toMatch(/if \(!e\.altKey\) e\.stopPropagation\(\);\s*openAt\(picked\);/);
    expect(tsx).toMatch(/e\.altKey && e\.key === 'ArrowUp'/);
  });
  it('the kit index re-exports it', () => expect(index).toContain("export { PaperSelect, type PaperSelectOption } from './PaperSelect';"));
  it('the History panel uses it, with its old label and no native select', () => {
    expect(history).toContain('<PaperSelect');
    expect(history).toContain('ariaLabel="Saved cards keep"');
    expect(history).not.toContain('<select');
  });
  const rule = (sel: string) => {
    const i = css.lastIndexOf(`\n${sel} {`) + 1;
    if (i <= 0) throw new Error(`no rule ${sel}`);
    return css.slice(i, css.indexOf('}', i));
  };
  it('the CSS uses the chip tokens, 44 px rows, a focus ring, and respects reduced motion', () => {
    expect(rule('.pk-psel-btn')).toContain('--chip-paper: var(--ui-chip)');
    expect(rule('.pk-psel-btn')).toContain('var(--ui-chip-ink)');
    expect(rule('.pk-psel-opt')).toContain('min-height: 44px');
    // its paper and its focus stitches are the kit's (paper.css), shared with every button
    expect(paper).toMatch(/\.pk-psel-btn[^{]*\)::before \{[^}]*background-color: var\(--chip-paper\)/);
    expect(paper).toMatch(/\.pk-psel-btn[^{]*\):focus-visible \{[^}]*var\(--ui-focus\)/);
    const rm = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toMatch(/\.pk-psel-pop,[\s\S]*?animation: none/);
  });
});

describe('contrast in all six themes (>= 4.5:1)', () => {
  it('there are six themes', () => expect(UI_THEMES).toHaveLength(6));
  for (const t of UI_THEMES) {
    it(`${t.id}: button text (chip ink on chip paper)`, () => {
      expect(ratio(t.colors.chipInk, t.colors.chip)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${t.id}: highlighted row (chip ink on the highlighter over chip paper)`, () => {
      expect(ratio(t.colors.chipInk, blend(t.colors.highlight, t.colors.chip))).toBeGreaterThanOrEqual(4.5);
    });
  }
});
