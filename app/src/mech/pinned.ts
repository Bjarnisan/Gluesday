/**
 * A crumpled card with a mechanism: an arm on its split pin, a figure in its pocket and the wheel behind its cover are not held by
 * glue, so no lost glue turns them away from their pin. They stay with the body, the pocket or the cover, whatever becomes of that;
 * eyes, beads and pictures go with the part they are on. Pure.
 */
import type { Fate } from '../crumple/loosen';
import type { ID, Layer, MechKind } from '../model/types';

/** The glued part that carries the others. A door is glued along its own edge. */
const CARRIER: Partial<Record<MechKind, string>> = { pullup: 'pocket', jack: 'body', wheel: 'cover' };

/** `fates` by piece (crumple/survey pieceKey: the layer's id, or id#letter), leaders before what goes along with them. */
export function keepPinned(layers: readonly Layer[], fates: Map<string, Fate>): Map<string, Fate> {
  if (!layers.some((l) => l.moves)) return fates;
  const part = new Map<string, ID>();
  for (const l of layers) if (l.moves && !l.moves.on && l.moves.part !== 'pin') part.set(`${l.moves.id}/${l.moves.part}`, l.id);
  const now = new Map(fates);
  for (const l of layers) {
    const m = l.moves;
    if (!m) continue;
    const carrier = part.get(`${m.id}/${m.on ? m.part : CARRIER[m.kind]}`);
    if (!carrier) continue;
    if (carrier === l.id) {
      // (a body does not hang on its own arms)
      const f = now.get(l.id);
      const on = f?.is === 'goes along' && layers.find((o) => o.id === f.with)?.moves;
      if (on && on.id === m.id) now.set(l.id, { is: 'stays', lost: f!.lost });
    } else if (!m.on || (!now.has(l.id) && (l.kind === 'craft' || l.kind === 'tape'))) now.set(l.id, { is: 'goes along', lost: 0, with: carrier });
  }
  const out = new Map<string, Fate>();
  const open = new Set<string>();
  const add = (key: string) => {
    const f = now.get(key);
    if (!f || out.has(key) || open.has(key)) return;
    open.add(key);
    if (f.is === 'goes along') add(f.with);
    out.set(key, f);
  };
  for (const key of now.keys()) add(key);
  return out;
}
