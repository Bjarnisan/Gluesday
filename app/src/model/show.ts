/**
 * The toy theatre's cast, as the person chose it (theatre/): kept with the card so that the same show comes back. Only
 * what was chosen is kept; a piece not named is suggested by the program again. `v` is the version seam. Tiny and pure:
 * the project reader needs it without loading the theatre.
 */
export type CastRole = 'hero' | 'actor' | 'scenery' | 'out';
export const CAST_ROLES: readonly CastRole[] = ['hero', 'actor', 'scenery', 'out'];

export interface ShowChoice {
  v: 1;
  /** By unit: a layer id, or the id of its outermost group (theatre/cast.ts). */
  cast: Record<string, CastRole>;
}

/** A project file's value, never trusted: nothing valid, or a newer version, leaves the key off. */
export function normalizeShow(raw: unknown): ShowChoice | null {
  const o = raw as { v?: unknown; cast?: unknown } | null;
  if (!o || typeof o !== 'object' || o.v !== 1 || !o.cast || typeof o.cast !== 'object') return null;
  const cast: Record<string, CastRole> = {};
  let hero = false;
  for (const [id, role] of Object.entries(o.cast as Record<string, unknown>)) {
    if (!CAST_ROLES.includes(role as CastRole)) continue;
    // (one hero at most)
    cast[id] = role === 'hero' && hero ? 'actor' : (role as CastRole);
    hero ||= role === 'hero';
  }
  return Object.keys(cast).length ? { v: 1, cast } : null;
}
