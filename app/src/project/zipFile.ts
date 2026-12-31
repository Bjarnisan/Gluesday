/**
 * The zip of a card and nothing else: what goes into the file is zip.ts's work. Apart from it so that the worker that packs a card
 * (pack.worker.ts) does not have to load all that reading a card needs.
 */
import { unzipSync, zipSync, type UnzipFileInfo, type Zippable } from 'fflate';
import { fileLimits, LimitError } from './limits';
import { FILE_HISTORY_READ_MAX_BYTES } from './history/format';

export const PROJECT_JSON = 'project.json';

/** Goes through the list of what a zip holds with the reader's rules; `take` = what to unpack. Throws LimitError. */
export function listZip(bytes: Uint8Array, take: (f: UnzipFileInfo) => boolean, skipped: string[] = []): Record<string, Uint8Array> {
  const limit = fileLimits(bytes.length);
  return unzipSync(bytes, {
    filter: (f) => {
      limit.entry();
      const json = f.name === PROJECT_JSON || f.name.endsWith('/' + PROJECT_JSON);
      // entries that are not the card (project.json, assets/) and are huge are not inflated (a hostile history.json)
      if (!json && !/(^|\/)assets\//.test(f.name) && f.originalSize > FILE_HISTORY_READ_MAX_BYTES) {
        skipped.push(f.name);
        return false;
      }
      limit.inflate(f, json);
      return take(f);
    },
  });
}

/** The files of a card (each `[bytes, { level }]`) as one file that can be opened again, as far as that is possible. */
export function zipCard(files: Zippable): Uint8Array {
  const zip = zipSync(files);
  try {
    listZip(zip, () => false);
  } catch (e) {
    // a large and very even card (blank sheets, thousands of the same piece) shrinks so much that opening would refuse it
    if (e instanceof LimitError && e.growth) return zipSync(Object.fromEntries(Object.entries(files).map(([path, f]) => [path, [(f as [Uint8Array, object])[0], { level: 0 as const }]])));
  }
  return zip;
}
