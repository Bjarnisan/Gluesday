/**
 * Kit keyboard and screen-reader behaviour: label text of element labels, spoken slider values, the radio-group
 * keys of ChoiceChips, the focus trap of Dialog, the keys of the colour popover, named tab lists, IconButton tabIndex.
 * There is no DOM in the test environment: the key logic is in plain functions (tested here with stand-in elements)
 * and the markup the components give is read with renderToStaticMarkup.
 */
import { describe, expect, it, vi } from 'vitest';
import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChoiceChips, Dialog, IconButton, Slider, Tabs, chipsKeyDown, radioTarget, spokenValue, swatchTarget, textOf, trapTabTarget } from './index';

const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => {};
/** An element whose label text is its 	ext prop (like the panels' override label). */
const Named = (p: { text: string }) => <span>{p.text}</span>;

describe('textOf (labels made of elements)', () => {
  it('reads strings, numbers and arrays as before', () => {
    expect(textOf('Skill')).toBe('Skill');
    expect(textOf(3)).toBe('3');
    expect(textOf(['Skill', ' ', 4])).toBe('Skill 4');
    expect(textOf(null)).toBe('');
    expect(textOf(false)).toBe('');
  });

  it('reads the `text` prop of an element, else what it wraps, and skips what is aria-hidden', () => {
    expect(textOf(<Named text="Skill" />)).toBe('Skill');
    expect(textOf(<span>Roughness</span>)).toBe('Roughness');
    expect(textOf(<span>Wrinkles<b aria-hidden>↺</b></span>)).toBe('Wrinkles');
    expect(textOf(<span>Age<b aria-hidden="false">!</b></span>)).toBe('Age!');
    expect(textOf(['Mess', <i key="a">y</i>])).toBe('Messy');
    expect(textOf(<span />)).toBe('');
  });
});

describe('spokenValue', () => {
  it('says the unit signs in words', () => {
    expect(spokenValue('40%')).toBe('40 percent');
    expect(spokenValue('+12%')).toBe('+12 percent');
    expect(spokenValue('2.5 mm')).toBe('2.5 millimetres');
    expect(spokenValue('0.5mm')).toBe('0.5 millimetres');
    expect(spokenValue('3×')).toBe('3 times');
    expect(spokenValue('6 × 6')).toBe('6 times 6');
    expect(spokenValue('45°')).toBe('45 degrees');
    expect(spokenValue('120')).toBe('120');
    expect(spokenValue('Hmm')).toBe('Hmm');
  });
});

describe('Slider names and spoken values', () => {
  const base = { value: 0.4, min: 0, max: 1, onChange: noop, fx: 'skill' } as const;
  it('an element label still names the range input', () => {
    expect(html(<Slider {...base} label={<Named text="Skill" />} />)).toContain('aria-label="Skill"');
    expect(html(<Slider {...base} label={['Skill', <b key="x" aria-hidden>↺</b>]} />)).toContain('aria-label="Skill"');
  });

  it('ariaLabel wins over the label text', () => {
    expect(html(<Slider {...base} label={<img alt="" />} ariaLabel="Light strength" />)).toContain('aria-label="Light strength"');
  });

  it('the spoken value is the shown value in words unless valueText says otherwise', () => {
    expect(html(<Slider {...base} label="Amount" format={(v) => `${Math.round(v * 100)}%`} />)).toContain('aria-valuetext="40 percent"');
    expect(html(<Slider {...base} label="Size" format={(v) => `${v} mm`} />)).toContain('aria-valuetext="0.4 millimetres"');
    expect(html(<Slider {...base} label="Amount" format={(v) => `${Math.round(v * 100)}%`} valueText={() => 'mixed values'} />)).toContain('aria-valuetext="mixed values"');
  });
});

describe('ChoiceChips as a radio group', () => {
  const options = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
    { value: 'c', label: 'C' },
  ];

  it('is named by ariaLabel; only the picked chip is a Tab stop', () => {
    const h = html(<ChoiceChips value="b" options={options} onChange={noop} ariaLabel="Kind of tape" />);
    expect(h).toContain('role="radiogroup" aria-label="Kind of tape"');
    expect(h.match(/tabindex="0"/g)).toHaveLength(1);
    expect(h.match(/tabindex="-1"/g)).toHaveLength(2);
    expect(/aria-checked="true" tabindex="0"/.test(h)).toBe(true);
    expect(/aria-checked="false" tabindex="-1"/.test(h)).toBe(true);
  });

  it('with nothing picked the first chip is the Tab stop; without ariaLabel the attribute is left out', () => {
    const h = html(<ChoiceChips value={'' as 'a'} options={options} onChange={noop} />);
    expect(h).not.toContain('aria-label');
    expect(h.indexOf('tabindex="0"')).toBeLessThan(h.indexOf('tabindex="-1"'));
    expect(h.match(/tabindex="0"/g)).toHaveLength(1);
    expect(h).not.toContain('aria-checked="true"');
  });

  it('radioTarget: arrows step and wrap, Home and End jump, other keys do nothing', () => {
    expect(radioTarget('ArrowRight', 0, 3)).toBe(1);
    expect(radioTarget('ArrowDown', 2, 3)).toBe(0);
    expect(radioTarget('ArrowLeft', 0, 3)).toBe(2);
    expect(radioTarget('ArrowUp', 2, 3)).toBe(1);
    expect(radioTarget('Home', 2, 3)).toBe(0);
    expect(radioTarget('End', 0, 3)).toBe(2);
    expect(radioTarget('a', 0, 3)).toBeNull();
    expect(radioTarget('Enter', 0, 3)).toBeNull();
    expect(radioTarget('ArrowRight', -1, 3)).toBeNull();
    expect(radioTarget('ArrowRight', 0, 0)).toBeNull();
  });

  /** Three stand-in chips inside a group; `focus` calls are recorded. */
  function group(focused: number) {
    const chips = [0, 1, 2].map((i) => ({ i, focus: vi.fn(), closest: () => chips[i] }));
    const e = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) =>
      ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods, target: chips[focused], currentTarget: { querySelectorAll: () => chips }, preventDefault: vi.fn(), stopPropagation: vi.fn() }) as unknown as ReactKeyboardEvent<HTMLElement> & { preventDefault: ReturnType<typeof vi.fn>; stopPropagation: ReturnType<typeof vi.fn> };
    return { chips, e };
  }

  it('an arrow key focuses the next chip and picks it, and does not reach the card', () => {
    const { chips, e } = group(0);
    const onChange = vi.fn();
    const ev = e('ArrowRight');
    chipsKeyDown(ev, options, 'a', onChange);
    expect(chips[1].focus).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith('b');
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(ev.stopPropagation).toHaveBeenCalled();
  });

  it('wraps from the last chip, Home and End jump, picking only changes the value', () => {
    const last = group(2);
    const onChange = vi.fn();
    chipsKeyDown(last.e('ArrowDown'), options, 'c', onChange);
    expect(last.chips[0].focus).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith('a');
    chipsKeyDown(last.e('Home'), options, 'c', onChange);
    expect(onChange).toHaveBeenLastCalledWith('a');
    const first = group(0);
    chipsKeyDown(first.e('End'), options, 'a', onChange);
    expect(first.chips[2].focus).toHaveBeenCalled();
    expect(onChange).toHaveBeenLastCalledWith('c');
    // a chip that is already picked is not "changed" to itself
    const again = vi.fn();
    chipsKeyDown(group(0).e('ArrowRight'), options, 'b', again);
    expect(again).not.toHaveBeenCalled();
  });

  it('other keys and keys with Ctrl / Alt are left alone', () => {
    const { chips, e } = group(1);
    const onChange = vi.fn();
    for (const ev of [e('Enter'), e(' '), e('Tab'), e('ArrowRight', { ctrlKey: true }), e('ArrowLeft', { altKey: true })]) {
      chipsKeyDown(ev, options, 'b', onChange);
      expect(ev.preventDefault).not.toHaveBeenCalled();
    }
    expect(onChange).not.toHaveBeenCalled();
    chips.forEach((c) => expect(c.focus).not.toHaveBeenCalled());
  });
});

describe('Dialog focus', () => {
  it('trapTabTarget wraps Tab off the last stop and Shift+Tab off the first, else leaves it to the browser', () => {
    const box = 'box';
    const items = ['close', 'name', 'ok'];
    expect(trapTabTarget(items, 'ok', false, box)).toBe('close');
    expect(trapTabTarget(items, 'close', true, box)).toBe('ok');
    expect(trapTabTarget(items, 'name', false, box)).toBeNull();
    expect(trapTabTarget(items, 'name', true, box)).toBeNull();
    expect(trapTabTarget(items, 'ok', true, box)).toBeNull();
    expect(trapTabTarget(items, 'close', false, box)).toBeNull();
  });

  it('from the sheet itself Tab goes to the first stop and Shift+Tab to the last; with no stops it stays on the sheet', () => {
    expect(trapTabTarget(['a', 'b'], 'box', false, 'box')).toBe('a');
    expect(trapTabTarget(['a', 'b'], 'box', true, 'box')).toBe('b');
    expect(trapTabTarget([], 'box', false, 'box')).toBe('box');
    expect(trapTabTarget([], null, true, 'box')).toBe('box');
  });

  it('a one-stop sheet keeps focus on that stop', () => {
    expect(trapTabTarget(['only'], 'only', false, 'box')).toBe('only');
    expect(trapTabTarget(['only'], 'only', true, 'box')).toBe('only');
  });

  it('is a modal dialog named by its title, also when the title is an element', () => {
    expect(html(<Dialog title="Export" onClose={noop}>x</Dialog>)).toContain('role="dialog" aria-modal="true" aria-label="Export"');
    expect(html(<Dialog title={<span>Save as</span>} onClose={noop}>x</Dialog>)).toContain('aria-label="Save as"');
    expect(html(<Dialog title="Export" onClose={noop}>x</Dialog>)).toContain('tabindex="-1"');
  });
});

describe('colour popover keys', () => {
  // two grids of 8 columns: 10 cells (a short second row) and 4 cells
  const sizes = [10, 4];

  it('Left / Right step along the cells and carry over between grids', () => {
    expect(swatchTarget('ArrowRight', [0, 3], sizes)).toEqual([0, 4]);
    expect(swatchTarget('ArrowRight', [0, 9], sizes)).toEqual([1, 0]);
    expect(swatchTarget('ArrowRight', [1, 3], sizes)).toBeNull();
    expect(swatchTarget('ArrowLeft', [0, 4], sizes)).toEqual([0, 3]);
    expect(swatchTarget('ArrowLeft', [1, 0], sizes)).toEqual([0, 9]);
    expect(swatchTarget('ArrowLeft', [0, 0], sizes)).toBeNull();
  });

  it('Up / Down step by a row and keep the column', () => {
    expect(swatchTarget('ArrowDown', [0, 1], sizes)).toEqual([0, 9]);
    expect(swatchTarget('ArrowUp', [0, 9], sizes)).toEqual([0, 1]);
    // below a column the short last row does not have: its last cell
    expect(swatchTarget('ArrowDown', [0, 5], sizes)).toEqual([0, 9]);
    // from the last row into the next grid, same column (or its last cell when that grid is shorter)
    expect(swatchTarget('ArrowDown', [0, 8], sizes)).toEqual([1, 0]);
    expect(swatchTarget('ArrowDown', [0, 9], sizes)).toEqual([1, 1]);
    expect(swatchTarget('ArrowDown', [0, 5], [8, 2])).toEqual([1, 1]);
    expect(swatchTarget('ArrowDown', [1, 2], sizes)).toBeNull();
    // and back up into the last row of the grid above (the row before it when that row is short there)
    expect(swatchTarget('ArrowUp', [1, 1], sizes)).toEqual([0, 9]);
    expect(swatchTarget('ArrowUp', [1, 3], sizes)).toEqual([0, 3]);
    expect(swatchTarget('ArrowUp', [1, 0], sizes)).toEqual([0, 8]);
    expect(swatchTarget('ArrowUp', [0, 3], sizes)).toBeNull();
  });

  it('Home / End jump to the first / last swatch; other keys do nothing', () => {
    expect(swatchTarget('Home', [1, 2], sizes)).toEqual([0, 0]);
    expect(swatchTarget('End', [0, 2], sizes)).toEqual([1, 3]);
    expect(swatchTarget('Enter', [0, 2], sizes)).toBeNull();
    expect(swatchTarget('ArrowRight', [5, 0], sizes)).toBeNull();
  });

  it('a single grid of 16 swatches is two full rows', () => {
    expect(swatchTarget('ArrowDown', [0, 3], [16])).toEqual([0, 11]);
    expect(swatchTarget('ArrowUp', [0, 11], [16])).toEqual([0, 3]);
    expect(swatchTarget('ArrowDown', [0, 11], [16])).toBeNull();
    expect(swatchTarget('ArrowRight', [0, 15], [16])).toBeNull();
  });
});

describe('Tabs and IconButton', () => {
  it('the tab list can be named', () => {
    const tabs = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    expect(html(<Tabs tabs={tabs} active="a" onChange={noop} ariaLabel="Panels" />)).toContain('role="tablist" aria-label="Panels"');
    expect(html(<Tabs tabs={tabs} active="a" onChange={noop} />)).not.toContain('aria-label');
  });

  it('IconButton can leave the Tab order', () => {
    expect(html(<IconButton icon="eye" label="Hide" tabIndex={-1} />)).toContain('tabindex="-1"');
    expect(html(<IconButton icon="eye" label="Hide" />)).not.toContain('tabindex');
  });
});
