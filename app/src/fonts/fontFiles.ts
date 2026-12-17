/**
 * Vector access to the bundled (OFL) webfonts: loads the .woff files that @fontsource ships and
 * parses them with fonts/ttf.ts. Lettering uses the outlines directly (exact geometry, no CSS
 * font-loading races, identical in node tests).
 */
import { parseFont, type TTFont } from './ttf';

import abrilFatface from '@fontsource/abril-fatface/files/abril-fatface-latin-400-normal.woff?url';
import alfaSlabOne from '@fontsource/alfa-slab-one/files/alfa-slab-one-latin-400-normal.woff?url';
import anton from '@fontsource/anton/files/anton-latin-400-normal.woff?url';
import archivoBlack from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff?url';
import bebasNeue from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff?url';
import berkshireSwash from '@fontsource/berkshire-swash/files/berkshire-swash-latin-400-normal.woff?url';
import blackOpsOne from '@fontsource/black-ops-one/files/black-ops-one-latin-400-normal.woff?url';
import bowlbyOneSc from '@fontsource/bowlby-one-sc/files/bowlby-one-sc-latin-400-normal.woff?url';
import bungee from '@fontsource/bungee/files/bungee-latin-400-normal.woff?url';
import chewy from '@fontsource/chewy/files/chewy-latin-400-normal.woff?url';
import courierPrime from '@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff?url';
import courierPrime700 from '@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff?url';
import dmSerifDisplay from '@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff?url';
import lobster from '@fontsource/lobster/files/lobster-latin-400-normal.woff?url';
import luckiestGuy from '@fontsource/luckiest-guy/files/luckiest-guy-latin-400-normal.woff?url';
import mountainsOfChristmas700 from '@fontsource/mountains-of-christmas/files/mountains-of-christmas-latin-700-normal.woff?url';
import oswald400 from '@fontsource/oswald/files/oswald-latin-400-normal.woff?url';
import oswald700 from '@fontsource/oswald/files/oswald-latin-700-normal.woff?url';
import pacifico from '@fontsource/pacifico/files/pacifico-latin-400-normal.woff?url';
import permanentMarker from '@fontsource/permanent-marker/files/permanent-marker-latin-400-normal.woff?url';
import playfair400 from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff?url';
import playfair900 from '@fontsource/playfair-display/files/playfair-display-latin-900-normal.woff?url';
import righteous from '@fontsource/righteous/files/righteous-latin-400-normal.woff?url';
import rye from '@fontsource/rye/files/rye-latin-400-normal.woff?url';
import specialElite from '@fontsource/special-elite/files/special-elite-latin-400-normal.woff?url';
import staatliches from '@fontsource/staatliches/files/staatliches-latin-400-normal.woff?url';
import stardosStencil700 from '@fontsource/stardos-stencil/files/stardos-stencil-latin-700-normal.woff?url';
import ultra from '@fontsource/ultra/files/ultra-latin-400-normal.woff?url';

/** Font face keys -> file URLs. */
export const FONT_FILES = {
  'abril-fatface': abrilFatface,
  'alfa-slab-one': alfaSlabOne,
  anton,
  'archivo-black': archivoBlack,
  'bebas-neue': bebasNeue,
  'berkshire-swash': berkshireSwash,
  'black-ops-one': blackOpsOne,
  'bowlby-one-sc': bowlbyOneSc,
  bungee,
  chewy,
  'courier-prime': courierPrime,
  'courier-prime-700': courierPrime700,
  'dm-serif-display': dmSerifDisplay,
  lobster,
  'luckiest-guy': luckiestGuy,
  'mountains-of-christmas-700': mountainsOfChristmas700,
  'oswald-400': oswald400,
  'oswald-700': oswald700,
  pacifico,
  'permanent-marker': permanentMarker,
  'playfair-400': playfair400,
  'playfair-900': playfair900,
  righteous,
  rye,
  'special-elite': specialElite,
  staatliches,
  'stardos-stencil-700': stardosStencil700,
  ultra,
} as const;

export type FaceKey = keyof typeof FONT_FILES;

type BytesLoader = (url: string) => Promise<ArrayBuffer>;

let loader: BytesLoader = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`font fetch failed ${r.status}: ${url}`);
  return r.arrayBuffer();
};

/** Override how font bytes are fetched (node unit tests read from disk). */
export function setFontBytesLoader(fn: BytesLoader): void {
  loader = fn;
  cache.clear();
  parsed.clear();
}

const cache = new Map<FaceKey, Promise<TTFont>>();
const parsed = new Map<FaceKey, TTFont>();

export function loadFace(key: FaceKey): Promise<TTFont> {
  let p = cache.get(key);
  if (!p) {
    p = loader(FONT_FILES[key]).then((buf) => {
      const f = parseFont(buf);
      parsed.set(key, f);
      return f;
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export async function loadFaces(keys: Iterable<FaceKey>): Promise<void> {
  await Promise.all([...new Set(keys)].map((k) => loadFace(k)));
}

/** Synchronous access to an already loaded face (throws if not loaded). */
export function face(key: FaceKey): TTFont {
  const f = parsed.get(key);
  if (!f) throw new Error(`font face ${key} not loaded`);
  return f;
}

export function isFaceLoaded(key: FaceKey): boolean {
  return parsed.has(key);
}
