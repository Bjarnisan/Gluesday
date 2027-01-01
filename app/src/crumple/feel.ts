/**
 * What thick paper has to say when it is crumpled, one number from its thickness and stiffness: 0 paper and card, down to -1 thick (few
 * long creases, wide flat facets, standing high). Set beside real sheets of coloured paper, 31 Dec 2026. A sheet that was simulated with
 * it keeps it (format.ts); every other one has none and is crumpled and baked as before. (Thin paper was tried too and not taken: nothing
 * yet looked like the real thing.) Pure.
 */
export function feelOf(thicknessMm: number, stiffness: number): number {
  // (a stiff sheet behaves like a thicker one)
  const t = Math.max(0.02, thicknessMm) * (0.8 + 0.25 * stiffness);
  const thick = Math.min(1, Math.max(0, Math.log(t / 0.31) / Math.log(0.55 / 0.31)));
  return -Math.round(thick * 100) / 100 || 0;
}
