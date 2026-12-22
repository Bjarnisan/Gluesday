/** TicketStrip (UI-14): a radio group with one tab stop, and its perforation, fold and end notches. */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TicketStrip } from './index';
import { foldAngle } from './TicketStrip';
import { chipsKeyDown } from './radioKeys';
import { readSrc } from '../panels/__tests__/readSources';

const OPTIONS = [
  { value: 'dry', label: 'Dry fit', hint: 'Nothing is stuck' },
  { value: 'stuck', label: 'Stuck down', testId: 'stuck' },
  { value: 'keeps', label: 'For keeps' },
];

describe('TicketStrip', () => {
  const html = (value: string, more = {}) => renderToStaticMarkup(<TicketStrip ariaLabel="How it is held" value={value} options={OPTIONS} onChange={() => {}} {...more} />);
  it('is a named radio group; the picked ticket is checked and is the one tab stop', () => {
    const h = html('stuck');
    expect(h).toContain('role="radiogroup"');
    expect(h).toContain('aria-label="How it is held"');
    expect(h.match(/role="radio"/g)).toHaveLength(3);
    expect(h.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(h.match(/tabindex="0"/gi)).toHaveLength(1);
    expect(h).toMatch(/aria-checked="true" tabindex="0" class="pk-ticket is-active" style="[^"]*" data-testid="stuck"/i);
    expect(h).toContain('title="Nothing is stuck"');
  });
  it('an unknown value still leaves a way in with Tab', () => {
    expect(html('nope')).toMatch(/aria-checked="false" tabindex="0"/i);
  });
  it('disabled', () => expect(html('dry', { disabled: true }).match(/disabled=""/g)).toHaveLength(3));
  it('the arrow keys move and pick, and are kept from the card behind', () => {
    const chips = OPTIONS.map(() => ({ focus: vi.fn(), closest: () => null as unknown }));
    chips.forEach((c) => (c.closest = () => c));
    const press = (key: string, from: number) => {
      const onChange = vi.fn();
      const e = { key, currentTarget: { querySelectorAll: () => chips }, target: chips[from], preventDefault: vi.fn(), stopPropagation: vi.fn() };
      chipsKeyDown(e as never, OPTIONS, OPTIONS[from].value, onChange);
      return { onChange, e };
    };
    expect(press('ArrowRight', 0).onChange).toHaveBeenCalledWith('stuck');
    expect(press('ArrowLeft', 0).onChange).toHaveBeenCalledWith('keeps');
    expect(press('End', 0).onChange).toHaveBeenCalledWith('keeps');
    expect(press('Home', 2).e.stopPropagation).toHaveBeenCalled();
    const other = press('a', 1);
    expect(other.onChange).not.toHaveBeenCalled();
    expect(other.e.preventDefault).not.toHaveBeenCalled();
  });
  it('a wide ticket folds less than a small one', () => {
    expect(foldAngle('Day', false, true)).toBe(9);
    expect(foldAngle('For keeps', false, false)).toBeLessThan(4);
    expect(foldAngle('A very long label for a ticket', true, false)).toBe(0.8);
  });
  it('looks like a strip of tickets: scooped ends, a perforation between tickets, a fold about the perforation', async () => {
    const css = await readSrc('ui/kit/ticket.css');
    expect(css.match(/corner-shape: scoop/g)).toHaveLength(2);
    expect(css).toMatch(/:not\(:first-child\)::after \{[^}]*radial-gradient[^}]*repeat-y/);
    expect(css).toMatch(/transform: perspective\(220px\) rotateY\(var\(--fold\)\)/);
  });
});
