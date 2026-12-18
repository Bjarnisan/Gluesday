/**
 * Rollout safety of the level kit (docs/SIMPLE_INTERFACE.md amendment A1): while the surfaces are swept one lane at a time,
 * `level` and `id` are OPTIONAL everywhere. A missing declaration changes nothing on screen; it is noted ONCE, here:
 *  - `missingDeclarations()` lists every one seen (the coverage runner reports them: a warning now, a failure once the last
 *    surface has landed);
 *  - in the dev server the first sighting of each also goes to the console as one warning (deduplicated by key).
 *
 * The step that makes `level` and `id` required is: make the props required in Setting / LevelScope / Section (grep
 * ROLLOUT-OPTIONAL for every place), delete this file, and turn the coverage runner's WARN_MODE (levelCoverage.test.tsx)
 * and budgets.ts BUDGET_MODE to 'fail'.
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
