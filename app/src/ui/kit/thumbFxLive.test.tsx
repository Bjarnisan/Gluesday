/**
 * UI-97: the knob shows its own effect live, and right = more of what the title says.
 * No DOM here, so the markup is read with renderToStaticMarkup at minimum, middle and maximum, and the CSS is read as text:
 *  - the three markups differ in the value that drives the knob (--pct, and so --v / --e) and in nothing that moves layout,
 *  - every kind's CSS is driven by --v or --e (a kind that ignored them would draw the same knob at 0 and 1),
 *  - the knob has no inline size or position of its own (the 44 px hit box and the layout stay the input's),
 *  - the track fill grows to the right with the value, and the knob is placed from the same --pct.
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Slider } from './index';
import { THUMB_FX, type ThumbFxKey } from './thumbFx';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const css = fs.readFileSync(`${UI}/kit/thumbFx.css`, 'utf8');
const kitCss = fs.readFileSync(`${UI}/kit/kit.css`, 'utf8');

const keys = Object.keys(THUMB_FX) as ThumbFxKey[];
const at = (fx: ThumbFxKey, value: number) => renderToStaticMarkup(<Slider label="Test" value={value} min={0} max={1} onChange={() => {}} fx={fx} />);
/** The markup with the value-driven parts blanked: what is left must be the same at every value. */
const frame = (h: string) => h.replace(/--pct:[\d.]+/g, '--pct:X').replace(/value="[\d.]+"/g, 'value="X"').replace(/<span class="pk-slider-value">[^<]*<\/span>/, '').replace(/aria-valuetext="[^"]*"/, '');

describe('the knob follows the value (min, middle, max)', () => {
  it('every key: --pct is 0, 0.5 and 1, and nothing else in the markup changes (no layout work)', () => {
    for (const k of keys) {
      const [a, b, c] = [at(k, 0), at(k, 0.5), at(k, 1)];
      expect(a, k).toContain('--pct:0');
      expect(b, k).toContain('--pct:0.5');
      expect(c, k).toContain('--pct:1');
      expect(frame(a), k).toBe(frame(b));
      expect(frame(b), k).toBe(frame(c));
    }
  });

  it('every kind of knob is driven by --v or --e in its CSS (the knob at 0 and at 1 look different)', () => {
    for (const k of keys) {
      const kind = THUMB_FX[k].kind;
      const parts = css.split(`.pk-knob[data-fx='${kind}']`).slice(1).map((s) => s.slice(0, 1500));
      expect(parts.length, `${k}: kind ${kind} has CSS`).toBeGreaterThan(0);
      expect(parts.join('\n'), `${k}: kind ${kind} uses --v or --e`).toMatch(/var\(--(v|e)\)/);
    }
  });

  it('the knob is placed from --pct and the fill grows with it (right = more)', () => {
    expect(kitCss).toMatch(/\.pk-range-fill[^}]*var\(--pct\)/);
    expect(css).toMatch(/\.pk-knob \{[^}]*var\(--pct\)/);
    expect(css).toMatch(/--v: var\(--pct\)/);
  });

  it('the stored value is not mirrored by the component: the value shown and the --pct are the value as given', () => {
    const h = at('wonkiness', 0.25);
    expect(h).toContain('--pct:0.25');
    expect(h).toContain('value="0.25"');
  });
});

describe('the knob never changes the hit box, layout or focus', () => {
  it('the knob span has no inline style, and no width, height, margin or position of its own beyond the box', () => {
    for (const k of keys) expect(at(k, 0.5), k).toMatch(/<span class="pk-knob" data-fx="[a-z]*" data-m="[a-zA-Z]*" aria-hidden="true">/);
  });

  it('pointer events pass through the knob to the input (the input keeps the target)', () => {
    const i = css.indexOf('.pk-knob {');
    expect(css.slice(i, css.indexOf('}', i))).toMatch(/pointer-events: none/);
  });

  it('the focus ring is drawn upright on the input focus and Less motion is respected', () => {
    expect(css).toContain('input:focus-visible ~ .pk-knob .pk-knob-ring');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});
