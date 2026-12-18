/**
 * Dot size shows the dot pitch in mm (25.4 / lines per inch), right = bigger dots (UI-96); the model keeps halftoneLpi.
 * format.ts holds the mapping: the slider's ends, the pitch of a screen, and the screen for a value the slider reports.
 */
import { describe, expect, it } from 'vitest';
import { DOT_LPI_MAX, DOT_LPI_MIN, DOT_PITCH_MAX_MM, DOT_PITCH_MIN_MM, DOT_STEP_MM, dotLpiForPitch, dotPitchMm, dotPitchText, dotSliderValue } from '../format';

/** What the browser does with an <input type=range min max step>: snap to the grid from min, never past the last grid value. */
const LAST = DOT_PITCH_MIN_MM + Math.floor((DOT_PITCH_MAX_MM - DOT_PITCH_MIN_MM) / DOT_STEP_MM + 1e-9) * DOT_STEP_MM;
const snap = (v: number) => Math.min(LAST, Math.max(DOT_PITCH_MIN_MM, DOT_PITCH_MIN_MM + Math.round((v - DOT_PITCH_MIN_MM) / DOT_STEP_MM) * DOT_STEP_MM));

describe('Dot size: pitch in mm instead of lines per inch', () => {
  it('the ends are the finest and the biggest screen the model allows', () => {
    expect(DOT_PITCH_MIN_MM).toBeCloseTo(25.4 / 150, 9);
    expect(DOT_PITCH_MAX_MM).toBeCloseTo(25.4 / 20, 9);
    expect(dotPitchMm(DOT_LPI_MAX)).toBe(DOT_PITCH_MIN_MM);
    expect(dotPitchMm(DOT_LPI_MIN)).toBe(DOT_PITCH_MAX_MM);
  });

  it('fewer lines per inch = a bigger pitch = further right; a value outside the model clamps', () => {
    expect(dotPitchMm(30)).toBeGreaterThan(dotPitchMm(85));
    expect(dotPitchMm(85)).toBeGreaterThan(dotPitchMm(150));
    expect(dotPitchMm(5)).toBe(DOT_PITCH_MAX_MM);
    expect(dotPitchMm(900)).toBe(DOT_PITCH_MIN_MM);
    expect(dotPitchMm(0)).toBeCloseTo(25.4 / 85, 9); // a missing screen reads as the default
  });

  it('the slider holds the pitch on its own 0.01 mm grid, the same value the browser would snap to', () => {
    for (let lpi = DOT_LPI_MIN; lpi <= DOT_LPI_MAX; lpi++) {
      const v = dotSliderValue(lpi);
      expect(Math.abs(v - snap(dotPitchMm(lpi))), `${lpi} lpi`).toBeLessThan(1e-9);
      expect(Math.abs(v - dotPitchMm(lpi)), `${lpi} lpi is within half a step of its true pitch`).toBeLessThanOrEqual(DOT_STEP_MM / 2 + 1e-9);
      expect(v).toBeGreaterThanOrEqual(DOT_PITCH_MIN_MM);
      expect(v).toBeLessThanOrEqual(DOT_PITCH_MAX_MM);
    }
    expect(dotSliderValue(150)).toBe(DOT_PITCH_MIN_MM);
    expect(dotSliderValue(20)).toBeCloseTo(1.2693333, 6); // the biggest dots: the last step of the grid, not 1.27
  });

  it('the readout is the pitch in mm with two decimals', () => {
    expect(dotPitchText(dotSliderValue(85))).toBe('0.30 mm');
    expect(dotPitchText(dotSliderValue(150))).toBe('0.17 mm');
    expect(dotPitchText(dotSliderValue(20))).toBe('1.27 mm');
  });

  it('a drag or a click lands on the nearest whole screen, clamped to 20..150', () => {
    for (let k = 0; k <= 110; k++) {
      const v = DOT_PITCH_MIN_MM + k * DOT_STEP_MM;
      const lpi = dotLpiForPitch(v, 85 + (k % 7), false);
      expect(lpi, `${v.toFixed(3)} mm`).toBeGreaterThanOrEqual(DOT_LPI_MIN);
      expect(lpi).toBeLessThanOrEqual(DOT_LPI_MAX);
      if (Math.abs(v - dotSliderValue(85 + (k % 7))) > 1e-6) expect(lpi, `${v.toFixed(3)} mm`).toBe(Math.round(25.4 / v));
    }
    expect(dotLpiForPitch(LAST, 85, false)).toBe(20);
    expect(dotLpiForPitch(DOT_PITCH_MIN_MM, 85, false)).toBe(150);
    expect(dotLpiForPitch(0.01, 85, false)).toBe(150);
    expect(dotLpiForPitch(9, 85, false)).toBe(20);
  });

  it('the browser repeats the value it already shows (a "change" after the "input", after a drag): that is no edit', () => {
    for (let lpi = DOT_LPI_MIN; lpi <= DOT_LPI_MAX; lpi++) {
      expect(dotLpiForPitch(dotSliderValue(lpi), lpi, false), `${lpi} lpi by pointer`).toBe(lpi);
      expect(dotLpiForPitch(dotSliderValue(lpi), lpi, true), `${lpi} lpi by key`).toBe(lpi);
    }
    // 148 lines per inch shows at the finest grid value: a repeated event must not snap the model to 150
    expect(dotLpiForPitch(dotSliderValue(148), 148, true)).toBe(148);
  });

  it('an arrow key never gets stuck: a step smaller than one line per inch still moves one, in the key direction', () => {
    // at 20 lines per inch one 0.01 mm step is a sixth of a line per inch: it would round back to 20
    expect(dotLpiForPitch(dotSliderValue(21) - DOT_STEP_MM, 21, false)).toBe(21); // (a pointer takes the nearest screen: no move)
    expect(dotLpiForPitch(dotSliderValue(21) + DOT_STEP_MM, 21, true)).toBe(20);
    expect(dotLpiForPitch(dotSliderValue(20) - DOT_STEP_MM, 20, true)).toBe(21);
    // 40 lines per inch: 0.01 mm is about a third of a line per inch
    expect(dotLpiForPitch(dotSliderValue(40) + DOT_STEP_MM, 40, true)).toBe(39);
    expect(dotLpiForPitch(dotSliderValue(40) - DOT_STEP_MM, 40, true)).toBe(41);
  });

  it('walking the keys end to end never stalls and never comes back on its own', () => {
    // simulate the browser: a key adds or removes one step on the grid, then the model's value comes back through the input,
    // which repeats it in a "change" event (the repeat must change nothing)
    const walk = (from: number, dir: 1 | -1, stop: number) => {
      let lpi = from;
      const visited = [lpi];
      for (let guard = 0; guard < 400 && lpi !== stop; guard++) {
        const shown = dotSliderValue(lpi);
        const next = snap(shown + dir * DOT_STEP_MM);
        expect(next, `the grid ends at ${lpi}`).not.toBe(shown);
        const after = dotLpiForPitch(next, lpi, true);
        expect(dir === 1 ? after < lpi : after > lpi, `from ${lpi} by ${dir === 1 ? 'ArrowRight' : 'ArrowLeft'} reached ${after}`).toBe(true);
        lpi = after;
        expect(dotLpiForPitch(dotSliderValue(lpi), lpi, true), `the repeat at ${lpi}`).toBe(lpi);
        visited.push(lpi);
      }
      return visited;
    };
    const up = walk(150, 1, DOT_LPI_MIN); // finest -> biggest dots
    expect(up[up.length - 1]).toBe(DOT_LPI_MIN);
    expect(up.length).toBeLessThan(130);
    const down = walk(DOT_LPI_MIN, -1, DOT_LPI_MAX); // and back
    expect(down[down.length - 1]).toBe(DOT_LPI_MAX);
    // every whole screen from 20 to about 50 is reachable by key (one line per inch per press)
    for (let lpi = 20; lpi <= 50; lpi++) expect(down, `${lpi} lpi`).toContain(lpi);
  });
});
