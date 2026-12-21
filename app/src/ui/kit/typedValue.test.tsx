import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Slider, parseTypedValue } from './index';

describe('parseTypedValue (CLR-22)', () => {
  it('reads signed, unicode-minus and plain numbers and clamps', () => {
    expect(parseTypedValue('+20', -100, 100, 1)).toBe(20);
    expect(parseTypedValue('−20', -100, 100, 1)).toBe(-20);
    expect(parseTypedValue('-20', -100, 100, 1)).toBe(-20);
    expect(parseTypedValue(' 20 ', -100, 100, 1)).toBe(20);
    expect(parseTypedValue('450', -100, 100, 1)).toBe(100);
    expect(parseTypedValue('-450', -100, 100, 1)).toBe(-100);
    expect(parseTypedValue('12.6', -100, 100, 1)).toBe(13);
    expect(Object.is(parseTypedValue('-0', -100, 100, 1), 0)).toBe(true);
  });
  it('rejects non-numbers (the edit reverts)', () => {
    for (const t of ['', 'abc', '--3', '1e3', '+', '12px']) expect(parseTypedValue(t, -100, 100, 1)).toBeNull();
  });
});

describe('Slider typed', () => {
  const base = { label: 'Brightness', value: 5, min: -100, max: 100, fx: 'photoBrightness' as const, onChange: () => {} };
  it('plain readout is unchanged without the typed flag', () => {
    expect(renderToStaticMarkup(<Slider {...base} />)).toContain('<span class="pk-slider-value">5.00</span>');
  });
  it('typed gives a keyboard-reachable button readout', () => {
    const h = renderToStaticMarkup(<Slider {...base} typed />);
    expect(h).toContain('pk-slider-value-btn');
    expect(h).toContain('Activate to type a number');
  });
});
