/**
 * Panel-title paper strips and the active-tab tape (UI-01..04): the strip is chip paper, so the title is chip ink
 * on chip paper in every one of the six themes, and it must read (>= 4.5:1). The CSS must use exactly those tokens,
 * add no motion and not change the title's box.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readSrc } from '../panels/__tests__/readSources';
import { UI_THEMES } from '../theme/themes';

function lum(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
const ratio = (a: string, b: string) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

let css = '';
beforeAll(async () => {
  css = await readSrc('ui/kit/kit.css');
});
const rule = (sel: string) => {
  const i = css.lastIndexOf(`\n${sel} {`) + 1; // the last rule with this selector: the strip section
  if (i <= 0) throw new Error(`no rule ${sel}`);
  return css.slice(i, css.indexOf('}', i));
};

describe('paper strip titles', () => {
  it('there are six themes', () => expect(UI_THEMES).toHaveLength(6));
  for (const t of UI_THEMES) {
    it(`${t.id}: title ink on the strip paper is at least 4.5:1`, () => {
      expect(ratio(t.colors.chipInk, t.colors.chip)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('the strip uses the chip tokens and the title the chip ink', () => {
    expect(rule('.pk-panel-title::after')).toContain('var(--ui-chip)');
    expect(rule('.pk-panel-title')).toContain('var(--ui-chip-ink)');
  });
  it('the strip is drawn outside the title box: negative insets, no padding or size change', () => {
    const r = rule('.pk-panel-title::before,\n.pk-panel-title::after');
    expect(r).toContain('inset: -2px');
    expect(rule('.pk-panel-title')).not.toMatch(/padding|margin|width|height/);
  });
  it('adds no motion', () => {
    for (const s of ['.pk-panel-title', '.pk-panel-title::before,\n.pk-panel-title::after', '.pk-panel-title::before', '.pk-panel-title::after', '.pk-tab.is-active::after']) {
      expect(rule(s)).not.toMatch(/transition|animation/);
    }
  });
  it('section titles: same chip ink on chip paper (>= 4.5:1 in all themes), a lighter and tighter strip, no layout change, no motion', () => {
    for (const t of UI_THEMES) expect(ratio(t.colors.chipInk, t.colors.chip), t.id).toBeGreaterThanOrEqual(4.5);
    const panelAlpha = Number(/rgba\(20, 10, 0, ([\d.]+)\)/.exec(rule('.pk-panel-title::before'))![1]);
    const secAlpha = Number(/rgba\(20, 10, 0, ([\d.]+)\)/.exec(rule('.pp-section .pk-panel-title::before'))![1]);
    expect(secAlpha).toBeLessThan(panelAlpha);
    const ins = rule('.pp-section .pk-panel-title::before,\n.pp-section .pk-panel-title::after');
    expect(ins).toContain('inset: -1px -4px -2px -6px'); // tighter than the panel title's -2px -6px -3px -9px
    for (const s of ['.pp-section .pk-panel-title', '.pp-section .pk-panel-title::before,\n.pp-section .pk-panel-title::after', '.pp-section .pk-panel-title::before']) {
      expect(rule(s)).not.toMatch(/transition|animation|padding|margin|width|height/);
    }
  });
  it('the active tab tape is decoration only', () => {
    const r = rule('.pk-tab.is-active::after');
    expect(r).toContain('pointer-events: none');
    expect(r).toContain('var(--ui-tape)');
  });
});

