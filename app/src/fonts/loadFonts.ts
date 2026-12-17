/**
 * Bundled open-licensed (OFL) webfonts used by the UI and by the cut-out lettering
 * (ransom letters, headlines...). Importing this module registers @font-face rules.
 */
import '@fontsource/abril-fatface';
import '@fontsource/alfa-slab-one';
import '@fontsource/anton';
import '@fontsource/archivo-black';
import '@fontsource/bebas-neue';
import '@fontsource/berkshire-swash';
import '@fontsource/black-ops-one';
import '@fontsource/bowlby-one-sc';
import '@fontsource/bungee';
import '@fontsource/caveat';
import '@fontsource/caveat/700.css';
import '@fontsource/chewy';
import '@fontsource/courier-prime';
import '@fontsource/courier-prime/700.css';
import '@fontsource/dm-serif-display';
import '@fontsource/kalam';
import '@fontsource/kalam/700.css';
import '@fontsource/lobster';
import '@fontsource/luckiest-guy';
import '@fontsource/mountains-of-christmas';
import '@fontsource/mountains-of-christmas/700.css';
import '@fontsource/oswald';
import '@fontsource/oswald/700.css';
import '@fontsource/pacifico';
import '@fontsource/patrick-hand';
import '@fontsource/permanent-marker';
import '@fontsource/playfair-display';
import '@fontsource/playfair-display/900.css';
import '@fontsource/righteous';
import '@fontsource/rye';
import '@fontsource/special-elite';
import '@fontsource/staatliches';
import '@fontsource/stardos-stencil';
import '@fontsource/stardos-stencil/700.css';
import '@fontsource/ultra';

/** CSS family names of the bundled fonts (for pickers and ransom-letter variety). */
export const BUNDLED_FONT_FAMILIES = [
  'Abril Fatface',
  'Alfa Slab One',
  'Anton',
  'Archivo Black',
  'Bebas Neue',
  'Berkshire Swash',
  'Black Ops One',
  'Bowlby One SC',
  'Bungee',
  'Caveat',
  'Chewy',
  'Courier Prime',
  'DM Serif Display',
  'Kalam',
  'Lobster',
  'Luckiest Guy',
  'Mountains of Christmas',
  'Oswald',
  'Pacifico',
  'Patrick Hand',
  'Permanent Marker',
  'Playfair Display',
  'Righteous',
  'Rye',
  'Special Elite',
  'Staatliches',
  'Stardos Stencil',
  'Ultra',
];

/** Resolves once the given CSS font specs are loaded (use before drawing text to canvas). */
export async function ensureFonts(specs: string[]): Promise<void> {
  await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => [])));
}
