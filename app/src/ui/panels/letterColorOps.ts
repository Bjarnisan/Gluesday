/**
 * Pure helpers for per-letter colours of cut-out lettering (used by LetterColors.tsx; unit-tested).
 * OWNER: panels/viewport (UI) agent.
 */
import type { RGB, TextLayer } from '../../model/types';
import { resolveLayerLetterColors } from '../../fonts/lettering';
import { mulberry32 } from '../../util/random';
import { PAPER } from '../../model/paperColours';

export const sameColor = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Named paper palettes for lettering. */
export const LETTER_PRESETS: { id: string; name: string; colors: RGB[] }[] = [
  { id: 'classic', name: 'Classic Christmas', colors: [PAPER.red, '#1f6b3a', '#e8b23a'] },
  { id: 'candy', name: 'Candy cane', colors: [PAPER.red, '#f7f3ea'] },
  { id: 'nordic', name: 'Nordic', colors: [PAPER.red, '#f4efe2', '#1d3557'] },
  { id: 'gold', name: 'Gold & green', colors: ['#c9a227', '#1f4d2e', '#e8b23a', '#0f4a22'] },
  { id: 'kids', name: 'Crayon box', colors: [PAPER.brightRed, PAPER.marigold, '#219ebc', PAPER.lime, PAPER.pink] },
  { id: 'ransom', name: 'Ransom note', colors: [PAPER.black, PAPER.red, '#f7f5ef', '#1d4f9a', '#f4d03f'] },
  { id: 'frost', name: 'Frosty blues', colors: ['#2a4d8f', '#7fb3d5', '#f4efe2', '#3b5f8a'] },
  { id: 'ginger', name: 'Gingerbread', colors: ['#8d5524', '#f2c9a0', PAPER.red, '#f7f3ea'] },
  { id: 'mono', name: 'Black paper', colors: [PAPER.black1, PAPER.black2, PAPER.black3] },
];

/**
 * The colours as the renderer shows them now (per code point; null for spaces). In 'custom' mode
 * that includes the layer's own picks; in the other modes stale picks from earlier are ignored,
 * exactly as the renderer ignores them. Asks the layer's own font which characters it can draw
 * (fonts/lettering resolveLayerLetterColors), so the panel matches the card.
 */
export function materializedLetterColors(layer: TextLayer): (RGB | null)[] {
  return resolveLayerLetterColors(layer);
}

/** letterColors after giving character(s) `idx` the colour `c`; every other letter keeps the colour it has now. */
export function withLetterColor(layer: TextLayer, idx: number[], c: RGB): (RGB | null)[] {
  const cur = materializedLetterColors(layer);
  const set = new Set(idx);
  return cur.map((x, k) => (set.has(k) && x != null ? c : x));
}

/**
 * Remaps explicitly coloured letters when the palette changes: a letter that used palette slot k
 * gets slot k of the new palette (letters coloured by hand with other colours keep them).
 */
export function remapToPalette(letterColors: (RGB | null)[], oldPal: readonly RGB[], newPal: readonly RGB[]): (RGB | null)[] {
  if (!newPal.length) return letterColors;
  return letterColors.map((c) => {
    if (!c) return c;
    const k = oldPal.findIndex((o) => sameColor(o, c));
    return k >= 0 ? newPal[k % newPal.length] : c;
  });
}

/** Random palette colour per letter, never the same as the letter before (when the palette allows). */
export function shuffledLetterColors(text: string, palette: readonly RGB[], seed: number): (RGB | null)[] {
  const pal = palette.length ? palette : [PAPER.red];
  const rnd = mulberry32(seed >>> 0);
  let prev = -1;
  return [...text].map((ch) => {
    if (!ch.trim()) return null;
    let k = Math.floor(rnd() * pal.length);
    if (k === prev && pal.length > 1) k = (k + 1 + Math.floor(rnd() * (pal.length - 1))) % pal.length;
    prev = k;
    return pal[k];
  });
}
