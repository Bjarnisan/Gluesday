/**
 * One number style for every panel readout: amounts "40%" (no space), lengths "3.5 mm" (two
 * decimals below 1 mm), multipliers "1.20×", angles "12.5°". Skill keeps its own "Weekend crafter · 50".
 */

/** An amount 0..1 as "40%". */
export const pct = (v01: number): string => `${Math.round(v01 * 100)}%`;
/** The spoken form of pct: "40 percent". */
export const pctText = (v01: number): string => `${Math.round(v01 * 100)} percent`;
/** A length's number: two decimals below 1 mm ("0.15"), one above ("3.5"); nothing at all is "0". */
export const mmNum = (v: number): string => (v === 0 ? '0' : Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1));
/** A length: "3.5 mm", "0.15 mm". */
export const mm = (v: number): string => `${mmNum(v)} mm`;
/** A multiplier: "1.20×". */
export const mult = (v: number): string => `${v.toFixed(2)}×`;
/** An angle: "12.5°". */
export const deg = (v: number): string => `${v.toFixed(1)}°`;

// ---- Dot size: the slider shows the dot pitch in mm (right = bigger dots), the model keeps lines per inch ----------
/** The halftone screens the model allows, in lines per inch (more lines = finer dots). */
export const DOT_LPI_MIN = 20;
export const DOT_LPI_MAX = 150;
/** The pitch (distance between dots, mm) at the two ends of the Dot size slider: the finest and the biggest dots. */
export const DOT_PITCH_MIN_MM = 25.4 / DOT_LPI_MAX;
export const DOT_PITCH_MAX_MM = 25.4 / DOT_LPI_MIN;
/** The slider's step. The grid starts at the finest end, so the biggest dots (1.27 mm) is not on it: its last step is 1.2693. */
export const DOT_STEP_MM = 0.01;
const clampLpi = (lpi: number) => Math.min(DOT_LPI_MAX, Math.max(DOT_LPI_MIN, lpi));
/** The pitch (mm between dots) of a screen in lines per inch. A missing screen reads as the default, 85. */
export const dotPitchMm = (lpi: number): number => 25.4 / clampLpi(lpi > 0 ? lpi : 85);
/**
 * The value the slider holds for a screen: its pitch on the slider's own 0.01 mm grid, exactly as the browser snaps it. Giving
 * the input an off-grid value makes the browser report a snapped one in a second "change" event after every drag and key
 * press, which would look like a fresh edit (see dotLpiForPitch).
 */
export function dotSliderValue(lpi: number): number {
  const last = Math.floor((DOT_PITCH_MAX_MM - DOT_PITCH_MIN_MM) / DOT_STEP_MM + 1e-9);
  const n = Math.min(last, Math.max(0, Math.round((dotPitchMm(lpi) - DOT_PITCH_MIN_MM) / DOT_STEP_MM)));
  return DOT_PITCH_MIN_MM + n * DOT_STEP_MM;
}
/** The readout of the Dot size slider: "0.30 mm" (two decimals all the way: one step is 0.01 mm). */
export const dotPitchText = (pitchMm: number): string => `${pitchMm.toFixed(2)} mm`;
/**
 * The screen (lines per inch, whole numbers, 20..150) for a value the slider reports; `currentLpi` is what the model holds.
 *  - A value equal to what the slider already shows is no edit (the browser repeats its value in a "change" event after a drag
 *    or a key): the screen stays.
 *  - A drag or a click on the track takes the nearest screen.
 *  - One step of the slider is 0.01 mm, which is less than one line per inch below 50 lines (the big dots), so an arrow key
 *    (`byKey`) would round back to the same screen and never move: it moves one line per inch instead, in the key's direction.
 */
export function dotLpiForPitch(pitchMm: number, currentLpi: number, byKey: boolean): number {
  const shown = dotSliderValue(currentLpi);
  if (Math.abs(pitchMm - shown) < 1e-6) return currentLpi;
  const lpi = clampLpi(Math.round(25.4 / pitchMm));
  if (byKey && lpi === clampLpi(currentLpi)) return clampLpi(pitchMm > shown ? lpi - 1 : lpi + 1); // bigger dots = fewer lines
  return lpi;
}