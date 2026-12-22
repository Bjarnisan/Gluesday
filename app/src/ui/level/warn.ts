/**
 * The run-time net under the required `level` and `id` of the level kit (docs/SIMPLE_INTERFACE.md amendment A1). The types ask
 * for both and levelCoverage.test.tsx fails without them; one that is missing all the same (a cast, a spread) changes nothing on
 * screen: everything shows. It is noted ONCE, here:
 *  - `missingDeclarations()` lists every one seen (the coverage test fails on any);
 *  - in the dev server the first sighting of each also goes to the console as one warning (deduplicated by key).
 */

const seen = new Map<string, string>();
let echo = true;

/** Notes a missing declaration once per key. `key` names the place ("section:paper"), `message` says what to add. */
export function warnMissingDeclaration(key: string, message: string): void {
  if (seen.has(key)) return;
  seen.set(key, message);
  if (echo && isDevServer()) console.warn(`[level] ${message}`);
}

/** Every missing declaration seen so far ("key: message"), in the order first seen. */
export function missingDeclarations(): string[] {
  return [...seen].map(([k, m]) => `${k}: ${m}`);
}

/** Tests: forget what was seen (and optionally silence the console echo). */
export function resetDeclarationWarnings(opts?: { echo?: boolean }): void {
  seen.clear();
  echo = opts?.echo ?? true;
}

/** The dev server, not a production build and not vitest (which would print one line per panel test). */
function isDevServer(): boolean {
  try {
    return !!import.meta.env?.DEV && import.meta.env?.MODE !== 'test';
  } catch {
    return false;
  }
}
