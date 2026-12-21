import { describe, expect, it } from 'vitest';
import { applyAdjust, toneCurve, ADJUST_FIELDS } from '../adjust';
import { CONDITIONS, chromaLimit, conditionFor, printedChange, softClip, type ConditionId } from '../media';
import { srgb8ToOklab } from '../oklab';
import type { PhotoAdjust } from '../../model/types';

const run = (rgb: number[], a: PhotoAdjust, c: ConditionId | null = null) => Array.from(applyAdjust(new Uint8ClampedArray([...rgb, 255]), a, c)).slice(0, 3);
const lab = (p: number[]) => srgb8ToOklab(p[0], p[1], p[2]);
const chroma = (p: number[]) => Math.hypot(lab(p)[1], lab(p)[2]);
const hue = (p: number[]) => (Math.atan2(lab(p)[2], lab(p)[1]) * 180) / Math.PI;

describe('which print condition a paper uses (PRINT_COLOUR.md 3.2)', () => {
  it('follows the table', () => {
    expect(conditionFor('glossy-photo', 'auto')).toBe('crpc7');
    expect(conditionFor('glossy-photo', 'halftone')).toBe('crpc6');
    expect(conditionFor('newspaper', 'auto')).toBe('crpc1');
    expect(conditionFor('printer', 'inkjet')).toBe('crpc3');
    expect(conditionFor('magazine', 'auto')).toBe('crpc4');
  });
  it('has none where there is no sourced data', () => {
    for (const m of ['none', 'photocopy', 'riso', 'posterize', 'silhouette'] as const) expect(conditionFor('printer', m)).toBeNull();
    expect(conditionFor('construction', 'auto')).toBeNull();
  });
});

describe('paper limits the change', () => {
  it('neutral stays byte-identical on every paper', () => {
    for (const c of Object.keys(CONDITIONS) as ConditionId[]) {
      const d = new Uint8ClampedArray([12, 200, 99, 255, 255, 0, 0, 128]);
      const before = Array.from(d);
      expect(Array.from(applyAdjust(d, { v: 1, brightness: 0 }, c))).toEqual(before);
    }
  });
  it('newsprint keeps about three quarters of a brightening, glossy almost all (research table in section 5)', () => {
    const base = lab([124, 124, 124])[0];
    const gain = (c: ConditionId | null) => lab(run([124, 124, 124], { brightness: 40 }, c))[0] - base;
    expect(gain('crpc1') / gain(null)).toBeGreaterThan(0.65);
    expect(gain('crpc1') / gain(null)).toBeLessThan(0.82);
    expect(gain('crpc7') / gain(null)).toBeGreaterThan(0.93);
    expect(gain('crpc3')).toBeGreaterThan(gain('crpc1'));
  });
  it('a colour boost shows least on newsprint, most on glossy', () => {
    const src = [170, 90, 80];
    const g = (c: ConditionId) => chroma(run(src, { colour: 100 }, c)) - chroma(src);
    expect(g('crpc1')).toBeLessThan(g('crpc3'));
    expect(g('crpc3')).toBeLessThan(g('crpc7'));
  });
  it('muting and black and white work fully on newsprint', () => {
    const [r, g, b] = run([230, 40, 30], { colour: -100 }, 'crpc1');
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(3);
  });
  it('black and white ends stay put', () => {
    for (const f of ['brightness', 'contrast', 'shadows', 'highlights'] as const) {
      for (const v of [-100, 100]) {
        expect(run([0, 0, 0], { [f]: v }, 'crpc1')).toEqual([0, 0, 0]);
        expect(run([255, 255, 255], { [f]: v }, 'crpc1')).toEqual([255, 255, 255]);
      }
    }
  });
  it('darkening cannot push shadows as far on newsprint', () => {
    expect(run([60, 60, 60], { brightness: -60 }, 'crpc1')[0]).toBeGreaterThan(run([60, 60, 60], { brightness: -60 }, null)[0]);
  });
  it('soft clip and limit behave', () => {
    expect(softClip(0.05, 0.1)).toBe(0.05);
    expect(softClip(0.4, 0.1)).toBeLessThanOrEqual(0.1);
    const c = CONDITIONS.crpc1;
    expect(chromaLimit(c, 1, 30)).toBe(0);
    expect(chromaLimit(c, 0.2, 30)).toBe(0); // below the medium's black
    expect(chromaLimit(c, 0.71, 24)).toBeCloseTo(0.157, 3);
    expect(printedChange(c, [0.5, 0.05, 0.02], [0.5, 0.05, 0.02])).toEqual([0.5, 0.05, 0.02]);
  });
});

describe('hue is kept (no channel clipping)', () => {
  const colours = [[220, 40, 30], [30, 60, 210], [40, 170, 70], [240, 200, 20], [190, 140, 120]];
  it('tone and colour sliders keep the hue within 4 degrees, also when pushed out of range', () => {
    for (const a of [{ brightness: 80 }, { brightness: -60 }, { contrast: 90 }, { colour: 100 }, { shadows: 100 }, { highlights: -100 }]) {
      for (const c of [null, 'crpc1' as const]) {
        for (const src of colours) {
          const out = run(src, a, c);
          if (chroma(out) < 0.03) continue;
          const d = Math.abs(((hue(out) - hue(src) + 540) % 360) - 180);
          expect(d, `${src} ${JSON.stringify(a)} ${c}`).toBeLessThan(4);
        }
      }
    }
  }, 30000);
});

describe('the colour cube matches the grey curve', () => {
  it('within 2 levels for every slider at full travel', () => {
    for (const f of ADJUST_FIELDS.filter((x) => x !== 'colour' && x !== 'warmth' && x !== 'cast')) {
      for (const v of [-100, 100]) {
        const lut = toneCurve({ [f]: v });
        const d = new Uint8ClampedArray(256 * 4);
        for (let i = 0; i < 256; i++) d.set([i, i, i, 255], i * 4);
        applyAdjust(d, { [f]: v });
        let worst = 0;
        for (let i = 0; i < 256; i++) worst = Math.max(worst, Math.abs(d[i * 4] - lut[i]));
        expect(worst, `${f} ${v}`).toBeLessThanOrEqual(2);
      }
    }
  });
});
