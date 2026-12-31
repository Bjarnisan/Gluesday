/**
 * What the paper itself has to say when it is crumpled, one number from its thickness and stiffness: 1 thin (a dense net of long sharp
 * creases), 0 ordinary paper and card, -1 thick (few long creases, wide facets, standing high). Set beside real sheets of coloured paper,
 * 31 Dec 2026. A sheet that was simulated with it keeps it (format.ts); one from before has none and stays as it was. Pure.
 */
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function feelOf(thicknessMm: number, stiffness: number): number {
  // (a stiff sheet behaves like a thicker one)
  const t = Math.max(0.02, thicknessMm) * (0.8 + 0.25 * stiffness);
  const thin = clamp(Math.log(0.2 / t) / Math.log(0.2 / 0.09));
  const thick = clamp(Math.log(t / 0.31) / Math.log(0.55 / 0.31));
  return Math.round((thin - thick) * 100) / 100;
}
