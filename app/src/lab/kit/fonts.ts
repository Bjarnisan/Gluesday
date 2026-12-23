/** Fonts the lab films write with, from the app's own @fontsource packages (no fetching from the web). */
import caveat from '@fontsource/caveat/files/caveat-latin-700-normal.woff?url';
import kalam from '@fontsource/kalam/files/kalam-latin-400-normal.woff?url';
import specialElite from '@fontsource/special-elite/files/special-elite-latin-400-normal.woff?url';

const URLS = { 'Lab Caveat': caveat, 'Lab Kalam': kalam, 'Lab Elite': specialElite } as const;
export type LabFont = keyof typeof URLS;

const loaded = new Map<string, Promise<void>>();
export function loadFont(name: LabFont): Promise<void> {
  let p = loaded.get(name);
  if (!p) {
    const face = new FontFace(name, `url(${URLS[name]})`);
    p = face.load().then((f) => void document.fonts.add(f));
    loaded.set(name, p);
  }
  return p;
}
