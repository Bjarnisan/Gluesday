/**
 * Has this browser made our drawing programs before? It keeps them on disk, so a start takes seconds longer only where it has not: a new browser, or
 * our first start after an update that changed a program. Only there are the programs put in an order (Renderer.warmUp): what the card in hand is not
 * drawn with waits until its picture is out. Everywhere else all are handed over in one go, which is the quickest when each is only read from disk.
 *
 * The note holds a short number made from the programs' own texts, so a changed program is a new one. It cannot know of a new graphics driver or an
 * emptied cache: such a start is as it always was. Where nothing can be noted down (the tests, a worker, a private window) the answer is yes.
 */
const KEY = 'gluesday.programsMade';

/** A number for these texts: their lengths and a letter here and there (a start has no time to read a megabyte). */
export function stampOf(texts: Iterable<string>): string {
  let h = 0x811c9dc5;
  const add = (v: number): void => { h = Math.imul(h ^ v, 0x01000193) >>> 0; };
  for (const t of texts) {
    add(t.length);
    for (let i = t.length % 61; i < t.length; i += 61) add(t.charCodeAt(i));
  }
  return h.toString(36);
}

export function madeBefore(stamp: string): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(KEY) === stamp;
  } catch {
    return true;
  }
}

/** All of them are there: from the next start on they come from disk. */
export function noteMade(stamp: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, stamp);
  } catch {
    // (storage full: the next start is taken for a first one once more)
  }
}
