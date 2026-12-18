/**
 * One number style for every panel readout (UI audit Tcross-17): amounts "40%" (no space), lengths "3.5 mm" (two
 * decimals below 1 mm), multipliers "1.20×", angles "12.5°". Skill keeps its own "Weekend crafter · 50".
 */

/** An amount 0..1 as "40%". */
export const pct = (v01: number): string => `${Math.round(v01 * 100)}%`;
/** The spoken form of pct: "40 percent". */
export const pctText = (v01: number): string => `${Math.round(v01 * 100)} percent`;
/** Neat-on-the-right sliders: the thumb sits at 1 - amount; the shown number is the amount the label names. */
export const pctFlip = (v: number): string => pct(1 - v);
export const pctFlipText = (v: number): string => pctText(1 - v);
/** A length's number: two decimals below 1 mm ("0.15"), one above ("3.5"); nothing at all is "0". */
export const mmNum = (v: number): string => (v === 0 ? '0' : Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1));
/** A length: "3.5 mm", "0.15 mm". */
export const mm = (v: number): string => `${mmNum(v)} mm`;
/** A multiplier: "1.20×". */
export const mult = (v: number): string => `${v.toFixed(2)}×`;
/** An angle: "12.5°". */
export const deg = (v: number): string => `${v.toFixed(1)}°`;
