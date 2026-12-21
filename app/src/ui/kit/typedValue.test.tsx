import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Slider, parseTypedValue, keyboardSliderValue } from './index';

describe('keyboardSliderValue (CLR-22)', () => {
  const k = (key: string, shift: boolean, v: number, def?: number) => keyboardSliderValue(key, shift, v, -100, 100, 1, def);
  it('arrows step by 1, Shift+arrow and PgUp/PgDn by 10', () => {
    expect(k('ArrowRight', false, 5)).toBe(6);
    expect(k('ArrowLeft', false, 5)).toBe(4);
    expect(k('ArrowUp', true, 5)).toBe(15);
    expect(k('ArrowDown', true, 5)).toBe(-5);
    expect(k('PageUp', false, 5)).toBe(15);
    expect(k('PageDown', false, 5)).toBe(-5);
  });
  it('clamps, Home/End go to the ends, 0 resets only with a default', () => {
    expect(k('ArrowUp', true, 95)).toBe(100);
    expect(k('ArrowDown', true, -95)).toBe(-100);
    expect(k('Home', false, 5)).toBe(-100);
    expect(k('End', false, 5)).toBe(100);
    expect(k('0', false, 40, 0)).toBe(0);
    expect(k('0', false, 40)).toBeNull();
    expect(k('a', false, 40, 0)).toBeNull();
  });
  it('fractional steps snap cleanly', () => {
    expect(keyboardSliderValue('ArrowUp', true, 0.1, 0, 1, 0.05)).toBe(0.6);
  });
});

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
